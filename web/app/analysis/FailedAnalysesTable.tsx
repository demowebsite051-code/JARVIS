"use client";

import { useState } from "react";
import Link from "next/link";
import type { FailedRow } from "@/lib/analysisStats";

// Same reasoning as ProcessQueueButton.tsx / ApprovalActions.tsx: a thin
// client wrapper around a real API call, not a client-side simulation.
// Re-analysis superseding prior failures (so the retry count resets) and
// the actual re-queue both happen server-side in lib/reanalyze.ts.
export default function FailedAnalysesTable({
  rows,
  timeAgoLabels,
}: {
  rows: FailedRow[];
  timeAgoLabels: string[];
}) {
  const [operatorId, setOperatorId] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function reanalyze(caseId: string) {
    if (!operatorId.trim()) {
      setError("Enter your operator name before re-analyzing a case.");
      return;
    }
    setBusyId(caseId);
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
      setError(err instanceof Error ? err.message : String(err));
      setBusyId(null);
    }
  }

  return (
    <div className="card">
      <div
        style={{
          padding: "16px 20px",
          borderBottom: "1px solid #E2E8F0",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 10,
        }}
      >
        <div>
          <p className="fieldlabel" style={{ marginBottom: 2 }}>
            Failed or Incomplete Analyses
          </p>
          <p style={{ fontSize: 12, color: "#94A3B8", margin: 0 }}>
            These need re-analysis before they can enter the human approval queue.
          </p>
        </div>
        <input
          className="forminput"
          placeholder="Your name (operator identity)"
          value={operatorId}
          onChange={(e) => setOperatorId(e.target.value)}
          style={{ width: 220 }}
        />
      </div>
      {error && (
        <p style={{ fontSize: 12, color: "#B91C1C", margin: 0, padding: "10px 20px 0" }}>{error}</p>
      )}
      <div className="tablewrap">
        <table className="t">
          <thead>
            <tr>
              <th style={{ width: "28%" }}>Business</th>
              <th style={{ width: "40%" }}>Failure Reason</th>
              <th style={{ width: "14%" }}>Last Attempt</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={4} style={{ textAlign: "center", color: "#94A3B8", padding: 28 }}>
                  Nothing failed right now.
                </td>
              </tr>
            )}
            {rows.map((r, i) => {
              const latestFailure = r.ai_analysis_records
                .filter((a) => a.analysis_status === "failed" && !a.superseded)
                .sort((a, b) => (a.analyzed_at < b.analyzed_at ? 1 : -1))[0];
              return (
                <tr key={r.id}>
                  <td>
                    <p className="bizname">{r.businesses?.name ?? "(unknown business)"}</p>
                  </td>
                  <td style={{ fontSize: 12.5, color: "#334155" }}>
                    {latestFailure?.error_message ?? "No recorded error message."}
                  </td>
                  <td style={{ fontSize: 12, color: "#64748B" }}>{timeAgoLabels[i]}</td>
                  <td style={{ display: "flex", gap: 8 }}>
                    <button
                      className="btn btn-secondary"
                      disabled={busyId === r.id}
                      onClick={() => reanalyze(r.id)}
                    >
                      {busyId === r.id ? "Re-queuing…" : "Re-analyze"}
                    </button>
                    <Link className="viewbtn" href={`/cases/${r.id}`}>
                      View →
                    </Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
