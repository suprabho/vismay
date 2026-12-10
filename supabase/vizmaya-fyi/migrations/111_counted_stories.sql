-- The desk, counted: a living version of the story "vizmaya's first 100
-- stories: the map, the lens, the sentence" (vizmaya.fyi/s/vizmaya-s-first-
-- 100-stories-the-map-the-lens-the-sentence), served at vizmaya.fyi/counted.
--
-- One row per published vizmaya story, HTML (html_stories, app_slug
-- 'vizmaya-fyi') or viz engine (stories), holding what the dashboard reads so
-- the page never loads a story's HTML: the listing fields and word count, and
-- the classification the 27 October story did by hand: strand, lens,
-- industry, countries, start year, sentence shape and recurring subjects.
--
-- Written by the daily sync (Vercel Cron → /api/counted/cron, 04:40 UTC, or
-- `pnpm --filter vizmaya-fyi counted:sync`): it adds new stories, re-reads
-- changed ones (source_version: html_stories.updated_at, or a hash of the
-- engine markdown), classifies through @vismay/ai-gateway and removes rows
-- whose story was unpublished. Strand, lens, industry and country come from
-- the story's randomizer spin where it has one (randomizer_spins.story_slug);
-- the model fills the rest. classified_at is null until a classification
-- succeeds, and the next run retries it.
--
-- Read/write helpers: apps/vizmaya-fyi/lib/counted/store.ts
-- Served by:          apps/vizmaya-fyi/app/counted/page.tsx
--
-- Service-role only (RLS on, no policies), like html_stories.

create table if not exists counted_stories (
  slug             text primary key,
  kind             text not null check (kind in ('html', 'engine')),
  title            text not null,
  description      text,
  href             text not null,
  published_at     timestamptz not null,
  format           text not null,                 -- scroll | book | board | deck | collage | quiz | engine
  category         text,                          -- html_stories.category, or the engine story's filing
  words            integer not null default 0,
  source_version   text not null,                 -- what the sync compares to re-read a story
  spin_id          uuid,
  -- The classification (null until it succeeds).
  strand           text,                          -- desk | atlas | epics | ledger | ocw | landmark | hundred | evidence | frontier | curious | essay | studio | other
  lens             text,                          -- desk stories: one of the five desk lenses
  industry         text,                          -- desk stories: a desk industry id
  countries        text[] not null default '{}',  -- ISO 3166-1 alpha-2, the places the story materially covers
  primary_country  text,                          -- null: global
  start_year       integer,                       -- the earliest year the argument leans on; negative is BCE
  shape            text,                          -- who-decides | sources-disagree | record-omits | null
  subjects         text[] not null default '{}',  -- recurring subjects ("Strait of Hormuz", "IPOs")
  classified_by    text,                          -- 'spin+model:<id>' or 'model:<id>'
  classified_at    timestamptz,
  classify_error   text,
  updated_at       timestamptz not null default now()
);

create index if not exists idx_counted_stories_published on counted_stories(published_at);

alter table counted_stories enable row level security;
