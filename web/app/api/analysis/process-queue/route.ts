import { NextResponse } from "next/server";
import { processQueueBatch } from "@/lib/analysisQueue";

// Processes one bounded batch of queued cases and returns. Meant to be
// called repeatedly — by a cron job, an external scheduler, or the
// standalone worker script (scripts/run-queue-worker.mjs) — not to run
// forever in a single request. Safe to call with an empty queue (returns
// claimed: 0) and safe to call concurrently with itself (claiming re-checks
// status before updating).
export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const limit = Number(body.limit) > 0 ? Math.min(Number(body.limit), 50) : 10;
  const concurrency = Number(body.concurrency) > 0 ? Math.min(Number(body.concurrency), 10) : 3;

  try {
    const result = await processQueueBatch(limit, concurrency);
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
