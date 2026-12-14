-- Footshorts: AI previews of league / team / competition pages.
--
-- A preview is a season spread for one page: an AI-written headline, story
-- stat, 30-word story and up to four key moments, over a frozen copy of the
-- data its widgets draw (position climb, results calendar, season record,
-- title race, table). It is generated on demand, the first time a page is
-- opened after its subject has played, by GET /api/previews on the web app
-- (the mobile app calls the same endpoint), and by the worker's `previews`
-- script for the pages worth having ready.
--
-- Editions are kept forever: a row is inserted once and never rewritten, so a
-- page builds a timeline of its season. One edition per (page, season, games
-- played); that key is also the claim that stops two openers generating the
-- same edition at once. A row is `generating` while its writer runs and only
-- then `ready`; a writer that fails deletes its claim, and a claim left behind
-- by a crashed writer is taken over after a few minutes. `ready` rows are
-- never updated or deleted by the app.

create table if not exists entity_previews (
  id              uuid primary key default gen_random_uuid(),
  entity_id       uuid not null references entities(id) on delete cascade,
  kind            text not null check (kind in ('team', 'league', 'competition')),
  season          text not null,                      -- fixtures.season of the subject's competition, e.g. "26-27"
  matches_played  int  not null,                      -- finished matches the edition covers
  as_of           timestamptz not null,               -- kickoff of the latest finished match covered
  status          text not null default 'generating' check (status in ('generating', 'ready')),
  content         jsonb,                              -- PreviewContent (@footshorts/shared/previews); null while generating
  model           text,                               -- gateway model that wrote the editorial
  usage           jsonb,                              -- { input, output, total } tokens
  claimed_at      timestamptz not null default now(), -- when the writer took the claim
  generated_at    timestamptz,                        -- when the edition became ready
  unique (entity_id, season, matches_played),
  check (status = 'generating' or (content is not null and generated_at is not null))
);

-- A page reads its latest ready edition, and its edition list, newest first.
create index if not exists idx_entity_previews_latest
  on entity_previews (entity_id, generated_at desc)
  where status = 'ready';

-- The daily generation cap counts recent claims.
create index if not exists idx_entity_previews_claimed_at on entity_previews (claimed_at desc);

-- =====================================================
-- RLS: ready editions are public-read; writes are service-role only (the web
-- route and the worker), same pattern as fixtures / standings.
-- =====================================================

alter table entity_previews enable row level security;

drop policy if exists "entity_previews: public read ready" on entity_previews;
create policy "entity_previews: public read ready"
  on entity_previews for select using (status = 'ready');

-- PostgREST exposure (the auto-grant trigger doesn't always fire for
-- SQL-editor migrations). Readers get select only: the project's default
-- privileges hand anon / authenticated everything on a new table, and RLS does
-- not govern TRUNCATE, so the extras are taken away first.
revoke all   on public.entity_previews from anon, authenticated;
grant select on public.entity_previews to anon, authenticated;
grant all    on public.entity_previews to service_role;
