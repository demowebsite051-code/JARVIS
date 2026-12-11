import { createAdminClient } from "@/utils/supabase/admin";

export type DashboardStats = {
  totalImported: number;
  validUrls: number;
  invalidUrls: number;
  duplicateUrls: number;

  awaitingAnalysis: number;
  potentialViolations: number;
  insufficientEvidence: number;
  noApparentViolation: number;

  awaitingApproval: number;
  approvedReports: number;
  manuallySubmitted: number;
  confirmedRemoved: number;
  rejectedReports: number;

  needsReview: {
    id: string;
    businessName: string;
    classification: string;
    daysWaiting: number;
  }[];
};

type BatchTotalsRow = {
  total_rows: number;
  valid_count: number;
  invalid_count: number;
  duplicate_count: number;
};

type NeedsReviewRow = {
  id: string;
  created_at: string;
  businesses: { name: string } | null;
  ai_analysis_records: { classification: string; superseded: boolean }[];
};

export async function loadDashboardStats(): Promise<DashboardStats> {
  const supabase = createAdminClient();

  const [
    batchTotals,
    awaitingAnalysisCount,
    potentialViolationsCount,
    insufficientEvidenceCount,
    noApparentViolationCount,
    awaitingApprovalCount,
    approvedReportsCount,
    manuallySubmittedCount,
    confirmedRemovedCount,
    rejectedReportsCount,
    needsReviewRows,
  ] = await Promise.all([
    supabase.from("import_batches").select("total_rows,valid_count,invalid_count,duplicate_count"),
    supabase
      .from("review_cases")
      .select("id", { count: "exact", head: true })
      .in("ai_analysis_status", ["not_started", "queued", "in_progress"]),
    supabase
      .from("ai_analysis_records")
      .select("id", { count: "exact", head: true })
      .eq("superseded", false)
      .eq("analysis_status", "completed")
      .in("classification", ["strong_potential_violation", "possible_violation_needs_evidence"]),
    supabase
      .from("ai_analysis_records")
      .select("id", { count: "exact", head: true })
      .eq("superseded", false)
      .eq("analysis_status", "completed")
      .eq("classification", "insufficient_evidence"),
    supabase
      .from("ai_analysis_records")
      .select("id", { count: "exact", head: true })
      .eq("superseded", false)
      .eq("analysis_status", "completed")
      .eq("classification", "no_apparent_violation"),
    supabase
      .from("review_cases")
      .select("id", { count: "exact", head: true })
      .eq("human_approval_status", "awaiting_approval"),
    supabase
      .from("review_cases")
      .select("id", { count: "exact", head: true })
      .eq("human_approval_status", "approved"),
    supabase
      .from("review_cases")
      .select("id", { count: "exact", head: true })
      .eq("reporting_status", "manually_submitted"),
    supabase
      .from("review_cases")
      .select("id", { count: "exact", head: true })
      .eq("reporting_status", "confirmed_removed"),
    supabase
      .from("review_cases")
      .select("id", { count: "exact", head: true })
      .eq("reporting_status", "rejected_not_removed"),
    supabase
      .from("review_cases")
      .select("id,created_at,businesses(name),ai_analysis_records(classification,superseded)")
      .eq("human_approval_status", "awaiting_approval")
      .order("created_at", { ascending: true })
      .limit(5),
  ]);

  if (batchTotals.error) throw new Error(`Could not load import_batches: ${batchTotals.error.message}`);
  if (needsReviewRows.error) throw new Error(`Could not load needs-review cases: ${needsReviewRows.error.message}`);
  for (const [label, result] of [
    ["awaitingAnalysis", awaitingAnalysisCount],
    ["potentialViolations", potentialViolationsCount],
    ["insufficientEvidence", insufficientEvidenceCount],
    ["noApparentViolation", noApparentViolationCount],
    ["awaitingApproval", awaitingApprovalCount],
    ["approvedReports", approvedReportsCount],
    ["manuallySubmitted", manuallySubmittedCount],
    ["confirmedRemoved", confirmedRemovedCount],
    ["rejectedReports", rejectedReportsCount],
  ] as const) {
    if (result.error) throw new Error(`Could not count ${label}: ${result.error.message}`);
  }

  const batches = (batchTotals.data ?? []) as BatchTotalsRow[];
  const totals = batches.reduce(
    (acc, b) => ({
      totalImported: acc.totalImported + (b.total_rows ?? 0),
      validUrls: acc.validUrls + (b.valid_count ?? 0),
      invalidUrls: acc.invalidUrls + (b.invalid_count ?? 0),
      duplicateUrls: acc.duplicateUrls + (b.duplicate_count ?? 0),
    }),
    { totalImported: 0, validUrls: 0, invalidUrls: 0, duplicateUrls: 0 }
  );

  const now = Date.now();
  const needsReviewData = (needsReviewRows.data ?? []) as unknown as NeedsReviewRow[];
  const needsReview = needsReviewData.map((row) => {
    const analysis = row.ai_analysis_records.find((r) => !r.superseded) ?? null;
    return {
      id: row.id,
      businessName: row.businesses?.name ?? "(unknown business)",
      classification: analysis?.classification ?? "unknown",
      daysWaiting: Math.max(0, Math.floor((now - new Date(row.created_at).getTime()) / 86_400_000)),
    };
  });

  return {
    ...totals,
    awaitingAnalysis: awaitingAnalysisCount.count ?? 0,
    potentialViolations: potentialViolationsCount.count ?? 0,
    insufficientEvidence: insufficientEvidenceCount.count ?? 0,
    noApparentViolation: noApparentViolationCount.count ?? 0,
    awaitingApproval: awaitingApprovalCount.count ?? 0,
    approvedReports: approvedReportsCount.count ?? 0,
    manuallySubmitted: manuallySubmittedCount.count ?? 0,
    confirmedRemoved: confirmedRemovedCount.count ?? 0,
    rejectedReports: rejectedReportsCount.count ?? 0,
    needsReview,
  };
}
