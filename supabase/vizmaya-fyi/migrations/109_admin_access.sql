-- Admin access control: per-app memberships with roles, per-user API tokens,
-- and story ownership.
--
-- Replaces the ADMIN_ALLOWED_EMAILS allowlist (an email or a whole domain was
-- either a full admin of everything or nothing). Who may do what now lives in
-- data:
--
--   admin_memberships   one row per (user, app): 'admin', 'publisher' or
--                       'editor'. app_slug '*' covers every app; a '*' admin
--                       is a super admin (manages people, AI models, MCP
--                       sign-in).
--   admin_api_tokens    personal publish tokens (the per-user stand-in for the
--                       shared HTML_STORIES_TOKEN). Only the SHA-256 is stored.
--                       A token acts as its owner: the role is looked up from
--                       admin_memberships when it is used, so a role change or
--                       removal takes effect at once.
--   created_by          who created a story; "their own stories" for the
--                       publisher role. Null on everything older than this
--                       migration (admins and editors still see those).
--
-- The permission matrix is code: packages/content-source/src/accessRoles.ts.
-- Readers/writers: packages/content-source/src/access.ts. Docs: docs/auth.md.
--
-- Until the first membership exists the admin app keeps honouring
-- ADMIN_ALLOWED_EMAILS, so applying this locks nobody out. Granting the first
-- membership (the Access page, or `pnpm --filter admin run grant-access`) ends
-- that: from then on only members get in.
--
-- Service-role only (RLS on, no policies): every reader is server-side.

create table if not exists admin_memberships (
  user_id     uuid not null references auth.users (id) on delete cascade,
  -- An apps.slug, or '*' for every app. Not a foreign key because of '*', and
  -- because admin sections exist for apps with no row in `apps`.
  app_slug    text not null check (app_slug = '*' or app_slug ~ '^[a-z0-9][a-z0-9_-]{0,63}$'),
  role        text not null check (role in ('admin', 'publisher', 'editor')),
  created_at  timestamptz not null default now(),
  created_by  uuid references auth.users (id) on delete set null,
  primary key (user_id, app_slug)
);

create index if not exists idx_admin_memberships_app on admin_memberships (app_slug);

create table if not exists admin_api_tokens (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users (id) on delete cascade,
  name          text not null,
  -- sha256 hex of the token; the token itself is shown once, at creation.
  token_hash    text not null unique,
  -- The first characters of the token, to tell tokens apart in the list.
  token_prefix  text not null,
  created_at    timestamptz not null default now(),
  last_used_at  timestamptz,
  revoked_at    timestamptz
);

create index if not exists idx_admin_api_tokens_user on admin_api_tokens (user_id);

alter table admin_memberships enable row level security;
alter table admin_api_tokens enable row level security;

-- Ownership.
alter table stories add column if not exists created_by uuid references auth.users (id) on delete set null;
alter table html_stories add column if not exists created_by uuid references auth.users (id) on delete set null;
alter table html_story_versions add column if not exists created_by uuid references auth.users (id) on delete set null;

create index if not exists idx_stories_created_by on stories (created_by) where created_by is not null;
create index if not exists idx_html_stories_created_by on html_stories (created_by) where created_by is not null;

-- Email lookups against auth.users, for the Access page. public.profiles
-- carries an email only for users created after migration 054, so these read
-- the source. Service role only: functions in `public` are executable by anon
-- and authenticated by default, and these would let anyone enumerate accounts.
create or replace function public.admin_user_id_by_email(p_email text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select id from auth.users where lower(email) = lower(trim(p_email)) limit 1;
$$;

create or replace function public.admin_user_emails(p_ids uuid[])
returns table (id uuid, email text)
language sql
stable
security definer
set search_path = ''
as $$
  select u.id, u.email::text from auth.users u where u.id = any (p_ids);
$$;

revoke all on function public.admin_user_id_by_email(text) from public, anon, authenticated;
revoke all on function public.admin_user_emails(uuid[]) from public, anon, authenticated;
grant execute on function public.admin_user_id_by_email(text) to service_role;
grant execute on function public.admin_user_emails(uuid[]) to service_role;

notify pgrst, 'reload schema';
