# Footshorts

InShorts-style football news app. Swipe 60-word AI-summarized cards, follow leagues/teams/players, get live match context inline.

## Stack

- **Mobile:** React Native (Expo SDK 52+), TypeScript, NativeWind (Tailwind), Phosphor icons, Reanimated 3
- **Web:** Next.js (App Router) + Tailwind — admin tools, onboarding, public story/league/team pages
- **Backend:** Supabase (Postgres + Auth + Realtime)
- **Ingestion worker:** Node/TS, run on GitHub Actions cron
- **AI:** Vercel AI Gateway — Jev decides what's football and which tags are real subjects; Claude Haiku 5.5 summarises + extracts entities
- **Stats:** football-data.org (fixtures, standings, scores)
- **Analytics:** Amplitude on web + mobile. One shared event taxonomy in `packages/shared/src/analytics.ts`; per-app SDK wrappers in `web/lib/analytics.ts` (Browser SDK, autocaptured page views) and `mobile/src/lib/analytics.ts` (React Native SDK, explicit `screen_viewed`). No-ops without `NEXT_PUBLIC_AMPLITUDE_API_KEY` / `EXPO_PUBLIC_AMPLITUDE_API_KEY`.
- **News source:** RSS from 15–20 publishers (BBC, Guardian, ESPN FC, OneFootball, Goal, etc.)

## Monorepo layout

```
footshorts/
├── apps/
│   ├── mobile/          # Expo RN app
│   ├── web/             # Next.js app (admin + public pages + onboarding)
│   └── worker/          # RSS ingest, AI pipeline (Jev + Claude), fixtures + scores refresh
├── packages/
│   ├── shared/          # Shared types, zod schemas, Supabase client
│   └── brand/           # Shared brand tokens (colors, logos)
├── supabase/
│   └── migrations/      # SQL schema
├── .github/workflows/   # ingest.yml (hourly), scores.yml (every 12h)
└── docs/                # Architecture notes, phase plans
```

## Worker scripts

Run from repo root:

- `npm run worker:seed` — seed competitions/teams/players
- `npm run worker:ingest` — pull RSS, classify via Jev, summarize via Claude Haiku, resolve + gate entities, write articles

Worker also includes `scores.ts` (live + recent results refresh), `fixtures.ts` (upcoming fixtures + standings), `entityResolver.ts`, and `backfillColors.ts` / `backfillImages.ts` one-shots.

## Web / mobile dev

- `npm run web:dev` — Next.js dev server
- `npm run web:build` — production build
- `npm run mobile:start` — Expo dev server
- `npm run mobile:android` — Android dev build
- `npm run mobile:release` — release build
- `npm run typecheck` — typecheck all workspaces

## Data flow

```
RSS feeds ─▶ worker (hourly via GH Actions) ─▶ Jev + Claude ─▶ Supabase
                                                                  │
football-data.org ─▶ scores worker (every 12h) ───────────────────┤
                                                                  ▼
                                        RN + web ◀── follow graph queries
```

## HTML stories (`footshorts.com/s/<slug>`)

Agent-authored pages, hosted as written: any agent (Claude, ChatGPT, Cursor, …)
reads the brief, writes one self-contained HTML file and posts it; the web app
serves it under a CSP sandbox wrapped only in the Footshorts header and footer,
and lists it on the feed's **Editorial** tab beside the viz-engine stories.
Shared machinery in [`packages/html-stories`](../../packages/html-stories)
(rows in the shared `html_stories` table with `app_slug = 'footshorts'`); full
notes in [`apps/vizmaya-fyi/CLAUDE.md`](../vizmaya-fyi/CLAUDE.md#html-stories-sslug--agent-authored-pages).

- **Brief:** `GET /api/html-stories/brief` — the footshorts house style
  (classic theme, Forum / Space Grotesk / Space Mono), chrome and posting
  rules. `?style=random` borrows a palette and fonts from an editorial story;
  `?tone=humorous` asks for a wry, a little sarcastic voice.
  `?fixtures=<id>,<id>&prompt=…` (with the publish token as a bearer) appends
  the **match context** for up to forty matches: Opta facts and the full stat
  set, the timeline, Opta's insights and commentary, the build-up, each side's
  form and schedule, the league table and the competition's next fixtures.
  Admin's `/footshorts/html-stories` tab builds the same brief from a match
  picker ("Copy agent brief").
- **Publish:** `POST /api/html-stories?slug=…&publish=1` with the HTML body and
  `Authorization: Bearer $HTML_STORIES_TOKEN`; or the MCP `publish_html_story`
  tool with `app: "footshorts"`; or paste into the admin tab.
- **Env (web):** `SUPABASE_SERVICE_ROLE_KEY` (the table is RLS-locked to the
  service role) and `HTML_STORIES_TOKEN` (any long random string). Optional:
  `HTML_STORIES_MAPBOX_TOKEN` (a public `pk.` token for story maps; falls back
  to `NEXT_PUBLIC_MAPBOX_TOKEN`), injected into served stories that use Mapbox.

## Page previews (AI, on demand)

The card at the top of a league, team or competition page: a **season spread**
in the visual language of the season-book spreads (admin › Books). An
AI-written headline, one story stat, a 30-word story and up to four key
moments, over widgets drawn from our own fixtures and standings: the position
climb, the results calendar, the season record, the table around the club (team
pages); the title race, the lead strip and the full table with every result
(leagues); the clubs by country, the knockout ties and the league-phase table
(Champions League and other cups).

- **On demand.** A page asks `GET /api/previews?type=team|league&slug=…` on
  every open (web and mobile both call the web deployment). The route answers
  with the latest edition; when the subject has played since it was written, or
  there is none yet, the request writes the next one first. Nothing is written
  while a match in scope is being played, and a league waits for the day's
  later kickoffs.
- **Kept forever.** Editions live in `entity_previews` (migration
  `20261214000000_entity_previews.sql`): one row per page, season and
  games-played, inserted once and never rewritten. A page shows the latest and
  pages back through the earlier ones (the arrows in the card's footer). The
  unique key is also the claim that stops two openers writing the same edition;
  the second is answered `pending` and looks again a few seconds later.
- **Grounded.** The model supplies no number that is drawn. It picks the story
  stat from candidates worked out in code and the moments from matches listed
  in its brief; its headline, story and moment lines are then checked (length
  limits, every figure and name present in the brief) and sent back once with
  the reasons if they fail. Scorers are named only for matches whose goal events
  account for the score. A second failure stores nothing and the page keeps its
  previous edition.
- **In the feed, for followers.** A signed-in user's Discover feed carries a
  card for each league or team page they follow whose latest edition was
  written in the last 48 hours, placed among the articles by when it was
  written. The card is made of the spread's own parts (headline, crest, story
  stat, story and the hero chart, shrunk or left out to keep the card one
  screen tall) and opens the page with the full preview
  (`preview_card_opened`). The feed only reads editions; it never asks for one
  to be written. Hooks: `useFollowedPreviews` in `web/lib/usePreview.ts` and
  `mobile/src/lib/usePreview.ts`; cards: `PreviewFeedCard` beside each
  `PreviewSpread`.
- **Ahead of time.** `pnpm --filter @footshorts/worker previews` (or the
  *Footshorts - page previews* workflow) writes the five big leagues, the
  Champions League and each league's top five clubs (most followed first, then
  by the table) with the same code and rules. `--only=team:arsenal`,
  `--league=serie-a`, `--teams=8`; `--dry` builds and prints each brief without
  calling the model or writing.
- **Code.** Shape, data builders, brief, checks and the edition lifecycle:
  [`shared/src/previews`](shared/src/previews) (`server.ts` is the server half).
  Renderers: [`web/components/preview`](web/components/preview) and
  [`mobile/src/components/preview`](mobile/src/components/preview), which share
  the chart geometry in `shared/src/previews/layout.ts`; keep the two in step.
  Tests: `pnpm --filter @footshorts/worker previews:test`.
- **Env (web):** `SUPABASE_SERVICE_ROLE_KEY` (already set for HTML stories)
  and the AI gateway (`AI_GATEWAY_API_KEY` locally, the OIDC token on Vercel).
  Optional: `PREVIEW_MODEL` (default `text.sonnet`), `PREVIEW_DAILY_CAP`
  (editions the app may write in 24 hours, default 600).

## Phase status

- [x] Phase 0: Foundations
- [x] Phase 1: Ingestion pipeline (hourly cron, entity resolution, Gemini summaries)
- [x] Phase 2: Core app (auth, onboarding, feed, follow graph)
- [~] Phase 3: Live layer (fixtures, standings, scores refresh — in progress)
- [ ] Phase 4: Push notifications + retention

See `docs/plan.md` for detail.
