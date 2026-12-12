import { createAdminClient } from "@/utils/supabase/admin";
import { investigateReviewCase, type ReviewCaseInput } from "./investigate";
import { loadCurrentPolicies } from "./policies";
import { getAiProvider } from "./aiProvider";

const MAX_RETRIES = 3; // after this many failed attempts for one case, it stays 'failed' for manual re-queue

export type ProcessedCaseResult = {
  caseId: string;
  outcome: "completed" | "failed" | "skipped_max_retries";
  classification?: string;
  errorMessage?: string;
};

export type ProcessBatchResult = {
  claimed: number;
  completed: number;
  failed: number;
  results: ProcessedCaseResult[];
};

/**
 * Claims up to `limit` queued cases by moving them to 'in_progress'.
 * Two-step select-then-update (not a single atomic claim) — correct for a
 * single worker process running at a time, which is this phase's actual
 * deployment shape. Running more than one worker concurrently could
 * double-claim a case; that's a known, documented limitation, not a silent
 * bug, and the fix (a single claiming RPC with FOR UPDATE SKIP LOCKED)
 * is a small additive migration to add if/when true concurrent workers
 * are needed.
 */
async function claimQueuedCases(limit: number): Promise<string[]> {
  const supabase = createAdminClient();
  const toClaim = await supabase
    .from("review_cases")
    .select("id")
    .eq("ai_analysis_status", "queued")
    .order("created_at", { ascending: true })
    .limit(limit);

  if (toClaim.error) throw new Error(`Could not read queue: ${toClaim.error.message}`);
  const ids = (toClaim.data ?? []).map((r) => r.id as string);
  if (ids.length === 0) return [];

  const claim = await supabase
    .from("review_cases")
    .update({ ai_analysis_status: "in_progress" })
    .in("id", ids)
    .eq("ai_analysis_status", "queued"); // re-check status so a case already claimed elsewhere isn't double-processed
  if (claim.error) throw new Error(`Could not claim queue items: ${claim.error.message}`);

  return ids;
}

async function retryCountFor(caseId: string): Promise<number> {
  const supabase = createAdminClient();
  const res = await supabase
    .from("ai_analysis_records")
    .select("id", { count: "exact", head: true })
    .eq("case_id", caseId)
    .eq("analysis_status", "failed")
    .eq("superseded", false); // a manual re-analyze supersedes prior failures, so they don't count twice
  if (res.error) throw new Error(`Could not read retry count: ${res.error.message}`);
  return res.count ?? 0;
}

async function processOneCase(caseId: string): Promise<ProcessedCaseResult> {
  const supabase = createAdminClient();

  const priorFailures = await retryCountFor(caseId);
  if (priorFailures >= MAX_RETRIES) {
    await supabase
      .from("review_cases")
      .update({ ai_analysis_status: "failed" })
      .eq("id", caseId);
    await supabase.from("status_history").insert({
      case_id: caseId,
      field_changed: "ai_analysis_status",
      old_value: "in_progress",
      new_value: "failed",
      changed_by: "system",
    });
    await supabase.from("activity_logs").insert({
      event_type: "analysis",
      case_id: caseId,
      actor: "system",
      description: `Analysis skipped: already failed ${priorFailures} times, at the ${MAX_RETRIES}-retry limit. Needs manual re-queue.`,
    });
    return { caseId, outcome: "skipped_max_retries" };
  }

  const caseRow = await supabase
    .from("review_cases")
    .select(
      "id,original_submitted_url,reviewer_name,review_rating,review_text,review_posted_at,content_access_status,businesses(name)"
    )
    .eq("id", caseId)
    .single();

  if (caseRow.error || !caseRow.data) {
    await markFailed(caseId, `Could not load case: ${caseRow.error?.message ?? "not found"}`);
    return { caseId, outcome: "failed", errorMessage: caseRow.error?.message };
  }

  const row = caseRow.data as any;
  if (row.content_access_status !== "accessible" || !row.review_text) {
    await markFailed(caseId, "Case has no accessible review_text — should never have been queued.");
    return { caseId, outcome: "failed", errorMessage: "no accessible review_text" };
  }

  const input: ReviewCaseInput = {
    id: row.id,
    business_name: row.businesses?.name ?? "(unknown business)",
    review_url: row.original_submitted_url,
    reviewer_name: row.reviewer_name,
    review_rating: row.review_rating,
    review_text: row.review_text,
    review_posted_at: row.review_posted_at,
  };

  try {
    const policies = await loadCurrentPolicies();
    const result = await investigateReviewCase(input, policies);

    // A newer analysis supersedes any prior record for this case.
    await supabase
      .from("ai_analysis_records")
      .update({ superseded: true })
      .eq("case_id", caseId)
      .eq("superseded", false);

    await supabase.from("ai_analysis_records").insert({
      case_id: caseId,
      model: result.model,
      policy_version: result.policy_version,
      classification: result.classification,
      evidence_strength_reasoning: result.evidence_strength_reasoning,
      findings: {
        category_findings: result.findings,
        overall_confidence: result.confidence_level,
        verification: result.verification,
        test_mode: result.test_mode,
      },
      report_draft: result.report_draft,
      limitations: result.limitations,
      analysis_status: "completed",
      superseded: false,
    });

    const needsApproval =
      result.classification === "strong_potential_violation" ||
      result.classification === "possible_violation_needs_evidence";

    await supabase
      .from("review_cases")
      .update({
        ai_analysis_status: "completed",
        human_approval_status: needsApproval ? "awaiting_approval" : "not_applicable",
        updated_at: new Date().toISOString(),
      })
      .eq("id", caseId);

    await supabase.from("status_history").insert({
      case_id: caseId,
      field_changed: "ai_analysis_status",
      old_value: "in_progress",
      new_value: "completed",
      changed_by: "system",
    });

    await supabase.from("activity_logs").insert({
      event_type: "analysis",
      case_id: caseId,
      actor: "system",
      description: `AI investigation completed: ${result.classification} (confidence: ${result.confidence_level}, verification: ${result.verification.agreement})`,
    });

    return { caseId, outcome: "completed", classification: result.classification };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const provider = getAiProvider();
    await supabase.from("ai_analysis_records").insert({
      case_id: caseId,
      model: provider.name,
      policy_version: "unknown",
      classification: "insufficient_evidence", // placeholder required by the not-null constraint; analysis_status='failed' is the real signal
      evidence_strength_reasoning: "Analysis failed — see error_message.",
      findings: { category_findings: [], overall_confidence: null, verification: null, test_mode: provider.isTestMode },
      limitations: "Analysis did not complete.",
      analysis_status: "failed",
      error_message: message,
      superseded: false,
    });
    await markFailed(caseId, message);
    return { caseId, outcome: "failed", errorMessage: message };
  }
}

async function markFailed(caseId: string, message: string) {
  const supabase = createAdminClient();
  await supabase.from("review_cases").update({ ai_analysis_status: "failed" }).eq("id", caseId);
  await supabase.from("status_history").insert({
    case_id: caseId,
    field_changed: "ai_analysis_status",
    old_value: "in_progress",
    new_value: "failed",
    changed_by: "system",
  });
  await supabase.from("activity_logs").insert({
    event_type: "analysis",
    case_id: caseId,
    actor: "system",
    description: `AI investigation failed: ${message}`,
  });
}

/**
 * Processes up to `limit` queued cases with bounded concurrency. Designed
 * to be called repeatedly (by a cron job, a triggered endpoint, or a
 * looping script) rather than assumed to run forever in one call — this
 * is what makes it safe inside a request/response cycle with a timeout.
 */
export async function processQueueBatch(
  limit = 10,
  concurrency = 3
): Promise<ProcessBatchResult> {
  const ids = await claimQueuedCases(limit);
  const results: ProcessedCaseResult[] = [];

  for (let i = 0; i < ids.length; i += concurrency) {
    const slice = ids.slice(i, i + concurrency);
    const sliceResults = await Promise.all(slice.map((id) => processOneCase(id)));
    results.push(...sliceResults);
  }

  return {
    claimed: ids.length,
    completed: results.filter((r) => r.outcome === "completed").length,
    failed: results.filter((r) => r.outcome === "failed" || r.outcome === "skipped_max_retries").length,
    results,
  };
}
