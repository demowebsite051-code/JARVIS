import { createAdminClient } from "@/utils/supabase/admin";

/**
 * Human approval decisions — the step after AI investigation and before any
 * manual Google submission. This module only ever records what an operator
 * decided; it never submits anything to Google and never changes
 * ai_analysis_status (re-analysis, if ever added, is a separate decision
 * type not implemented here).
 */

export type ApprovalDecision = "approved" | "rejected" | "on_hold";

// review_cases.human_approval_status enum uses 'on_hold';
// human_approval_decisions.decision enum uses 'hold' for the same concept.
const DECISION_TO_DB: Record<ApprovalDecision, string> = {
  approved: "approved",
  rejected: "rejected",
  on_hold: "hold",
};

const DECIDABLE_STATUSES = new Set(["awaiting_approval", "on_hold"]);

export class ApprovalError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

export async function recordHumanApprovalDecision(params: {
  caseId: string;
  decision: ApprovalDecision;
  operatorId: string;
  operatorNotes: string | null;
}): Promise<{ caseId: string; newStatus: ApprovalDecision }> {
  const { caseId, decision, operatorId, operatorNotes } = params;
  const supabase = createAdminClient();

  const caseRow = await supabase
    .from("review_cases")
    .select("id,human_approval_status")
    .eq("id", caseId)
    .maybeSingle();

  if (caseRow.error) throw new ApprovalError(`Could not load case: ${caseRow.error.message}`, 500);
  if (!caseRow.data) throw new ApprovalError("Case not found", 404);

  const currentStatus = caseRow.data.human_approval_status as string;
  if (!DECIDABLE_STATUSES.has(currentStatus)) {
    throw new ApprovalError(
      `Case is not awaiting a decision (current human_approval_status: '${currentStatus}'). Only cases 'awaiting_approval' or 'on_hold' can be decided.`,
      409
    );
  }

  // Attach to the current (non-superseded) analysis, if one exists — not
  // required by the schema, but keeps the audit trail precise.
  const analysisRow = await supabase
    .from("ai_analysis_records")
    .select("id")
    .eq("case_id", caseId)
    .eq("superseded", false)
    .order("analyzed_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (analysisRow.error) throw new ApprovalError(`Could not load analysis: ${analysisRow.error.message}`, 500);

  const decisionInsert = await supabase.from("human_approval_decisions").insert({
    case_id: caseId,
    analysis_id: analysisRow.data?.id ?? null,
    decision: DECISION_TO_DB[decision],
    operator_id: operatorId,
    operator_notes: operatorNotes,
  });
  if (decisionInsert.error) {
    throw new ApprovalError(`Could not record decision: ${decisionInsert.error.message}`, 500);
  }

  const update = await supabase
    .from("review_cases")
    .update({ human_approval_status: decision, updated_at: new Date().toISOString() })
    .eq("id", caseId)
    .eq("human_approval_status", currentStatus); // re-check so a concurrent decision on the same case isn't silently overwritten
  if (update.error) throw new ApprovalError(`Could not update case: ${update.error.message}`, 500);

  await supabase.from("status_history").insert({
    case_id: caseId,
    field_changed: "human_approval_status",
    old_value: currentStatus,
    new_value: decision,
    changed_by: operatorId,
  });

  await supabase.from("activity_logs").insert({
    event_type: "human_decision",
    case_id: caseId,
    actor: operatorId,
    description:
      `Operator ${operatorId} marked this case as ${decision}` +
      (operatorNotes ? `: ${operatorNotes}` : "."),
  });

  return { caseId, newStatus: decision };
}
