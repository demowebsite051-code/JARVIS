import type { SupabaseClient } from "@supabase/supabase-js";

// Finds an existing business by exact (case-insensitive) name + client
// agency, or creates one. No fuzzy matching — an inexact match here would
// silently merge two different businesses' cases together.
export async function findOrCreateBusiness(
  supabase: SupabaseClient,
  name: string,
  clientAgency: string | null
): Promise<{ id: string; error: string | null }> {
  const trimmedName = name.trim();

  let query = supabase
    .from("businesses")
    .select("id")
    .ilike("name", trimmedName);

  query = clientAgency
    ? query.eq("client_agency", clientAgency)
    : query.is("client_agency", null);

  const existing = await query.maybeSingle();

  if (existing.error) {
    return { id: "", error: existing.error.message };
  }
  if (existing.data) {
    return { id: existing.data.id, error: null };
  }

  const inserted = await supabase
    .from("businesses")
    .insert({ name: trimmedName, client_agency: clientAgency })
    .select("id")
    .single();

  if (inserted.error) {
    return { id: "", error: inserted.error.message };
  }
  return { id: inserted.data.id, error: null };
}
