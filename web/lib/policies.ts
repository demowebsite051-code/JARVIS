import { createAdminClient } from "@/utils/supabase/admin";
import type { PolicyReference } from "./investigate";

export async function loadCurrentPolicies(): Promise<PolicyReference[]> {
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("policy_references")
    .select("category_key,category_label,source_excerpt,source_url,policy_version")
    .eq("is_current", true);

  if (error) {
    throw new Error(`Could not load policy references: ${error.message}`);
  }
  if (!data || data.length === 0) {
    throw new Error(
      "No current policy_references found — the investigation engine has no policies to check against. Seed policy_references first."
    );
  }
  return data as PolicyReference[];
}
