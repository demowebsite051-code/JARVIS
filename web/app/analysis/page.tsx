import { AppShell } from "../components/AppShell";
import { loadAnalysisPageData } from "@/lib/analysisStats";
import Link from "next/link";
import FailedAnalysesTable from "./FailedAnalysesTable";

// Live queue/completion/failure data, same reasoning as the other real
// pages — this changes on every import and every queue run.
export const instant = false;

const CLASSIFICATION_BADGE: Record<string, string> = {
  strong_potential_violation: "b-strong",
  possible_violation_needs_evidence: "b-possible",
  insufficient_evidence: "b-insufficient",
  no_apparent_violation: "b-none",
};
const CLASSIFICATION_LABEL: Record<string, string> = {
  strong_potential_violation: "Strong",
  possible_violation_needs_evidence: "Possible",
  insufficient_evidence: "Insufficient",
  no_apparent_violation: "No apparent",
};
const FINDING_SUMMARY: Record<string, string> = {
  no_apparent_violation: "No policy concern found",
  insufficient_evidence: "Evidence insufficient to classify",
};

function Stat({ label, value, foot }: { label: string; value: string; foot: string }) {
  return (
    <div className="stat">
      <div className="stat-top">
        <span className="stat-label">{label}</span>
      </div>
      <div className="stat-value">{value}</div>
      <div className="stat-foot">{foot}</div>
    </div>
  );
}

function timeAgo(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(ms / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} hr${hrs === 1 ? "" : "s"} ago`;
  const days = Math.floor(hrs / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}

function formatDuration(ms: number): string {
  const seconds = Math.round(ms / 1000);
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = (minutes / 60).toFixed(1);
  return `${hours}h`;
}

export default async function AnalysisPage() {
  const data = await loadAnalysisPageData();

  return (
    <AppShell
      active="analysis"
      title="AI Analysis"
      subtitle="Investigation queue, completed findings, and anything that failed or needs re-analysis."
    >
      <div className="grid4" style={{ marginBottom: 22 }}>
        <Stat label="In Queue" value={data.inQueueCount.toLocaleString()} foot="Queued or currently analyzing" />
        <Stat
          label="Avg. Time to Completion"
          value={data.avgTimeToCompletionMs != null ? formatDuration(data.avgTimeToCompletionMs) : "—"}
          foot={
            data.avgTimeSampleSize > 0
              ? `Import to completion, last ${data.avgTimeSampleSize.toLocaleString()} case${data.avgTimeSampleSize === 1 ? "" : "s"}${data.avgTimeSampleIsPartial ? " (sampled)" : ""}`
              : "No completed cases yet"
          }
        />
        <Stat
          label="Completed (Last 24h)"
          value={data.completedLast24hCount.toLocaleString()}
          foot="Non-superseded completions"
        />
        <Stat label="Failed / Incomplete" value={data.failedCount.toLocaleString()} foot="Need re-analysis" />
      </div>

      <div className="card" style={{ marginBottom: 18 }}>
        <div style={{ padding: "16px 20px", borderBottom: "1px solid #E2E8F0" }}>
          <p className="fieldlabel" style={{ marginBottom: 2 }}>
            Analysis Queue
          </p>
          <p style={{ fontSize: 12, color: "#94A3B8", margin: 0 }}>
            Processed in order received — bulk volume never shortcuts per-case depth.
            {data.inQueueCount > data.queueRows.length &&
              ` Showing the oldest ${data.queueRows.length} of ${data.inQueueCount.toLocaleString()}.`}
          </p>
        </div>
        <div className="tablewrap">
          <table className="t">
            <thead>
              <tr>
                <th style={{ width: "32%" }}>Business</th>
                <th style={{ width: "18%" }}>Client</th>
                <th style={{ width: "16%" }}>Queued</th>
                <th style={{ width: "14%" }}>Position</th>
                <th style={{ width: "14%" }}>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {data.queueRows.length === 0 && (
                <tr>
                  <td colSpan={6} style={{ textAlign: "center", color: "#94A3B8", padding: 28 }}>
                    Nothing in the queue right now.
                  </td>
                </tr>
              )}
              {data.queueRows.map((r, i) => (
                <tr key={r.id}>
                  <td>
                    <p className="bizname">{r.businesses?.name ?? "(unknown business)"}</p>
                  </td>
                  <td style={{ fontSize: 12, color: "#64748B" }}>{r.businesses?.client_agency ?? "—"}</td>
                  <td style={{ fontSize: 12, color: "#64748B" }}>{timeAgo(r.created_at)}</td>
                  <td style={{ fontSize: 12, color: "#64748B" }}>
                    #{i + 1} of {data.inQueueCount.toLocaleString()}
                  </td>
                  <td>
                    <span className={`badge ${r.ai_analysis_status === "in_progress" ? "b-queued" : "b-notstarted"}`}>
                      <span className="dot" />
                      {r.ai_analysis_status === "in_progress" ? "Analyzing" : "Queued"}
                    </span>
                  </td>
                  <td>
                    <Link className="viewbtn" href={`/cases/${r.id}`}>
                      View →
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 18 }}>
        <div style={{ padding: "16px 20px", borderBottom: "1px solid #E2E8F0" }}>
          <p className="fieldlabel" style={{ marginBottom: 2 }}>
            Completed Investigations
          </p>
          <p style={{ fontSize: 12, color: "#94A3B8", margin: 0 }}>
            Most recently finished — each with a full evidence record.
          </p>
        </div>
        <div className="tablewrap">
          <table className="t">
            <thead>
              <tr>
                <th style={{ width: "28%" }}>Business</th>
                <th style={{ width: "32%" }}>Finding</th>
                <th style={{ width: "16%" }}>Evidence</th>
                <th style={{ width: "14%" }}>Completed</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {data.completedRows.length === 0 && (
                <tr>
                  <td colSpan={5} style={{ textAlign: "center", color: "#94A3B8", padding: 28 }}>
                    No completed investigations yet.
                  </td>
                </tr>
              )}
              {data.completedRows.map((r) => {
                const categories = r.findings.category_findings.map((f) => f.category_label);
                const finding =
                  categories.length > 0
                    ? categories.slice(0, 2).join(" + ")
                    : FINDING_SUMMARY[r.classification] ?? CLASSIFICATION_LABEL[r.classification] ?? r.classification;
                return (
                  <tr key={r.id}>
                    <td>
                      <p className="bizname">{r.review_cases?.businesses?.name ?? "(unknown business)"}</p>
                    </td>
                    <td style={{ fontSize: 12.5, color: "#334155" }}>{finding}</td>
                    <td>
                      <span className={`badge ${CLASSIFICATION_BADGE[r.classification] ?? "b-hold"}`}>
                        <span className="dot" />
                        {CLASSIFICATION_LABEL[r.classification] ?? r.classification}
                      </span>
                      {r.findings.test_mode && <span className="badge b-testmode" style={{ marginLeft: 4 }}>TEST</span>}
                    </td>
                    <td style={{ fontSize: 12, color: "#64748B" }}>{timeAgo(r.analyzed_at)}</td>
                    <td>
                      {r.review_cases && (
                        <Link className="viewbtn" href={`/cases/${r.review_cases.id}`}>
                          View →
                        </Link>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <FailedAnalysesTable rows={data.failedRows} timeAgoLabels={data.failedRows.map((r) => timeAgo(r.updated_at))} />
    </AppShell>
  );
}
