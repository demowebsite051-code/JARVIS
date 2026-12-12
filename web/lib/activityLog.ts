import { createAdminClient } from "@/utils/supabase/admin";

export const EVENT_TYPES = [
  "import",
  "analysis",
  "human_decision",
  "manual_submission",
  "status_update",
] as const;
export type EventType = (typeof EVENT_TYPES)[number];

export type ActivityLogRow = {
  id: string;
  event_type: EventType;
  actor: string;
  description: string;
  created_at: string;
  case_id: string | null;
  batch_id: string | null;
  review_cases: { id: string; businesses: { name: string } | null } | null;
};

const DISPLAY_LIMIT = 100;

export async function loadActivityLog(eventType?: EventType): Promise<ActivityLogRow[]> {
  const supabase = createAdminClient();

  let query = supabase
    .from("activity_logs")
    .select("id,event_type,actor,description,created_at,case_id,batch_id,review_cases(id,businesses(name))")
    .order("created_at", { ascending: false })
    .limit(DISPLAY_LIMIT);

  if (eventType) {
    query = query.eq("event_type", eventType);
  }

  const { data, error } = await query;
  if (error) throw new Error(`Could not load activity log: ${error.message}`);
  return (data ?? []) as unknown as ActivityLogRow[];
}
