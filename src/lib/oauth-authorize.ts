import { createAdminClient } from "./supabase/admin";

export type AuthorizeParams = {
  response_type?: string;
  client_id?: string;
  redirect_uri?: string;
  code_challenge?: string;
  code_challenge_method?: string;
  state?: string;
  scope?: string;
  resource?: string;
};

export type ValidatedAuthorize = {
  clientId: string;
  clientName: string;
  redirectUri: string;
  codeChallenge: string;
  state: string | null;
};

// "fatal" errors must be shown to the user, never redirected: the client or
// redirect_uri can't be trusted. "redirect" errors go back to the client.
export type AuthorizeResult =
  | { ok: true; value: ValidatedAuthorize }
  | { ok: false; kind: "fatal"; message: string }
  | { ok: false; kind: "redirect"; url: string };

export function buildRedirect(
  redirectUri: string,
  params: Record<string, string | null | undefined>
): string {
  const url = new URL(redirectUri);
  for (const [key, value] of Object.entries(params)) {
    if (value != null) url.searchParams.set(key, value);
  }
  return url.toString();
}

export async function validateAuthorizeRequest(p: AuthorizeParams): Promise<AuthorizeResult> {
  if (!p.client_id || !p.redirect_uri) {
    return { ok: false, kind: "fatal", message: "Requisição inválida: client_id e redirect_uri são obrigatórios." };
  }

  const { data: client } = await createAdminClient()
    .from("oauth_clients")
    .select("client_id, client_name, redirect_uris")
    .eq("client_id", p.client_id)
    .maybeSingle();
  if (!client) {
    return { ok: false, kind: "fatal", message: "Aplicativo desconhecido. Tente conectar novamente." };
  }
  if (!client.redirect_uris.includes(p.redirect_uri)) {
    return { ok: false, kind: "fatal", message: "Endereço de retorno não registrado para este aplicativo." };
  }

  const state = p.state ?? null;
  const fail = (error: string, description: string): AuthorizeResult => ({
    ok: false,
    kind: "redirect",
    url: buildRedirect(p.redirect_uri!, { error, error_description: description, state }),
  });

  if (p.response_type !== "code") {
    return fail("unsupported_response_type", "Apenas response_type=code é suportado");
  }
  if (!p.code_challenge || p.code_challenge_method !== "S256") {
    return fail("invalid_request", "PKCE com code_challenge_method=S256 é obrigatório");
  }
  if (!/^[A-Za-z0-9\-_]{43}$/.test(p.code_challenge)) {
    return fail("invalid_request", "code_challenge inválido");
  }

  return {
    ok: true,
    value: {
      clientId: client.client_id,
      clientName: client.client_name,
      redirectUri: p.redirect_uri,
      codeChallenge: p.code_challenge,
      state,
    },
  };
}
