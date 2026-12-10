import { createClient as createSupabaseClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

// Service-role client — bypasses RLS. Server-side only: never import this
// file from a "use client" component or anything that ships to the browser.
// Used for operations that must write regardless of RLS policy (imports,
// AI analysis writes, status updates) where the actor is JARVIS's own
// server code, not an end-user session.
export const createAdminClient = () => {
  if (!serviceRoleKey) {
    throw new Error(
      "SUPABASE_SERVICE_ROLE_KEY is not set. Required for server-side writes."
    );
  }
  return createSupabaseClient(supabaseUrl!, serviceRoleKey, {
    auth: { persistSession: false },
  });
};
