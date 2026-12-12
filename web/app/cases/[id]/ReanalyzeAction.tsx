"use client";

import { useState } from "react";

// Same server call as FailedAnalysesTable.tsx on the AI Analysis page, just
// for a single case shown on its own Case Detail page.
export default function ReanalyzeAction({ caseId }: { caseId: string }) {
  const [operatorId, setOperatorId] = useState("");
  const [state, setState] = useState<"idle" | "submitting" | "error">("idle");
  const [error, setError] = useState<string | null>(null);

  async function reanalyze() {
    if (!operatorId.trim()) {
      setState("error");
      setError("Enter your operator name before re-analyzing this case.");
      return;
    }
    setState("submitting");
    setError(null);
    try {
      const res = await fetch(`/api/cases/${caseId}/reanalyze`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ operatorId: operatorId.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Unknown error");
      window.location.reload();
    } catch (err) {
      setState("error");
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  return (
    <div style={{ display: "flex", gap: 10, alignItems: "center", marginTop: 12, flexWrap: "wrap" }}>
      <input
        className="forminput"
        placeholder="Your name (operator identity)"
        value={operatorId}
        onChange={(e) => setOperatorId(e.target.value)}
        style={{ width: 220 }}
      />
      <button className="btn btn-secondary" disabled={state === "submitting"} onClick={reanalyze}>
        {state === "submitting" ? "Re-queuing…" : "Re-analyze"}
      </button>
      {state === "error" && error && <span style={{ fontSize: 12, color: "#B91C1C" }}>{error}</span>}
    </div>
  );
}
