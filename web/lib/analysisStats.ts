import { createAdminClient } from "@/utils/supabase/admin";

export type QueueRow = {
  id: string;
  created_at: string;
  ai_analysis_status: string;
  businesses: { name: string; client_agency: string | null } | null;
};

export type CompletedRow = {
  id: string;
  classification: string;
  analyzed_at: string;
  findings: {
    category_findings: { category_label: string }[];
    test_mode?: boolean;
  };
  review_cases: {
    id: string;
    original_submitted_url: string;
    businesses: { name: string; client_agency: string | null } | null;
  } | null;
};

export type FailedRow = {
  id: string;
  updated_at: string;
  businesses: { name: string; client_agency: string | null } | null;
  ai_analysis_records: {
    error_message: string | null;
    analyzed_at: string;
    analysis_status: string;
    superseded: boolean;
  }[];
};

export type AnalysisPageData = {
  inQueueCount: number;
  completedLast24hCount: number;
  failedCount: number;
  avgTimeToCompletionMs: number | null;
  avgTimeSampleSize: number;
  avgTimeSampleIsPartial: boolean;
  queueRows: QueueRow[];
  completedRows: CompletedRow[];
  failedRows: FailedRow[];
};

const DISPLAY_LIMIT = 20;
const AVG_TIME_SAMPLE_LIMIT = 500;

export async function loadAnalysisPageData(): Promise<AnalysisPageData> {
  const supabase = createAdminClient();

  // Date.now() must come after real async I/O, not before it — Next.js 16
  // Cache Components flags a synchronous "unstable" API read before the
  // render path has gone dynamic via an awaited fetch. So the "last 24h"
  // query waits for its cutoff until after the other queries have started
  // (same ordering dashboardStats.ts already relies on).
  const [
    queueCountRes,
    failedCountRes,
    avgTimeSampleRes,
    queueRowsRes,
    completedRowsRes,
    failedRowsRes,
  ] = await Promise.all([
    supabase
      .from("review_cases")
      .select("id", { count: "exact", head: true })
      .in("ai_analysis_status", ["queued", "in_progress"]),
    supabase
      .from("review_cases")
      .select("id", { count: "exact", head: true })
      .eq("ai_analysis_status", "failed"),
    supabase
      .from("ai_analysis_records")
      .select("analyzed_at,review_cases(created_at)", { count: "exact" })
      .eq("analysis_status", "completed")
      .eq("superseded", false)
      .order("analyzed_at", { ascending: false })
      .limit(AVG_TIME_SAMPLE_LIMIT),
    supabase
      .from("review_cases")
      .select("id,created_at,ai_analysis_status,businesses(name,client_agency)")
      .in("ai_analysis_status", ["queued", "in_progress"])
      .order("created_at", { ascending: true })
      .limit(DISPLAY_LIMIT),
    supabase
      .from("ai_analysis_records")
      .select(
        "id,classification,analyzed_at,findings,review_cases(id,original_submitted_url,businesses(name,client_agency))"
      )
      .eq("analysis_status", "completed")
      .eq("superseded", false)
      .order("analyzed_at", { ascending: false })
      .limit(DISPLAY_LIMIT),
    supabase
      .from("review_cases")
      .select("id,updated_at,businesses(name,client_agency),ai_analysis_records(error_message,analyzed_at,analysis_status,superseded)")
      .eq("ai_analysis_status", "failed")
      .order("updated_at", { ascending: false })
      .limit(DISPLAY_LIMIT),
  ]);

  for (const [label, res] of [
    ["queue count", queueCountRes],
    ["failed count", failedCountRes],
    ["avg-time sample", avgTimeSampleRes],
    ["queue rows", queueRowsRes],
    ["completed rows", completedRowsRes],
    ["failed rows", failedRowsRes],
  ] as const) {
    if (res.error) throw new Error(`Could not load ${label}: ${res.error.message}`);
  }

  const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const completedLast24hRes = await supabase
    .from("ai_analysis_records")
    .select("id", { count: "exact", head: true })
    .eq("analysis_status", "completed")
    .eq("superseded", false)
    .gte("analyzed_at", dayAgo);
  if (completedLast24hRes.error) {
    throw new Error(`Could not load completed-last-24h count: ${completedLast24hRes.error.message}`);
  }

  const sample = (avgTimeSampleRes.data ?? []) as unknown as { analyzed_at: string; review_cases: { created_at: string } | null }[];
  const durationsMs = sample
    .filter((r) => r.review_cases?.created_at)
    .map((r) => new Date(r.analyzed_at).getTime() - new Date(r.review_cases!.created_at).getTime())
    .filter((ms) => ms >= 0);
  const avgTimeToCompletionMs =
    durationsMs.length > 0 ? durationsMs.reduce((a, b) => a + b, 0) / durationsMs.length : null;

  return {
    inQueueCount: queueCountRes.count ?? 0,
    completedLast24hCount: completedLast24hRes.count ?? 0,
    failedCount: failedCountRes.count ?? 0,
    avgTimeToCompletionMs,
    avgTimeSampleSize: durationsMs.length,
    avgTimeSampleIsPartial: (avgTimeSampleRes.count ?? 0) > AVG_TIME_SAMPLE_LIMIT,
    queueRows: (queueRowsRes.data ?? []) as unknown as QueueRow[],
    completedRows: (completedRowsRes.data ?? []) as unknown as CompletedRow[],
    failedRows: (failedRowsRes.data ?? []) as unknown as FailedRow[],
  };
}
