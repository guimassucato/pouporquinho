import { createAdminClient } from "@/lib/supabase/admin";
import {
  CORS_HEADERS,
  corsPreflight,
  isAllowedRedirectUri,
  oauthError,
  randomToken,
  sha256Hex,
} from "@/lib/oauth";

// RFC 7591 dynamic client registration. Open by design (that's how MCP
// clients onboard themselves): a registered client gets nothing until a
// logged-in user explicitly approves it on the consent screen.

const AUTH_METHODS = ["none", "client_secret_post", "client_secret_basic"] as const;
type AuthMethod = (typeof AUTH_METHODS)[number];

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return oauthError("invalid_client_metadata", "Corpo JSON inválido");
  }

  const redirectUris = body.redirect_uris;
  if (
    !Array.isArray(redirectUris) ||
    redirectUris.length === 0 ||
    redirectUris.length > 10 ||
    !redirectUris.every((uri) => typeof uri === "string" && isAllowedRedirectUri(uri))
  ) {
    return oauthError(
      "invalid_redirect_uri",
      "redirect_uris deve listar URLs https (ou http em localhost)"
    );
  }

  const requestedMethod = body.token_endpoint_auth_method ?? "none";
  if (!AUTH_METHODS.includes(requestedMethod as AuthMethod)) {
    return oauthError("invalid_client_metadata", "token_endpoint_auth_method não suportado");
  }
  const authMethod = requestedMethod as AuthMethod;

  const grantTypes = body.grant_types ?? ["authorization_code", "refresh_token"];
  if (
    !Array.isArray(grantTypes) ||
    !grantTypes.every((g) => g === "authorization_code" || g === "refresh_token")
  ) {
    return oauthError("invalid_client_metadata", "grant_types não suportado");
  }

  const clientName =
    typeof body.client_name === "string" && body.client_name.trim()
      ? body.client_name.trim().slice(0, 100)
      : "Cliente MCP";

  const clientId = randomToken("ppc_");
  const clientSecret = authMethod === "none" ? null : randomToken("pps_");

  const { error } = await createAdminClient()
    .from("oauth_clients")
    .insert({
      client_id: clientId,
      client_secret_hash: clientSecret ? sha256Hex(clientSecret) : null,
      client_name: clientName,
      redirect_uris: redirectUris as string[],
    });
  if (error) return oauthError("server_error", "Falha ao registrar cliente", 500);

  return Response.json(
    {
      client_id: clientId,
      ...(clientSecret ? { client_secret: clientSecret, client_secret_expires_at: 0 } : {}),
      client_id_issued_at: Math.floor(Date.now() / 1000),
      client_name: clientName,
      redirect_uris: redirectUris,
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: authMethod,
    },
    { status: 201, headers: { ...CORS_HEADERS, "Cache-Control": "no-store" } }
  );
}

export const OPTIONS = corsPreflight;
