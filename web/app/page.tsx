import { AppShell } from "./components/AppShell";
import { loadDashboardStats } from "@/lib/dashboardStats";
import { getAiProvider } from "@/lib/aiProvider";
import Link from "next/link";

// Live counts straight from Supabase on every request — never cached, since
// import/queue/approval activity changes these numbers continuously.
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
  unknown: "Pending",
};

function Stat({
  label,
  value,
  foot,
  dotColor,
  iconBg,
}: {
  label: string;
  value: number;
  foot: string;
  dotColor: string;
  iconBg: string;
}) {
  return (
    <div className="stat">
      <div className="stat-top">
        <span className="stat-label">{label}</span>
        <span className="stat-icon" style={{ background: iconBg }}>
          <span className="stat-dot" style={{ background: dotColor }} />
        </span>
      </div>
      <div className="stat-value">{value.toLocaleString()}</div>
      <div className="stat-foot">{foot}</div>
    </div>
  );
}

function FunnelRow({ label, count, max }: { label: string; count: number; max: number }) {
  const pct = max > 0 ? Math.max(2, Math.round((count / max) * 100)) : 0;
  return (
    <div className="funnel-row">
      <span className="funnel-label">{label}</span>
      <div className="funnel-track">
        <div className="funnel-fill" style={{ width: `${pct}%` }} />
      </div>
      <span className="funnel-count">{count.toLocaleString()}</span>
    </div>
  );
}

export default async function DashboardPage() {
  const stats = await loadDashboardStats();
  const aiProvider = getAiProvider();

  const analyzed = stats.potentialViolations + stats.insufficientEvidence + stats.noApparentViolation;
  const funnelMax = Math.max(stats.totalImported, 1);

  return (
    <AppShell
      active="dashboard"
      title="Dashboard Overview"
      subtitle="Pipeline health across all client agencies and review batches, from import through manual Google submission."
    >
      {aiProvider.isTestMode && (
        <div className="testmodebanner" style={{ marginBottom: 20 }}>
          <strong>TEST MODE ACTIVE:</strong> No ANTHROPIC_API_KEY is configured in this environment.
          Every AI investigation below is running on JARVIS's mock provider — a deterministic
          placeholder that always reports &ldquo;no apparent violation&rdquo; and never a real finding, so it
          can never be mistaken for a genuine result. It exists to prove the import → queue →
          analysis → case pipeline works end to end without requiring API credits. Configure a real
          key to enable actual AI analysis.
        </div>
      )}
      <p className="section-label">Import &amp; Validation</p>
      <div className="grid4" style={{ marginBottom: 22 }}>
        <Stat
          label="Total Imported Reviews"
          value={stats.totalImported}
          foot="Across all submitted batches"
          dotColor="#4F46E5"
          iconBg="#EEF2FF"
        />
        <Stat
          label="Valid URLs"
          value={stats.validUrls}
          foot={
            stats.totalImported > 0
              ? `${((stats.validUrls / stats.totalImported) * 100).toFixed(1)}% of imported links`
              : "No imports yet"
          }
          dotColor="#0E7490"
          iconBg="#ECFEFF"
        />
        <Stat
          label="Invalid URLs"
          value={stats.invalidUrls}
          foot="Malformed or non-review links"
          dotColor="#DC2626"
          iconBg="#FEF2F2"
        />
        <Stat
          label="Duplicate Reviews"
          value={stats.duplicateUrls}
          foot="Skipped, already in system"
          dotColor="#64748B"
          iconBg="#F1F5F9"
        />
      </div>

      <p className="section-label">AI Analysis Pipeline</p>
      <div className="grid4" style={{ marginBottom: 22 }}>
        <Stat
          label="Awaiting AI Analysis"
          value={stats.awaitingAnalysis}
          foot="Not started, queued, or in progress"
          dotColor="#64748B"
          iconBg="#F1F5F9"
        />
        <Stat
          label="Potential Policy Violations"
          value={stats.potentialViolations}
          foot="Strong + possible, combined"
          dotColor="#B91C1C"
          iconBg="#FEF2F2"
        />
        <Stat
          label="Insufficient Evidence"
          value={stats.insufficientEvidence}
          foot="Investigated, evidence too weak"
          dotColor="#475569"
          iconBg="#F1F5F9"
        />
        <Stat
          label="No Apparent Violation"
          value={stats.noApparentViolation}
          foot="Reviewed, no policy concern found"
          dotColor="#15803D"
          iconBg="#F0FDF4"
        />
      </div>

      <p className="section-label">Human Review &amp; Reporting Outcomes</p>
      <div className="grid5" style={{ marginBottom: 28 }}>
        <Stat
          label="Awaiting Approval"
          value={stats.awaitingApproval}
          foot="In operator queue"
          dotColor="#4338CA"
          iconBg="#EEF2FF"
        />
        <Stat
          label="Approved Reports"
          value={stats.approvedReports}
          foot="Ready for manual filing"
          dotColor="#047857"
          iconBg="#ECFDF5"
        />
        <Stat
          label="Manually Submitted"
          value={stats.manuallySubmitted}
          foot="Filed by an operator on Google"
          dotColor="#1D4ED8"
          iconBg="#EFF6FF"
        />
        <Stat
          label="Confirmed Removed"
          value={stats.confirmedRemoved}
          foot="Verified by operator on Google"
          dotColor="#16A34A"
          iconBg="#F0FDF4"
        />
        <Stat
          label="Rejected Reports"
          value={stats.rejectedReports}
          foot="Google declined action"
          dotColor="#B91C1C"
          iconBg="#FEF2F2"
        />
      </div>

      <div className="row2">
        <div className="col-main">
          <div className="plaincard">
            <p className="section-label" style={{ marginBottom: 4 }}>
              Pipeline Funnel
            </p>
            <p style={{ fontSize: 12.5, color: "#94A3B8", margin: "0 0 14px" }}>
              Live counts. Each stage still requires human approval and manual Google submission.
            </p>
            <FunnelRow label="Imported" count={stats.totalImported} max={funnelMax} />
            <FunnelRow label="Valid & deduplicated" count={stats.validUrls} max={funnelMax} />
            <FunnelRow label="AI analysis complete" count={analyzed} max={funnelMax} />
            <FunnelRow label="Flagged (strong/possible)" count={stats.potentialViolations} max={funnelMax} />
            <FunnelRow label="Approved by operator" count={stats.approvedReports} max={funnelMax} />
            <FunnelRow label="Manually submitted" count={stats.manuallySubmitted} max={funnelMax} />
            <FunnelRow label="Confirmed removed" count={stats.confirmedRemoved} max={funnelMax} />
          </div>
        </div>
        <div className="col-side">
          <div className="plaincard">
            <p className="section-label" style={{ marginBottom: 2 }}>
              Needs Your Review
            </p>
            <p style={{ fontSize: 12.5, color: "#94A3B8", margin: "0 0 6px" }}>
              Oldest cases awaiting a human decision.
            </p>
            <div className="qlist">
              {stats.needsReview.length === 0 && (
                <p style={{ fontSize: 12.5, color: "#94A3B8", padding: "10px 0" }}>
                  Nothing awaiting approval right now.
                </p>
              )}
              {stats.needsReview.map((item) => (
                <div className="qitem" key={item.id}>
                  <div>
                    <p className="qbiz">{item.businessName}</p>
                    <p className="qmeta">
                      <span
                        className={`badge ${CLASSIFICATION_BADGE[item.classification] ?? "b-hold"}`}
                        style={{ padding: "2px 7px", fontSize: 11 }}
                      >
                        <span className="dot" />
                        {CLASSIFICATION_LABEL[item.classification] ?? item.classification}
                      </span>
                      &nbsp;{item.daysWaiting}d waiting
                    </p>
                  </div>
                  <Link className="viewlink" href={`/cases/${item.id}`}>
                    Review →
                  </Link>
                </div>
              ))}
            </div>
            <div style={{ marginTop: 14, textAlign: "right" }}>
              <Link href="/cases" style={{ fontSize: 12.5, fontWeight: 700 }}>
                View all cases →
              </Link>
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
