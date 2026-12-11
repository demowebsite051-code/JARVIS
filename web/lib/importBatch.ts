import { createAdminClient } from "@/utils/supabase/admin";
import { validateReviewUrl } from "./urlValidation";
import { findOrCreateBusiness } from "./business";

export type ImportRow = {
  url: string;
  businessName: string;
  clientAgency?: string | null;
  notes?: string | null;
  // Optional client-supplied review content (Option 2 from the feasibility
  // assessment: investigate what the client already lawfully has, with no
  // retrieval from Google at all). When reviewText is present, the case is
  // marked content_access_status='accessible' and queued for AI analysis
  // immediately; when absent, nothing changes from the URL-only behavior.
  reviewText?: string | null;
  reviewerName?: string | null;
  reviewRating?: number | null;
  reviewPostedAt?: string | null; // ISO date string
};

export type ImportBatchInput = {
  sourceType: "paste" | "csv" | "xlsx";
  submittedBy: string;
  clientAgency?: string | null;
  rows: ImportRow[];
};

export type ImportBatchResult = {
  batchId: string;
  status: "completed" | "failed";
  totalRows: number;
  validCount: number;
  invalidCount: number;
  duplicateCount: number;
  queuedForAnalysisCount: number;
  errorMessage?: string;
  invalidSamples: { url: string; businessName: string; reason: string }[];
};

const CHUNK_SIZE = 500;

// Fallback-only chunk size for the pre-migration .in() duplicate-check path
// below, picked empirically against this project's Supabase gateway (see
// PROGRESS.md) with headroom for real URL lengths. Once
// find_existing_normalized_urls (db/schema.sql) is applied, the RPC path is
// used instead and this constant no longer matters.
const DUPLICATE_CHECK_FALLBACK_CHUNK_SIZE = 100;

// Shared across paste and CSV import so the UI can state one consistent
// number. Not a hard infrastructure limit — a sensible starting cap for
// a single synchronous request/response cycle; raise it once batch
// processing moves to a queued/background model.
export const MAX_ROWS_PER_BATCH = 10000;

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

export async function processImportBatch(
  input: ImportBatchInput
): Promise<ImportBatchResult> {
  const supabase = createAdminClient();
  const totalRows = input.rows.length;

  const batchInsert = await supabase
    .from("import_batches")
    .insert({
      source_type: input.sourceType,
      submitted_by: input.submittedBy,
      client_agency: input.clientAgency ?? null,
      total_rows: totalRows,
      status: "processing",
    })
    .select("id")
    .single();

  if (batchInsert.error || !batchInsert.data) {
    throw new Error(
      `Could not create import batch: ${batchInsert.error?.message}`
    );
  }
  const batchId = batchInsert.data.id as string;

  try {
    // Step 1: validate everything in memory first (pure, no network/DB).
    const validated = input.rows.map((row) => ({
      row,
      result: validateReviewUrl(row.url),
    }));

    // Step 2: de-dupe within this batch (first occurrence wins).
    const seenInBatch = new Set<string>();
    const withinBatchDuplicate = validated.map(({ row, result }) => {
      if (result.isValidFormat && result.looksLikeGoogleReview && result.normalizedUrl) {
        if (seenInBatch.has(result.normalizedUrl)) return true;
        seenInBatch.add(result.normalizedUrl);
      }
      return false;
    });

    // Step 3: check which normalized URLs already exist in the database.
    // Uses an RPC (POST body) rather than .in() (URL query string) because
    // large batches of real URLs overflow the gateway's request-header
    // size limit once put in a query string — see find_existing_normalized_urls
    // in db/schema.sql.
    const candidateUrls = [...seenInBatch];
    const existingByUrl = new Map<string, string>(); // normalizedUrl -> case id
    if (candidateUrls.length > 0) {
      const existing = await supabase.rpc("find_existing_normalized_urls", {
        urls: candidateUrls,
      });
      if (existing.error?.code === "PGRST202") {
        // Migration not applied yet in this environment — fall back to the
        // old chunked .in() query so import keeps working in the meantime.
        for (const group of chunk(candidateUrls, DUPLICATE_CHECK_FALLBACK_CHUNK_SIZE)) {
          const fallback = await supabase
            .from("review_cases")
            .select("id,normalized_url")
            .in("normalized_url", group);
          if (fallback.error) {
            throw new Error(`Duplicate check failed: ${fallback.error.message}`);
          }
          for (const r of fallback.data ?? []) {
            existingByUrl.set(r.normalized_url as string, r.id as string);
          }
        }
      } else if (existing.error) {
        throw new Error(`Duplicate check failed: ${existing.error.message}`);
      } else {
        for (const r of existing.data ?? []) {
          existingByUrl.set(r.normalized_url as string, r.id as string);
        }
      }
    }

    // Step 4: classify each row's final outcome.
    type Outcome = "imported" | "invalid" | "duplicate_in_batch" | "duplicate_existing";
    const classified = validated.map(({ row, result }, i) => {
      if (!result.isValidFormat || !result.looksLikeGoogleReview) {
        return { row, result, outcome: "invalid" as Outcome, existingCaseId: null as string | null };
      }
      if (withinBatchDuplicate[i]) {
        return { row, result, outcome: "duplicate_in_batch" as Outcome, existingCaseId: null };
      }
      const existingId = existingByUrl.get(result.normalizedUrl!);
      if (existingId) {
        return { row, result, outcome: "duplicate_existing" as Outcome, existingCaseId: existingId };
      }
      return { row, result, outcome: "imported" as Outcome, existingCaseId: null };
    });

    // Step 5: resolve businesses for rows that will actually be imported
    // (cached per unique name+agency so we don't insert the same business twice).
    const businessCache = new Map<string, string>();
    for (const item of classified) {
      if (item.outcome !== "imported") continue;
      const key = `${item.row.businessName.trim().toLowerCase()}|${
        item.row.clientAgency ?? input.clientAgency ?? ""
      }`;
      if (businessCache.has(key)) continue;
      const biz = await findOrCreateBusiness(
        supabase,
        item.row.businessName,
        item.row.clientAgency ?? input.clientAgency ?? null
      );
      if (biz.error) {
        throw new Error(`Business lookup/create failed: ${biz.error}`);
      }
      businessCache.set(key, biz.id);
    }

    // Step 6: bulk insert review_cases for imported rows.
    const toImport = classified.filter((c) => c.outcome === "imported");
    for (const group of chunk(toImport, CHUNK_SIZE)) {
      if (group.length === 0) continue;
      const payload = group.map((item) => {
        const key = `${item.row.businessName.trim().toLowerCase()}|${
          item.row.clientAgency ?? input.clientAgency ?? ""
        }`;
        const hasClientText = Boolean(item.row.reviewText && item.row.reviewText.trim());
        const rating = item.row.reviewRating;
        const validRating =
          typeof rating === "number" && Number.isInteger(rating) && rating >= 1 && rating <= 5 ? rating : null;
        const postedAt = item.row.reviewPostedAt;
        const validPostedAt = postedAt && !Number.isNaN(Date.parse(postedAt)) ? postedAt : null;
        return {
          batch_id: batchId,
          business_id: businessCache.get(key),
          original_submitted_url: item.row.url,
          normalized_url: item.result.normalizedUrl,
          looks_like_google_review: true,
          import_status: "imported",
          reviewer_name: item.row.reviewerName?.trim() || null,
          review_rating: validRating,
          review_text: hasClientText ? item.row.reviewText!.trim() : null,
          review_posted_at: validPostedAt,
          content_access_status: hasClientText ? "accessible" : "not_attempted",
          ai_analysis_status: hasClientText ? "queued" : "not_started",
        };
      });
      const inserted = await supabase.from("review_cases").insert(payload);
      if (inserted.error) {
        throw new Error(`review_cases insert failed: ${inserted.error.message}`);
      }
    }

    // Step 7: bulk insert validation results for every row.
    for (const group of chunk(classified, CHUNK_SIZE)) {
      const payload = group.map((item) => ({
        batch_id: batchId,
        submitted_url: item.row.url,
        is_valid_format: item.result.isValidFormat,
        looks_like_google_review: item.result.looksLikeGoogleReview,
        rejection_reason:
          item.outcome === "duplicate_in_batch"
            ? "Duplicate of another row in this same import"
            : item.outcome === "duplicate_existing"
            ? "Already imported previously"
            : item.result.rejectionReason,
      }));
      const inserted = await supabase.from("url_validation_results").insert(payload);
      if (inserted.error) {
        throw new Error(`url_validation_results insert failed: ${inserted.error.message}`);
      }
    }

    // Step 8: bulk insert duplicate_records for genuine existing-case duplicates.
    const existingDupes = classified.filter((c) => c.outcome === "duplicate_existing");
    for (const group of chunk(existingDupes, CHUNK_SIZE)) {
      if (group.length === 0) continue;
      const payload = group.map((item) => ({
        submitted_url: item.row.url,
        batch_id: batchId,
        existing_case_id: item.existingCaseId,
      }));
      const inserted = await supabase.from("duplicate_records").insert(payload);
      if (inserted.error) {
        throw new Error(`duplicate_records insert failed: ${inserted.error.message}`);
      }
    }

    const validCount = classified.filter((c) => c.outcome === "imported").length;
    const duplicateCount = classified.filter(
      (c) => c.outcome === "duplicate_in_batch" || c.outcome === "duplicate_existing"
    ).length;
    const invalidCount = classified.filter((c) => c.outcome === "invalid").length;
    const queuedForAnalysisCount = toImport.filter(
      (item) => item.row.reviewText && item.row.reviewText.trim()
    ).length;

    await supabase
      .from("import_batches")
      .update({
        valid_count: validCount,
        invalid_count: invalidCount,
        duplicate_count: duplicateCount,
        status: "completed",
        completed_at: new Date().toISOString(),
      })
      .eq("id", batchId);

    await supabase.from("activity_logs").insert({
      event_type: "import",
      batch_id: batchId,
      actor: input.submittedBy,
      description: `Bulk import batch completed — ${totalRows} rows, ${validCount} valid, ${invalidCount} invalid, ${duplicateCount} duplicates skipped, ${queuedForAnalysisCount} queued for AI analysis (client-supplied content)`,
    });

    const invalidSamples = classified
      .filter((c) => c.outcome === "invalid")
      .slice(0, 20)
      .map((c) => ({
        url: c.row.url,
        businessName: c.row.businessName,
        reason: c.result.rejectionReason ?? "Invalid",
      }));

    return {
      batchId,
      status: "completed",
      totalRows,
      validCount,
      invalidCount,
      duplicateCount,
      queuedForAnalysisCount,
      invalidSamples,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await supabase
      .from("import_batches")
      .update({ status: "failed", error_message: message })
      .eq("id", batchId);
    await supabase.from("activity_logs").insert({
      event_type: "import",
      batch_id: batchId,
      actor: input.submittedBy,
      description: `Bulk import batch failed: ${message}`,
    });
    return {
      batchId,
      status: "failed",
      totalRows,
      validCount: 0,
      invalidCount: 0,
      duplicateCount: 0,
      queuedForAnalysisCount: 0,
      errorMessage: message,
      invalidSamples: [],
    };
  }
}
