import { createAdminClient } from "@/utils/supabase/admin";

/**
 * Manual re-analysis — lets an operator send a case that failed (including
 * one that hit MAX_RETRIES in analysisQueue.ts) back into the queue. This is
 * a deliberate human action, not automatic retry: automatic retries already
 * happen up to MAX_RETRIES; this is for after that, or for a case an
 * operator wants re-run sooner.
 *
 * Superseding the case's prior failed ai_analysis_records (rather than
 * deleting them) keeps the full audit trail while resetting
 * analysisQueue.ts's retryCountFor() back to 0 for this case, since that
 * function only counts non-superseded failures.
 */

export class ReanalyzeError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

export async function requeueForReanalysis(params: {
  caseId: string;
  operatorId: string;
}): Promise<{ caseId: string; supersededFailureCount: number }> {
  const { caseId, operatorId } = params;
  const supabase = createAdminClient();

  const caseRow = await supabase
    .from("review_cases")
    .select("id,ai_analysis_status")
    .eq("id", caseId)
    .maybeSingle();

  if (caseRow.error) throw new ReanalyzeError(`Could not load case: ${caseRow.error.message}`, 500);
  if (!caseRow.data) throw new ReanalyzeError("Case not found", 404);

  const currentStatus = caseRow.data.ai_analysis_status as string;
  if (currentStatus !== "failed") {
    throw new ReanalyzeError(
      `Case is not in a failed state (current ai_analysis_status: '${currentStatus}'). Only a failed case can be manually re-queued for analysis.`,
      409
    );
  }

  const failedRecords = await supabase
    .from("ai_analysis_records")
    .select("id")
    .eq("case_id", caseId)
    .eq("analysis_status", "failed")
    .eq("superseded", false);
  if (failedRecords.error) {
    throw new ReanalyzeError(`Could not load prior failures: ${failedRecords.error.message}`, 500);
  }
  const failedIds = (failedRecords.data ?? []).map((r) => r.id as string);

  if (failedIds.length > 0) {
    const supersede = await supabase
      .from("ai_analysis_records")
      .update({ superseded: true })
      .in("id", failedIds);
    if (supersede.error) {
      throw new ReanalyzeError(`Could not supersede prior failures: ${supersede.error.message}`, 500);
    }
  }

  const update = await supabase
    .from("review_cases")
    .update({ ai_analysis_status: "queued", updated_at: new Date().toISOString() })
    .eq("id", caseId)
    .eq("ai_analysis_status", "failed"); // re-check so a concurrent re-queue isn't double-applied
  if (update.error) throw new ReanalyzeError(`Could not re-queue case: ${update.error.message}`, 500);

  await supabase.from("status_history").insert({
    case_id: caseId,
    field_changed: "ai_analysis_status",
    old_value: "failed",
    new_value: "queued",
    changed_by: operatorId,
  });

  await supabase.from("activity_logs").insert({
    event_type: "status_update",
    case_id: caseId,
    actor: operatorId,
    description: `Operator ${operatorId} manually re-queued this case for analysis after ${failedIds.length} prior failed attempt${failedIds.length === 1 ? "" : "s"}.`,
  });

  return { caseId, supersededFailureCount: failedIds.length };
}
