import { NextResponse } from "next/server";
import { requeueForReanalysis, ReanalyzeError } from "@/lib/reanalyze";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await request.json().catch(() => null);

  const operatorId = typeof body?.operatorId === "string" ? body.operatorId.trim() : "";
  if (!operatorId) {
    return NextResponse.json({ error: "Missing operatorId (operator identity)" }, { status: 400 });
  }

  try {
    const result = await requeueForReanalysis({ caseId: id, operatorId });
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof ReanalyzeError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
