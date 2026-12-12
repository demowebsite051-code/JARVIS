import { createAdminClient } from "@/utils/supabase/admin";
import { AppShell } from "../components/AppShell";
import ProcessQueueButton from "./ProcessQueueButton";
import Link from "next/link";

// This page is genuinely dynamic — it reads live case/analysis status that
// changes on every import and every queue run, and must never show a stale
// cached result. `instant = false` is Next.js 16's Cache Components
// mechanism for exactly this (see node_modules/next/dist/docs/app/api-reference/
// file-conventions/route-segment-config/instant.md) — not a workaround.
export const instant = false;

type CaseRow = {
  id: string;
  original_submitted_url: string;
  created_at: string;
  ai_analysis_status: string;
  human_approval_status: string;
  reporting_status: string;
  review_text: string | null;
  content_access_status: string;
  businesses: { name: string; client_agency: string | null } | null;
  ai_analysis_records: {
    classification: string;
    findings: { overall_confidence?: string; test_mode?: boolean } | null;
    analysis_status: string;
    superseded: boolean;
  }[];
};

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
const AI_STATUS_BADGE: Record<string, string> = {
  not_started: "b-notstarted",
  queued: "b-queued",
  in_progress: "b-queued",
  completed: "b-approved",
  failed: "b-failed",
};
const APPROVAL_STATUS_BADGE: Record<string, string> = {
  not_applicable: "b-notstarted",
  awaiting_approval: "b-awaiting",
  approved: "b-approved",
  rejected: "b-rejected",
  on_hold: "b-hold",
};
const APPROVAL_STATUS_LABEL: Record<string, string> = {
  not_applicable: "—",
  awaiting_approval: "Awaiting approval",
  approved: "Approved",
  rejected: "Rejected",
  on_hold: "On hold",
};

async function loadCases(): Promise<CaseRow[]> {
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("review_cases")
    .select(
      "id,original_submitted_url,created_at,ai_analysis_status,human_approval_status,reporting_status,review_text,content_access_status,businesses(name,client_agency),ai_analysis_records(classification,findings,analysis_status,superseded)"
    )
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) throw new Error(`Could not load cases: ${error.message}`);
  return (data ?? []) as unknown as CaseRow[];
}

export default async function CasesPage() {
  const cases = await loadCases();

  return (
    <AppShell
      active="cases"
      title="All Cases"
      subtitle="Every imported review, its AI finding, human decision and reporting status — live from the database."
    >
      <div className="card">
        <div className="filterbar">
          <span style={{ fontSize: 13, color: "#64748B" }}>
            {cases.length} case{cases.length === 1 ? "" : "s"} (most recent 100)
          </span>
          <div style={{ flex: 1 }} />
          <ProcessQueueButton />
        </div>

        <div className="tablewrap">
          <table className="t">
            <thead>
              <tr>
                <th>Review / Business</th>
                <th>Content</th>
                <th>AI Finding</th>
                <th>Analysis Status</th>
                <th>Approval</th>
                <th>Date</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {cases.length === 0 && (
                <tr>
                  <td colSpan={7} style={{ textAlign: "center", color: "#94A3B8", padding: 28 }}>
                    No cases yet — import some review URLs to get started.
                  </td>
                </tr>
              )}
              {cases.map((c) => {
                const analysis = c.ai_analysis_records.find((r) => !r.superseded) ?? null;
                return (
                  <tr key={c.id}>
                    <td>
                      <p className="bizname">{c.businesses?.name ?? "(unknown business)"}</p>
                      <span className="urlcell">{c.original_submitted_url}</span>
                    </td>
                    <td>
                      {c.review_text ? (
                        <span className="snippet">&ldquo;{c.review_text}&rdquo;</span>
                      ) : (
                        <span style={{ fontSize: 12, color: "#94A3B8" }}>
                          {c.content_access_status === "not_attempted" ? "Not retrieved" : "Unavailable"}
                        </span>
                      )}
                    </td>
                    <td>
                      {analysis && analysis.analysis_status === "completed" ? (
                        <>
                          <span className={`badge ${CLASSIFICATION_BADGE[analysis.classification] ?? "b-hold"}`}>
                            <span className="dot" />
                            {CLASSIFICATION_LABEL[analysis.classification] ?? analysis.classification}
                          </span>
                          {analysis.findings?.test_mode && (
                            <span className="badge b-testmode" style={{ marginLeft: 4 }}>
                              TEST
                            </span>
                          )}
                        </>
                      ) : (
                        <span style={{ fontSize: 12, color: "#94A3B8" }}>—</span>
                      )}
                    </td>
                    <td>
                      <span className={`badge ${AI_STATUS_BADGE[c.ai_analysis_status] ?? "b-hold"}`}>
                        {c.ai_analysis_status}
                      </span>
                    </td>
                    <td>
                      <span className={`badge ${APPROVAL_STATUS_BADGE[c.human_approval_status] ?? "b-hold"}`}>
                        {APPROVAL_STATUS_LABEL[c.human_approval_status] ?? c.human_approval_status}
                      </span>
                    </td>
                    <td style={{ fontSize: 12, color: "#64748B" }}>
                      {new Date(c.created_at).toLocaleDateString()}
                    </td>
                    <td>
                      <Link className="viewbtn" href={`/cases/${c.id}`}>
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
    </AppShell>
  );
}
