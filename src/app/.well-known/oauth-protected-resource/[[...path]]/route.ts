import { CORS_HEADERS, OAUTH_SCOPE, corsPreflight, issuerFor } from "@/lib/oauth";

// RFC 9728. Served both at the root and path-suffixed
// (/.well-known/oauth-protected-resource/api/mcp), as clients try either.
export function GET(request: Request) {
  const meta = issuerFor(new URL(request.url).origin);
  return Response.json(
    {
      resource: meta.resource,
      authorization_servers: [meta.issuer],
      scopes_supported: [OAUTH_SCOPE],
      bearer_methods_supported: ["header"],
      resource_name: "Pouporquinho",
    },
    { headers: CORS_HEADERS }
  );
}

export const OPTIONS = corsPreflight;
