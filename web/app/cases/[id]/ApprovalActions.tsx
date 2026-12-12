"use client";

import { useState } from "react";

// Records an operator's approve/reject/hold decision on a case that's
// awaiting one. Mirrors ProcessQueueButton.tsx's pattern: a thin client
// component that calls a real API route and reloads on success — no
// decision is ever faked client-side, and the route itself re-checks the
// case's current status before writing, so this is safe even if the page
// is open in two tabs.
export default function ApprovalActions({ caseId }: { caseId: string }) {
  const [operatorId, setOperatorId] = useState("");
  const [notes, setNotes] = useState("");
  const [state, setState] = useState<"idle" | "submitting" | "error">("idle");
  const [error, setError] = useState<string | null>(null);

  async function decide(decision: "approved" | "rejected" | "on_hold") {
    if (!operatorId.trim()) {
      setState("error");
      setError("Enter your operator name before recording a decision.");
      return;
    }
    setState("submitting");
    setError(null);
    try {
      const res = await fetch(`/api/cases/${caseId}/decision`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ decision, operatorId: operatorId.trim(), operatorNotes: notes.trim() || null }),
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
    <div className="card" style={{ padding: 20, marginBottom: 16 }}>
      <p className="fieldlabel">Human decision required</p>
      <p style={{ fontSize: 12.5, color: "#64748B", margin: "0 0 12px" }}>
        Review the AI findings above, then record your decision. This only records your decision in
        JARVIS — it never submits anything to Google.
      </p>
      <div style={{ display: "flex", gap: 10, marginBottom: 10, flexWrap: "wrap" }}>
        <input
          className="forminput"
          placeholder="Your name (operator identity)"
          value={operatorId}
          onChange={(e) => setOperatorId(e.target.value)}
          style={{ flex: "1 1 220px" }}
        />
      </div>
      <textarea
        className="forminput"
        placeholder="Notes (optional) — why you approved, rejected, or held this case"
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        rows={2}
        style={{ width: "100%", marginBottom: 12, resize: "vertical" }}
      />
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <button
          className="btn btn-primary"
          disabled={state === "submitting"}
          onClick={() => decide("approved")}
        >
          Approve
        </button>
        <button
          className="btn btn-secondary"
          disabled={state === "submitting"}
          onClick={() => decide("rejected")}
          style={{ color: "#B91C1C", borderColor: "#FCA5A5" }}
        >
          Reject
        </button>
        <button
          className="btn btn-secondary"
          disabled={state === "submitting"}
          onClick={() => decide("on_hold")}
        >
          Hold for later
        </button>
        {state === "submitting" && <span style={{ fontSize: 12, color: "#64748B" }}>Recording…</span>}
        {state === "error" && error && <span style={{ fontSize: 12, color: "#B91C1C" }}>{error}</span>}
      </div>
    </div>
  );
}
