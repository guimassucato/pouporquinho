import { CORS_HEADERS, OAUTH_SCOPE, corsPreflight, issuerFor } from "@/lib/oauth";

// RFC 8414 authorization server metadata.
export function GET(request: Request) {
  const meta = issuerFor(new URL(request.url).origin);
  return Response.json(
    {
      issuer: meta.issuer,
      authorization_endpoint: meta.authorizationEndpoint,
      token_endpoint: meta.tokenEndpoint,
      registration_endpoint: meta.registrationEndpoint,
      scopes_supported: [OAUTH_SCOPE],
      response_types_supported: ["code"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      token_endpoint_auth_methods_supported: ["none", "client_secret_post", "client_secret_basic"],
      code_challenge_methods_supported: ["S256"],
    },
    { headers: CORS_HEADERS }
  );
}

export const OPTIONS = corsPreflight;
