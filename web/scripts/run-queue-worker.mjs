#!/usr/bin/env node
// Standalone background worker: repeatedly calls /api/analysis/process-queue
// until the queue is empty, then polls on an interval. This is what makes
// AI investigation not depend on a browser tab staying open — run it as a
// long-lived process (pm2, a systemd unit, a container sidecar, or a
// platform's background-worker feature) alongside the Next.js app, or
// trigger it on a schedule (cron) instead of looping.
//
// Usage: node scripts/run-queue-worker.mjs [baseUrl] [pollIntervalMs]

const baseUrl = process.argv[2] || "http://localhost:3000";
const pollIntervalMs = Number(process.argv[3]) || 5000;
const BATCH_LIMIT = 10;
const CONCURRENCY = 3;

async function runOneBatch() {
  const res = await fetch(`${baseUrl}/api/analysis/process-queue`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ limit: BATCH_LIMIT, concurrency: CONCURRENCY }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`process-queue returned ${res.status}: ${text}`);
  }
  return res.json();
}

async function main() {
  console.log(`[queue-worker] starting, polling ${baseUrl} every ${pollIntervalMs}ms`);
  let running = true;
  process.on("SIGINT", () => {
    console.log("[queue-worker] stopping (SIGINT)");
    running = false;
  });

  while (running) {
    try {
      const result = await runOneBatch();
      if (result.claimed > 0) {
        console.log(
          `[queue-worker] processed batch: claimed=${result.claimed} completed=${result.completed} failed=${result.failed}`
        );
      }
      if (result.claimed === 0) {
        await new Promise((r) => setTimeout(r, pollIntervalMs));
      }
    } catch (err) {
      console.error(`[queue-worker] batch error: ${err.message}`);
      await new Promise((r) => setTimeout(r, pollIntervalMs));
    }
  }
}

main();
