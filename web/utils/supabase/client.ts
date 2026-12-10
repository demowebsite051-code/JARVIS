import { createBrowserClient } from "@supabase/ssr";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

// Browser client — safe to use in "use client" components. Uses the
// publishable/anon key only, so it is still bound by RLS.
export const createClient = () => createBrowserClient(supabaseUrl!, supabaseKey!);
