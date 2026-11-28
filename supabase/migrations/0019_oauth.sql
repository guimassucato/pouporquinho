-- OAuth 2.1 authorization server for the MCP endpoint, so clients that only
-- speak OAuth (e.g. claude.ai custom connectors) can connect without a
-- manually pasted token.
--
-- Flow: the client registers itself (dynamic client registration), sends the
-- user to /oauth/authorize, the user approves on a consent screen, the client
-- exchanges the one-time code (with PKCE) for an access + refresh token.
--
-- Access tokens live in api_tokens (so /api/mcp validates both kinds the same
-- way), linked to an oauth_grants row and with an expiry. Revoking a grant
-- (= disconnecting the app in Settings) cascades to its access tokens.
--
-- Only hashes of secrets/codes/tokens are stored. All tables except
-- oauth_grants are touched exclusively by the service role (no policies).

create table public.oauth_clients (
  client_id text primary key,
  client_secret_hash text,
  client_name text not null,
  redirect_uris text[] not null,
  created_at timestamptz not null default now()
);

alter table public.oauth_clients enable row level security;
alter table public.oauth_clients force row level security;

-- One row per (user, client) authorization; holds the current refresh token.
create table public.oauth_grants (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  client_id text not null references public.oauth_clients (client_id) on delete cascade,
  refresh_token_hash text unique,
  refresh_expires_at timestamptz,
  last_used_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, client_id)
);

create index oauth_grants_client_id_idx on public.oauth_grants (client_id);

alter table public.oauth_grants enable row level security;
alter table public.oauth_grants force row level security;

create policy "oauth_grants_select_own" on public.oauth_grants
  for select using (user_id = (select auth.uid()));
create policy "oauth_grants_delete_own" on public.oauth_grants
  for delete using (user_id = (select auth.uid()));

create table public.oauth_authorization_codes (
  code_hash text primary key,
  client_id text not null references public.oauth_clients (client_id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  redirect_uri text not null,
  code_challenge text not null,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create index oauth_authorization_codes_client_id_idx on public.oauth_authorization_codes (client_id);
create index oauth_authorization_codes_user_id_idx on public.oauth_authorization_codes (user_id);

alter table public.oauth_authorization_codes enable row level security;
alter table public.oauth_authorization_codes force row level security;

-- OAuth-issued access tokens: personal tokens keep grant_id/expires_at null.
alter table public.api_tokens
  add column grant_id uuid references public.oauth_grants (id) on delete cascade,
  add column expires_at timestamptz;

create index api_tokens_grant_id_idx on public.api_tokens (grant_id);
