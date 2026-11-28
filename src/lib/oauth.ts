import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import { generateApiToken, hashApiToken } from "./api-tokens";

// Minimal OAuth 2.1 authorization server for /api/mcp: dynamic client
// registration, authorization code + PKCE (S256 only), refresh token rotation.

export const ACCESS_TOKEN_TTL_SECONDS = 60 * 60; // 1h
export const REFRESH_TOKEN_TTL_SECONDS = 60 * 60 * 24 * 90; // 90 days, renewed on use
export const AUTH_CODE_TTL_SECONDS = 60 * 10; // 10 min
export const OAUTH_SCOPE = "mcp";

type Db = SupabaseClient<Database>;

export function randomToken(prefix = ""): string {
  return prefix + randomBytes(32).toString("base64url");
}

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}

export function verifyPkce(codeVerifier: string, codeChallenge: string): boolean {
  // RFC 7636: verifier is 43-128 chars of [A-Za-z0-9-._~].
  if (!/^[A-Za-z0-9\-._~]{43,128}$/.test(codeVerifier)) return false;
  const computed = createHash("sha256").update(codeVerifier).digest("base64url");
  return safeEqual(computed, codeChallenge);
}

// Registered redirect URIs must be https, or http on loopback (native/CLI clients).
export function isAllowedRedirectUri(uri: string): boolean {
  let url: URL;
  try {
    url = new URL(uri);
  } catch {
    return false;
  }
  if (url.hash) return false;
  if (url.protocol === "https:") return true;
  return (
    url.protocol === "http:" &&
    (url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "[::1]")
  );
}

export function issuerFor(origin: string) {
  return {
    issuer: origin,
    resource: `${origin}/api/mcp`,
    authorizationEndpoint: `${origin}/oauth/authorize`,
    tokenEndpoint: `${origin}/oauth/token`,
    registrationEndpoint: `${origin}/oauth/register`,
    resourceMetadata: `${origin}/.well-known/oauth-protected-resource`,
  };
}

export type TokenResponse = {
  access_token: string;
  token_type: "Bearer";
  expires_in: number;
  refresh_token: string;
  scope: string;
};

// Rotates the grant's refresh token and mints a fresh access token. Expired
// access tokens of the grant are swept here so the table doesn't grow forever.
//
// When refreshing, pass the hash of the presented refresh token: the update
// only matches if it is still current, so a refresh token works exactly once
// even under concurrent requests.
export async function issueTokens(
  db: Db,
  grant: { id: string; user_id: string },
  clientName: string,
  presentedRefreshHash?: string
): Promise<TokenResponse | null> {
  const now = Date.now();
  const refreshToken = randomToken("ppr_");
  const access = generateApiToken();

  let rotate = db
    .from("oauth_grants")
    .update({
      refresh_token_hash: hashApiToken(refreshToken),
      refresh_expires_at: new Date(now + REFRESH_TOKEN_TTL_SECONDS * 1000).toISOString(),
      last_used_at: new Date(now).toISOString(),
    })
    .eq("id", grant.id);
  if (presentedRefreshHash) rotate = rotate.eq("refresh_token_hash", presentedRefreshHash);
  const { data: rotated, error: grantError } = await rotate.select("id");
  if (grantError || !rotated?.length) return null;

  await db
    .from("api_tokens")
    .delete()
    .eq("grant_id", grant.id)
    .lt("expires_at", new Date(now).toISOString());

  const { error: tokenError } = await db.from("api_tokens").insert({
    name: clientName,
    token_hash: access.hash,
    token_prefix: access.prefix,
    user_id: grant.user_id,
    grant_id: grant.id,
    expires_at: new Date(now + ACCESS_TOKEN_TTL_SECONDS * 1000).toISOString(),
  });
  if (tokenError) return null;

  return {
    access_token: access.token,
    token_type: "Bearer",
    expires_in: ACCESS_TOKEN_TTL_SECONDS,
    refresh_token: refreshToken,
    scope: OAUTH_SCOPE,
  };
}

export function oauthError(error: string, description: string, status = 400): Response {
  return Response.json(
    { error, error_description: description },
    { status, headers: { ...CORS_HEADERS, "Cache-Control": "no-store" } }
  );
}

// Browser-based clients (e.g. MCP Inspector) call the discovery/token endpoints
// cross-origin. These endpoints never rely on cookies, so a wildcard is safe.
export const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, MCP-Protocol-Version",
};

export function corsPreflight(): Response {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}
