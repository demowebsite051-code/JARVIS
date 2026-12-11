"use client";

import { useState } from "react";

// Manual trigger for the same worker the standalone script
// (scripts/run-queue-worker.mjs) calls repeatedly in the background. Useful
// for ops/testing without a terminal; real production use should run the
// script (or a scheduled job) continuously rather than rely on someone
// clicking this.
export default function ProcessQueueButton() {
  const [state, setState] = useState<"idle" | "running" | "error">("idle");
  const [lastResult, setLastResult] = useState<string | null>(null);

  async function run() {
    setState("running");
    setLastResult(null);
    try {
      const res = await fetch("/api/analysis/process-queue", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ limit: 10, concurrency: 3 }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Unknown error");
      setLastResult(
        data.claimed === 0
          ? "Queue is empty."
          : `Processed ${data.claimed}: ${data.completed} completed, ${data.failed} failed.`
      );
      setState("idle");
      if (data.claimed > 0) window.location.reload();
    } catch (err) {
      setLastResult(err instanceof Error ? err.message : String(err));
      setState("error");
    }
  }

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
      {lastResult && (
        <span style={{ fontSize: 12, color: state === "error" ? "#B91C1C" : "#64748B" }}>{lastResult}</span>
      )}
      <button className="btn btn-secondary" onClick={run} disabled={state === "running"}>
        {state === "running" ? "Processing…" : "Process Queue Now"}
      </button>
    </div>
  );
}
