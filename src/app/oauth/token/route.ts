import { createAdminClient } from "@/lib/supabase/admin";
import { hashApiToken } from "@/lib/api-tokens";
import {
  CORS_HEADERS,
  corsPreflight,
  issueTokens,
  oauthError,
  safeEqual,
  sha256Hex,
  verifyPkce,
} from "@/lib/oauth";

type Db = ReturnType<typeof createAdminClient>;
type Client = { client_id: string; client_name: string };

// Resolves and authenticates the client from client_secret_basic, or from the
// form body (client_secret_post / public "none" clients).
async function authenticateClient(
  db: Db,
  request: Request,
  form: URLSearchParams
): Promise<Client | null> {
  let clientId = form.get("client_id");
  let clientSecret = form.get("client_secret");

  const basic = /^Basic\s+(\S+)$/i.exec(request.headers.get("authorization") ?? "");
  if (basic) {
    const decoded = Buffer.from(basic[1], "base64").toString("utf8");
    const sep = decoded.indexOf(":");
    if (sep < 0) return null;
    clientId = decodeURIComponent(decoded.slice(0, sep));
    clientSecret = decodeURIComponent(decoded.slice(sep + 1));
  }
  if (!clientId) return null;

  const { data: client } = await db
    .from("oauth_clients")
    .select("client_id, client_name, client_secret_hash")
    .eq("client_id", clientId)
    .maybeSingle();
  if (!client) return null;

  if (client.client_secret_hash) {
    if (!clientSecret || !safeEqual(sha256Hex(clientSecret), client.client_secret_hash)) {
      return null;
    }
  }
  return { client_id: client.client_id, client_name: client.client_name };
}

async function authorizationCodeGrant(db: Db, client: Client, form: URLSearchParams) {
  const code = form.get("code");
  const redirectUri = form.get("redirect_uri");
  const codeVerifier = form.get("code_verifier");
  if (!code || !redirectUri || !codeVerifier) {
    return oauthError("invalid_request", "code, redirect_uri e code_verifier são obrigatórios");
  }

  // Consume the code atomically: only the first exchange can succeed.
  const { data: authCode } = await db
    .from("oauth_authorization_codes")
    .update({ used_at: new Date().toISOString() })
    .eq("code_hash", sha256Hex(code))
    .is("used_at", null)
    .gt("expires_at", new Date().toISOString())
    .select("client_id, user_id, redirect_uri, code_challenge")
    .maybeSingle();

  if (
    !authCode ||
    authCode.client_id !== client.client_id ||
    authCode.redirect_uri !== redirectUri ||
    !verifyPkce(codeVerifier, authCode.code_challenge)
  ) {
    return oauthError("invalid_grant", "Código de autorização inválido ou expirado");
  }

  // Reconnecting the same app reuses its grant (rotating its refresh token).
  const { data: grant } = await db
    .from("oauth_grants")
    .upsert(
      { user_id: authCode.user_id, client_id: client.client_id },
      { onConflict: "user_id,client_id" }
    )
    .select("id, user_id")
    .single();
  if (!grant) return oauthError("server_error", "Falha ao criar autorização", 500);

  const tokens = await issueTokens(db, grant, client.client_name);
  if (!tokens) return oauthError("server_error", "Falha ao emitir tokens", 500);
  return tokenResponse(tokens);
}

async function refreshTokenGrant(db: Db, client: Client, form: URLSearchParams) {
  const refreshToken = form.get("refresh_token");
  if (!refreshToken) return oauthError("invalid_request", "refresh_token é obrigatório");

  const refreshHash = hashApiToken(refreshToken);
  const { data: grant } = await db
    .from("oauth_grants")
    .select("id, user_id, client_id, refresh_expires_at")
    .eq("refresh_token_hash", refreshHash)
    .maybeSingle();

  if (
    !grant ||
    grant.client_id !== client.client_id ||
    !grant.refresh_expires_at ||
    new Date(grant.refresh_expires_at) <= new Date()
  ) {
    return oauthError("invalid_grant", "Refresh token inválido ou expirado");
  }

  const tokens = await issueTokens(db, grant, client.client_name, refreshHash);
  if (!tokens) return oauthError("invalid_grant", "Refresh token inválido ou expirado");
  return tokenResponse(tokens);
}

function tokenResponse(tokens: object) {
  return Response.json(tokens, {
    headers: { ...CORS_HEADERS, "Cache-Control": "no-store", Pragma: "no-cache" },
  });
}

export async function POST(request: Request) {
  let form: URLSearchParams;
  try {
    form = new URLSearchParams(await request.text());
  } catch {
    return oauthError("invalid_request", "Corpo inválido");
  }

  const db = createAdminClient();
  const client = await authenticateClient(db, request, form);
  if (!client) return oauthError("invalid_client", "Cliente inválido", 401);

  switch (form.get("grant_type")) {
    case "authorization_code":
      return authorizationCodeGrant(db, client, form);
    case "refresh_token":
      return refreshTokenGrant(db, client, form);
    default:
      return oauthError("unsupported_grant_type", "grant_type não suportado");
  }
}

export const OPTIONS = corsPreflight;
