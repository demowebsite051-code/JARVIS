import { AppShell } from "../components/AppShell";
import { loadActivityLog, EVENT_TYPES, type EventType } from "@/lib/activityLog";
import Link from "next/link";

// Live audit trail — every import, analysis, human decision and status
// update writes here immediately, same reasoning as the other real pages.
export const instant = false;

const TYPE_CLASS: Record<EventType, string> = {
  import: "t-import",
  analysis: "t-analysis",
  human_decision: "t-decision",
  manual_submission: "t-submission",
  status_update: "t-status",
};
const TYPE_LABEL: Record<EventType, string> = {
  import: "Import",
  analysis: "AI Analysis",
  human_decision: "Human Decision",
  manual_submission: "Manual Submission",
  status_update: "Status Update",
};
const CHIP_LABEL: Record<EventType, string> = {
  import: "Import History",
  analysis: "Analysis History",
  human_decision: "Human Decisions",
  manual_submission: "Manual Submissions",
  status_update: "Status Updates",
};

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

function isEventType(value: string | undefined): value is EventType {
  return !!value && (EVENT_TYPES as readonly string[]).includes(value);
}

export default async function HistoryPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string }>;
}) {
  const { type } = await searchParams;
  const activeType = isEventType(type) ? type : undefined;
  const logs = await loadActivityLog(activeType);

  return (
    <AppShell
      active="history"
      title="History & Activity Logs"
      subtitle="A complete, timestamped audit trail of every import, analysis, human decision and manually recorded status update."
    >
      <div className="filterbar" style={{ border: "none", padding: "0 0 16px" }}>
        <Link href="/history" className={`chip${activeType ? "" : " active"}`}>
          All Activity
        </Link>
        {EVENT_TYPES.map((t) => (
          <Link key={t} href={`/history?type=${t}`} className={`chip${activeType === t ? " active" : ""}`}>
            {CHIP_LABEL[t]}
          </Link>
        ))}
      </div>

      <div className="card">
        {logs.length === 0 && (
          <div style={{ textAlign: "center", color: "#94A3B8", padding: 28, fontSize: 13 }}>
            No activity recorded yet{activeType ? ` for ${CHIP_LABEL[activeType].toLowerCase()}` : ""}.
          </div>
        )}
        {logs.map((log) => {
          const businessName = log.review_cases?.businesses?.name;
          return (
            <div key={log.id} className="logrow">
              <span className={`logtype ${TYPE_CLASS[log.event_type]}`}>{TYPE_LABEL[log.event_type]}</span>
              <div className="logbody">
                <p className="logtext">
                  {businessName && <b>{businessName}</b>}
                  {businessName ? " — " : ""}
                  {log.description}
                </p>
                <p className="logmeta">
                  Recorded by {log.actor}
                  {log.case_id && (
                    <>
                      {" · "}
                      <Link href={`/cases/${log.case_id}`} style={{ fontWeight: 600 }}>
                        View case →
                      </Link>
                    </>
                  )}
                </p>
              </div>
              <span className="logtime">{timeAgo(log.created_at)}</span>
            </div>
          );
        })}
      </div>
    </AppShell>
  );
}
