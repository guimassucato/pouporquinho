import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { SettingsClient } from "./settings-client";

export default async function SettingsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const [{ data: profile }, { data: apiTokens }, { data: grants }] = await Promise.all([
    supabase.from("profiles").select("full_name").eq("id", user!.id).single(),
    supabase
      .from("api_tokens")
      .select("id, name, token_prefix, last_used_at, created_at")
      .is("grant_id", null) // OAuth-issued tokens are managed via connected apps
      .order("created_at", { ascending: false }),
    supabase
      .from("oauth_grants")
      .select("id, client_id, last_used_at, created_at")
      .order("created_at", { ascending: false }),
  ]);

  // oauth_clients has no RLS policies (it holds redirect URIs and secret
  // hashes), so names are looked up server-side for the user's own grants only.
  const clientIds = (grants ?? []).map((grant) => grant.client_id);
  const { data: clients } = clientIds.length
    ? await createAdminClient()
        .from("oauth_clients")
        .select("client_id, client_name")
        .in("client_id", clientIds)
    : { data: [] };
  const clientNames = new Map((clients ?? []).map((c) => [c.client_id, c.client_name]));

  const connectedApps = (grants ?? []).map((grant) => ({
    id: grant.id,
    client_name: clientNames.get(grant.client_id) ?? "App",
    last_used_at: grant.last_used_at,
    created_at: grant.created_at,
  }));

  return (
    <SettingsClient
      email={user?.email ?? ""}
      fullName={profile?.full_name ?? ""}
      apiTokens={apiTokens ?? []}
      connectedApps={connectedApps}
    />
  );
}
