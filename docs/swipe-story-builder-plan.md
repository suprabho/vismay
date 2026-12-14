# Swipe story builder (working title)

**Status: thinking out loud. Nothing built, nothing decided.** A running
notebook for an idea that is still moving. Add to the log at the bottom
rather than rewriting earlier entries, so the changes of mind stay visible.

Started 2026-12-14.

## The idea, as told

A reader-facing version of the randomizer inside the final app.

**First version.** Show the reader a randomizer result chosen for their
tastes. Swipe left = don't like it, spin again, and ask why (or let them lock
the parts they did like) so the next spin is better. Swipe right = write a
part of the story.

**Second version (replaced the first mid-thought).** Don't swipe a whole
prompt. Swipe one card at a time and build the prompt from the swipes:
league or competition first, then team, then the next aspect. One right swipe
= one slide, two = two, three = three. After three, the reader has a preview
or draft story and can ask for it to be published.

**Loose ends named at the time.**
- Where the writing happens. A cloud environment per reader feels wrong. Maybe
  the Vizmaya or Footshorts MCP with Claude Managed Agents.
- Publishing needs a better author system. The access dashboard in admin is a
  start.

## Decided

| Date | Decision |
|---|---|
| 2026-12-14 | Swipe card by card, not a whole prompt. |
| 2026-12-14 | The Footshorts mobile app first. |
| 2026-12-14 | Stories are shared: one story per set of picks, for everyone who builds that set. |
| 2026-12-14 | The third card is the hook. |
| 2026-12-14 | The author system means reader bylines and profiles. |

## What the decisions bring with them

**Mobile first.** The app has `react-native-gesture-handler` and
`react-native-reanimated`, so a swipe deck needs no new library. The existing
`CardSwiper` is a vertical pager for the feed, not a deck. No push library is
installed (`expo-notifications` is absent), so "your story is ready" is a new
dependency or an in-app state at first.

**Shared stories.** `entity_previews` (migration
`supabase/footshorts/migrations/20261214000000_entity_previews.sql`) already
does the hard part for season previews and is the pattern to copy:
- One row per key; the key is also the claim that stops two readers starting
  the same write at once.
- `generating` then `ready`; a failed writer deletes its claim; a claim left by
  a crashed writer is taken over after a few minutes.
- The app polls while another reader's edition is being written
  (`apps/footshorts/mobile/src/lib/usePreview.ts`).
- An AI-written block (headline, one stat, a 30-word story) sits over a frozen
  copy of the data that native widgets draw
  (`apps/footshorts/shared/src/previews/types.ts`,
  `apps/footshorts/mobile/src/components/preview/`). That is close to the
  cheap three-slide preview.

**Hook as the third card.** A hook can come from what the news snapshot
already holds per team: a coming fixture, a recent result, a running headline.
Players are entities too (`entities.type`, `team_slug`), so a player in the
news can be a hook later. The hook settles two existing reels at once:
- a coming fixture means Freshness is Matchday and the Opponent is that
  fixture's other team (the draw already takes an opponent from the team's
  fixtures in the window, `drawFootshorts` in `draw.ts`);
- a running headline means Running story;
- no hook worth a card means Evergreen.
So the reader's three cards (Team, Angle, Hook) still come out as the same
`FootshortsPicks` the brief already reads, and the brief needs no change.
The story key is team, angle, hook and matchweek.

**Reader bylines and profiles.** What is there today:
- `profiles` (footshorts init migration): `id`, `display_name`,
  `onboarded_at`. Row security lets a reader read and change only their own
  row, so no profile is public.
- The profile screen shows the email, the follow count, the theme, sign out and
  delete account. No name, no picture.
- `randomizer_spins.created_by` is text, default `'admin'`, not a reader.
  `html_stories.created_by` is the staff member or agent who saved it.

What it needs:
- A public handle and a public view of a few profile columns.
- A picture without uploads to moderate: the crest of the team they follow, or
  initials.
- A table of who built which story and in what order, separate from
  `created_by`. Deleting an account must leave the story and drop the name.
- A profile page: the stories this reader built.
- Rules for names shown in public: unique, no club or player impersonation, a
  report path. App stores expect report and block tools once readers' names
  appear in public (to confirm against the current store rules).
- Honest wording. The reader chose the picks; a model wrote the story; an
  editor checked it. "Built by", not "By".

**One database?** The football draw reads `fixtures` and `articles` and writes
`randomizer_spins` through one client, and `docs/auth.md` says auth is shared
with the consumer apps, so reader ids look usable next to spins and stories.
`supabase/README.md` says the projects are separate. Confirm before designing
tables.

## What already exists

The second version is close to the Football Desk randomizer with the reels
dealt one at a time.

| Idea | Already in the repo |
|---|---|
| Cards: league, team, aspect | Football Desk reels: Tournament, Team, Angle, Freshness, plus Opponent for head-to-head (`packages/randomizer/src/types.ts`, `data/footshorts.json`: 13 competitions, 10 angles, 3 freshness values) |
| Right swipe keeps a card | Reel locks; a child lock takes its parents (`normalizeLocks` in `packages/randomizer/src/draw.ts`) |
| Left swipe redraws | Re-spin with a one-tap reason (`RESPIN_REASONS`: boring, too recent, no data, too sensitive, other), kept "so the weights can be tuned later" |
| What is worth a card today | `loadFootshortsNews()` in `spins.ts`: per team, heat, story count, headlines, recent and upcoming fixtures |
| Reader's tastes | `follows` table and the leagues and teams onboarding in the mobile app (`apps/footshorts/mobile/app/onboarding/`, `src/lib/useFollows.ts`) |
| Swipes become a prompt | A spin record; `POST /api/html-stories/brief` with a `spinId` returns the brief with the match context of the spin's fixtures |
| Slides | The `deck` HTML story format, already the format a football spin suggests (`packages/html-stories/src/formats.ts`) |
| Preview before publishing | Signed draft links, 7 days by default (`packages/html-stories/src/previewLink.ts`); the mobile app already opens HTML stories (`app/editorial/html/[slug].tsx`) |
| A human check before it goes out | The spin's approve or send-back gate; `html_stories.status` draft or published |
| Who may publish | `admin_memberships` roles admin, publisher, editor per app (migration 109, `docs/auth.md`) |

**Missing.**
- Spins belong to nobody. The spin routes are for admins and for agents with a
  token. There is no reader-facing route and (not checked yet) probably no
  reader id on a spin.
- The writer is a person running Claude with the MCP. No server job writes a
  story on its own.
- The hosted MCP's sign-in acts with the shared tokens, so it is super admins
  only (`apps/admin/CLAUDE.md`, "Not role-aware yet"). A writing agent needs
  its own identity that can save drafts and nothing else.
- Readers have no role at all. The three roles are for staff.

## Proposed shape (Claude's take, 2026-12-14, open to change)

1. **Card by card, not whole prompt.** A left swipe on one card already says
   which part was wrong, so the "why" question mostly goes away. Keep one
   optional tap for it, never a required step.
2. **Start where the follows stop.** A reader who follows Arsenal has answered
   league and team. Deal the league card only to readers with no follows or
   who ask to look further. Rank cards by follows, news heat and what they
   have not seen.
3. **A card carries its reason.** "Arsenal" is not a choice. "Arsenal: three
   injuries before Sunday's derby" is. The news snapshot has the headline, the
   fixture and the heat. Offer only angles today's data can support, so a
   reader never builds toward a dead end.
4. **Freshness is not a card.** The system picks it (a fixture in the window
   means Matchday). The third card should be the hook: a fixture, an opponent
   or a player. Open.
5. **One swipe = one slide, but the first slides are cheap.** Slides one and
   two are filled from data with no model. Slide three is one short model call
   that writes the hook. The reader has a three-slide preview in seconds. The
   full deck is the expensive job and runs only when they ask for the story.
6. **No environment per reader.** Swipes are database rows and the existing
   pure draw function. One writing job per finished build, from a queue. Each
   job is one agent session: Managed Agents suits this (agent defined once, a
   session per story, a hard dollar cap per session, a webhook when it ends,
   an optional rubric so it fixes lint and overflow before handing back). The
   container time is cents; tokens are the cost. The plainer route is a tool
   loop inside the existing worker. Constraint: admin routes generation
   through `@vismay/ai-gateway`; `docs/compose-claude-apis-workflows-plan.md`
   already argues a carve-out for direct Claude use.
7. **Write each story once.** Key it by team, angle, hook and matchweek. The
   second reader to build the same set gets the story at once. Swipe counts
   per combination become a reader-demand signal for the editors' own desk.
8. **Publishing is a request.** The reader asks, an editor approves in admin,
   the story goes out with a "requested by" credit. Human gate on everything
   at first: these are claims about real players and clubs. Later, numbers-only
   angles could go out unreviewed while Manager, Money and transfers, and
   Discipline stay gated.
9. **Limits.** Sign-in to generate, a daily cap per reader, a dollar cap per
   job.

## Open questions

- On a shared story, whose name is on it: the first reader to build the set,
  or everyone who built it ("Built by Asha and 41 others")?
- When is the full story written: on the first build, or once enough readers
  have built the same set? And does one request send it to an editor, or does
  the count order the editor's queue?
- Which hooks in the first version: fixture and headline only, or players too?
- Handles or real names? Who may change a name after it has been on a story?
- What does "publish" mean to a reader: a public page with their name on it, or
  a link they can share?
- What may one story cost?
- Can the preview widgets draw slides one and two as they are, or do they need
  new ones?
- Is it one database (see above)?

## Log

- **2026-12-14.** Idea told in two versions; the second replaced the first.
  Repo read for what exists. Take above written. Nothing built.
- **2026-12-14, later.** Four answers: Footshorts mobile first, shared
  stories, hook as the third card, reader bylines and profiles. Read the
  preview system, the profile table and screen, and the draw's opponent and
  freshness rules. Point 4 of the take is now settled; the first two open
  questions and the author-system one are answered and replaced by narrower
  ones.
- **2026-12-14, prototype.** A clickable phone prototype of the loop (team,
  angle, hook, three-slide preview, shared-story status, profile):
  https://claude.ai/artifact/6zWYhU5UvBEg2vumxuK2D1 (private to its owner).
  Real: five teams with their heat, story counts and headlines from the
  football news snapshot of that day. Picked by hand: which angle each
  headline supports. Simulated: the written hook, the writing wait, other
  readers and their counts. What building it showed:
  - The snapshot gave no fixtures for any of its 187 teams, so there are no
    fixture hooks. Cause: `loadFootshortsNews()` compares fixture status in
    capitals (`FINISHED`, `SCHEDULED`) and the table stores lower case. A fix
    is suggested as a separate task; fixture hooks depend on it.
  - The snapshot keeps three headlines per team. That is thin for hooks, and
    some are poor ones (a newspaper's front-page roundup, a women's-team
    result or a gossip column tagged to the club). Hooks need more headlines
    per team and a filter for what counts as one.
  - Nothing in the data says which angle a headline supports. That matching
    is a new step (a model call or rules), not something the snapshot gives.
