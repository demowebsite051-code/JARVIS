import { createAdminClient } from "@/utils/supabase/admin";
import { AppShell } from "../../components/AppShell";
import { notFound } from "next/navigation";
import ApprovalActions from "./ApprovalActions";
import ReanalyzeAction from "./ReanalyzeAction";

// Same reasoning as app/cases/page.tsx — live, never-cached case data.
export const instant = false;

type Finding = {
  category_key: string;
  category_label: string;
  exact_quote: string;
  meaning_in_context: string;
  policy_requirement: string;
  why_relevant: string;
  direct_evidence: string;
  contextual_indicators: string;
  alternative_interpretations: string;
  counterarguments: string;
  additional_evidence_needed: string;
  confidence_level: string;
};

type AnalysisRecord = {
  id: string;
  classification: string;
  evidence_strength_reasoning: string;
  findings: {
    category_findings: Finding[];
    overall_confidence: string | null;
    verification: {
      ran: boolean;
      agreement: string;
      reasoning: string;
      initial_classification: string;
    } | null;
    test_mode?: boolean;
  };
  report_draft: string | null;
  limitations: string;
  analysis_status: string;
  error_message: string | null;
  model: string;
  policy_version: string;
  analyzed_at: string;
  superseded: boolean;
};

type CaseDetail = {
  id: string;
  original_submitted_url: string;
  normalized_url: string;
  created_at: string;
  ai_analysis_status: string;
  human_approval_status: string;
  reporting_status: string;
  content_access_status: string;
  review_text: string | null;
  reviewer_name: string | null;
  review_rating: number | null;
  review_posted_at: string | null;
  businesses: { name: string; client_agency: string | null } | null;
  ai_analysis_records: AnalysisRecord[];
};

type ApprovalDecisionRow = {
  id: string;
  decision: string;
  operator_id: string;
  operator_notes: string | null;
  decided_at: string;
};

const DECISION_LABEL: Record<string, string> = {
  approved: "Approved",
  rejected: "Rejected",
  hold: "Held for later",
};

const CLASSIFICATION_BADGE: Record<string, string> = {
  strong_potential_violation: "b-strong",
  possible_violation_needs_evidence: "b-possible",
  insufficient_evidence: "b-insufficient",
  no_apparent_violation: "b-none",
};
const CLASSIFICATION_LABEL: Record<string, string> = {
  strong_potential_violation: "Strong Potential Violation",
  possible_violation_needs_evidence: "Possible Violation — More Evidence Needed",
  insufficient_evidence: "Insufficient Evidence",
  no_apparent_violation: "No Apparent Violation",
};

async function loadCase(id: string): Promise<CaseDetail | null> {
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("review_cases")
    .select(
      "id,original_submitted_url,normalized_url,created_at,ai_analysis_status,human_approval_status,reporting_status,content_access_status,review_text,reviewer_name,review_rating,review_posted_at,businesses(name,client_agency),ai_analysis_records(id,classification,evidence_strength_reasoning,findings,report_draft,limitations,analysis_status,error_message,model,policy_version,analyzed_at,superseded)"
    )
    .eq("id", id)
    .maybeSingle();

  if (error) throw new Error(`Could not load case: ${error.message}`);
  return data as unknown as CaseDetail | null;
}

async function loadApprovalDecisions(caseId: string): Promise<ApprovalDecisionRow[]> {
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("human_approval_decisions")
    .select("id,decision,operator_id,operator_notes,decided_at")
    .eq("case_id", caseId)
    .order("decided_at", { ascending: false });

  if (error) throw new Error(`Could not load approval decisions: ${error.message}`);
  return (data ?? []) as ApprovalDecisionRow[];
}

export default async function CaseDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const caseData = await loadCase(id);
  if (!caseData) notFound();
  const approvalDecisions = await loadApprovalDecisions(id);

  const analysis =
    caseData.ai_analysis_records
      .filter((r) => !r.superseded)
      .sort((a, b) => (a.analyzed_at < b.analyzed_at ? 1 : -1))[0] ?? null;
  const priorAnalyses = caseData.ai_analysis_records.filter((r) => r.superseded);
  const decisionPending =
    caseData.human_approval_status === "awaiting_approval" || caseData.human_approval_status === "on_hold";

  return (
    <AppShell
      active="cases"
      title={caseData.businesses?.name ?? "(unknown business)"}
      subtitle={caseData.original_submitted_url}
    >
      <div className="card" style={{ padding: 20, marginBottom: 16 }}>
        <p className="fieldlabel">Case metadata</p>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 14, fontSize: 13 }}>
          <div><strong>Client agency:</strong> {caseData.businesses?.client_agency ?? "—"}</div>
          <div><strong>Reviewer:</strong> {caseData.reviewer_name ?? "—"}</div>
          <div><strong>Rating:</strong> {caseData.review_rating ?? "—"}</div>
          <div><strong>Posted:</strong> {caseData.review_posted_at ?? "—"}</div>
          <div><strong>Content access:</strong> {caseData.content_access_status}</div>
          <div><strong>Imported:</strong> {new Date(caseData.created_at).toLocaleString()}</div>
        </div>
      </div>

      <div className="card" style={{ padding: 20, marginBottom: 16 }}>
        <p className="fieldlabel">Review text</p>
        {caseData.review_text ? (
          <div className="quote">&ldquo;{caseData.review_text}&rdquo;</div>
        ) : (
          <p style={{ color: "#94A3B8", fontSize: 13 }}>
            No review content available yet (content_access_status: {caseData.content_access_status}).
          </p>
        )}
      </div>

      {!analysis && (
        <div className="card" style={{ padding: 20 }}>
          <p style={{ color: "#64748B", fontSize: 13 }}>
            No AI investigation has run for this case yet. Analysis status: <strong>{caseData.ai_analysis_status}</strong>.
          </p>
        </div>
      )}

      {analysis && analysis.analysis_status === "failed" && (
        <div className="card" style={{ padding: 20 }}>
          <p className="fieldlabel" style={{ color: "#B91C1C" }}>Analysis failed</p>
          <p style={{ fontSize: 13, color: "#B91C1C" }}>{analysis.error_message}</p>
          {caseData.ai_analysis_status === "failed" && <ReanalyzeAction caseId={caseData.id} />}
        </div>
      )}

      {analysis && analysis.analysis_status === "completed" && (
        <>
          {analysis.findings.test_mode && (
            <div className="testmodebanner" style={{ marginBottom: 16 }}>
              <strong>TEST MODE RESULT — NOT A REAL AI INVESTIGATION.</strong> No ANTHROPIC_API_KEY is
              configured, so JARVIS's mock AI provider produced this placeholder instead of a real
              model. It always reports &ldquo;no apparent violation&rdquo; and finds nothing — it exists only to
              prove the pipeline (queue, storage, this page) works end to end. Do not act on this
              result. Configure a real API key and re-run the queue for a genuine investigation.
            </div>
          )}
          <div className="card" style={{ padding: 20, marginBottom: 16 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 10, flexWrap: "wrap" }}>
              <span className={`badge ${CLASSIFICATION_BADGE[analysis.classification] ?? "b-hold"}`} style={{ fontSize: 13, padding: "6px 12px" }}>
                <span className="dot" />
                {CLASSIFICATION_LABEL[analysis.classification] ?? analysis.classification}
              </span>
              {analysis.findings.test_mode && (
                <span className="badge b-testmode" style={{ fontSize: 13, padding: "6px 12px" }}>
                  TEST MODE
                </span>
              )}
              <span style={{ fontSize: 12, color: "#64748B" }}>
                Confidence: <strong>{analysis.findings.overall_confidence ?? "—"}</strong>
              </span>
            </div>
            <p style={{ fontSize: 13, color: "#334155" }}>{analysis.evidence_strength_reasoning}</p>

            {analysis.findings.verification && (
              <div style={{ marginTop: 12, padding: 12, background: "#F8FAFC", borderRadius: 8 }}>
                <p className="fieldlabel">Independent verification pass</p>
                <p style={{ fontSize: 12.5, color: "#334155", margin: "0 0 4px" }}>
                  {analysis.findings.verification.ran
                    ? `Result: ${analysis.findings.verification.agreement} (initial pass proposed ${analysis.findings.verification.initial_classification})`
                    : "Verification pass did not run — result shown is the initial pass only."}
                </p>
                <p style={{ fontSize: 12.5, color: "#64748B", margin: 0 }}>{analysis.findings.verification.reasoning}</p>
              </div>
            )}

            <p style={{ fontSize: 11.5, color: "#94A3B8", marginTop: 10 }}>
              Model: {analysis.model} · Policy version: {analysis.policy_version} · Analyzed{" "}
              {new Date(analysis.analyzed_at).toLocaleString()}
            </p>
          </div>

          {analysis.findings.category_findings.length > 0 && (
            <div className="card" style={{ padding: 20, marginBottom: 16 }}>
              <p className="fieldlabel">Per-category findings ({analysis.findings.category_findings.length})</p>
              {analysis.findings.category_findings.map((f, i) => (
                <div key={i} className="findingcard">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span className="catchip" style={{ fontSize: 12 }}>{f.category_label}</span>
                    <span style={{ fontSize: 11.5, color: "#94A3B8" }}>Confidence: {f.confidence_level}</span>
                  </div>
                  <div className="quote">&ldquo;{f.exact_quote}&rdquo;</div>
                  <p style={{ fontSize: 12.5, margin: "6px 0" }}><strong>Meaning in context:</strong> {f.meaning_in_context}</p>
                  <p style={{ fontSize: 12.5, margin: "6px 0" }}><strong>Policy requirement:</strong> {f.policy_requirement}</p>
                  <p style={{ fontSize: 12.5, margin: "6px 0" }}><strong>Why relevant:</strong> {f.why_relevant}</p>
                  <p style={{ fontSize: 12.5, margin: "6px 0" }}><strong>Direct evidence:</strong> {f.direct_evidence}</p>
                  <p style={{ fontSize: 12.5, margin: "6px 0", color: "#64748B" }}><strong>Contextual indicators:</strong> {f.contextual_indicators}</p>
                  <p style={{ fontSize: 12.5, margin: "6px 0", color: "#64748B" }}><strong>Alternative interpretations:</strong> {f.alternative_interpretations}</p>
                  <p style={{ fontSize: 12.5, margin: "6px 0", color: "#64748B" }}><strong>Counterarguments:</strong> {f.counterarguments}</p>
                  <p style={{ fontSize: 12.5, margin: "6px 0", color: "#64748B" }}><strong>Additional evidence needed:</strong> {f.additional_evidence_needed}</p>
                </div>
              ))}
            </div>
          )}

          {analysis.report_draft && (
            <div className="card" style={{ padding: 20, marginBottom: 16 }}>
              <p className="fieldlabel">Draft report (for human review/edit before any submission)</p>
              <p style={{ fontSize: 13, whiteSpace: "pre-wrap" }}>{analysis.report_draft}</p>
            </div>
          )}

          <div className="card" style={{ padding: 20, marginBottom: 16 }}>
            <p className="fieldlabel">Stated limitations</p>
            <p style={{ fontSize: 13, color: "#64748B" }}>{analysis.limitations}</p>
          </div>
        </>
      )}

      {decisionPending && <ApprovalActions caseId={caseData.id} />}

      {approvalDecisions.length > 0 && (
        <div className="card" style={{ padding: 20, marginBottom: 16 }}>
          <p className="fieldlabel">Approval decision history</p>
          {approvalDecisions.map((d) => (
            <div key={d.id} style={{ fontSize: 12.5, padding: "8px 0", borderBottom: "1px solid #F1F5F9" }}>
              <strong>{DECISION_LABEL[d.decision] ?? d.decision}</strong> by {d.operator_id} on{" "}
              {new Date(d.decided_at).toLocaleString()}
              {d.operator_notes && <div style={{ color: "#64748B", marginTop: 2 }}>{d.operator_notes}</div>}
            </div>
          ))}
        </div>
      )}

      {priorAnalyses.length > 0 && (
        <p style={{ fontSize: 12, color: "#94A3B8", marginTop: 16 }}>
          {priorAnalyses.length} earlier (superseded) analysis attempt{priorAnalyses.length === 1 ? "" : "s"} for this case are kept in the audit trail, not shown here.
        </p>
      )}
    </AppShell>
  );
}
