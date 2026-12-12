import { NextResponse } from "next/server";
import { recordHumanApprovalDecision, ApprovalError, type ApprovalDecision } from "@/lib/humanApproval";

const VALID_DECISIONS = new Set<ApprovalDecision>(["approved", "rejected", "on_hold"]);

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await request.json().catch(() => null);

  if (!body || typeof body.decision !== "string" || !VALID_DECISIONS.has(body.decision)) {
    return NextResponse.json(
      { error: "decision must be one of 'approved', 'rejected', 'on_hold'" },
      { status: 400 }
    );
  }
  const operatorId = typeof body.operatorId === "string" ? body.operatorId.trim() : "";
  if (!operatorId) {
    return NextResponse.json({ error: "Missing operatorId (operator identity)" }, { status: 400 });
  }
  const operatorNotes =
    typeof body.operatorNotes === "string" && body.operatorNotes.trim() ? body.operatorNotes.trim() : null;

  try {
    const result = await recordHumanApprovalDecision({
      caseId: id,
      decision: body.decision as ApprovalDecision,
      operatorId,
      operatorNotes,
    });
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof ApprovalError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
