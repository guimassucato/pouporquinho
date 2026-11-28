"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { AUTH_CODE_TTL_SECONDS, randomToken, sha256Hex } from "@/lib/oauth";
import { buildRedirect, validateAuthorizeRequest, type AuthorizeParams } from "@/lib/oauth-authorize";

const FIELDS = [
  "response_type",
  "client_id",
  "redirect_uri",
  "code_challenge",
  "code_challenge_method",
  "state",
] as const;

// Handles the consent form. Every parameter is re-validated here: the hidden
// form fields are user-controlled and must not be trusted.
export async function decideAuthorization(formData: FormData) {
  const params: AuthorizeParams = {};
  for (const field of FIELDS) {
    const value = formData.get(field);
    if (typeof value === "string" && value) params[field] = value;
  }

  const result = await validateAuthorizeRequest(params);
  if (!result.ok) {
    if (result.kind === "redirect") redirect(result.url);
    throw new Error(result.message);
  }
  const { clientId, redirectUri, codeChallenge, state } = result.value;

  if (formData.get("decision") !== "approve") {
    redirect(buildRedirect(redirectUri, { error: "access_denied", state }));
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const code = randomToken();
  const { error } = await createAdminClient()
    .from("oauth_authorization_codes")
    .insert({
      code_hash: sha256Hex(code),
      client_id: clientId,
      user_id: user.id,
      redirect_uri: redirectUri,
      code_challenge: codeChallenge,
      expires_at: new Date(Date.now() + AUTH_CODE_TTL_SECONDS * 1000).toISOString(),
    });
  if (error) {
    redirect(buildRedirect(redirectUri, { error: "server_error", state }));
  }

  redirect(buildRedirect(redirectUri, { code, state }));
}

// Disconnects an OAuth app: deleting the grant cascades to its access tokens
// and invalidates its refresh token.
export async function revokeOAuthGrant(id: string): Promise<{ error: string } | { success: true }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Não autenticado" };

  const { error } = await supabase
    .from("oauth_grants")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id);
  if (error) return { error: error.message };

  revalidatePath("/settings");
  return { success: true };
}
