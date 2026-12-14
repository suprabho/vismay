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

- Which app first? Assumed the Footshorts mobile app. Vizmaya's desks have
  reels too.
- Is a story the reader's own, or shared by everyone who built the same set?
  Point 7 assumes shared.
- What is the third card?
- What does "publish" mean to a reader: a public page with their name on it, or
  a link they can share?
- "A better author system": reader bylines and profiles, or more for staff
  authors?
- What may one story cost?
- Can the app's existing preview components (`apps/footshorts/mobile/src/components/preview/`)
  draw the data slides? Not read yet.

## Log

- **2026-12-14.** Idea told in two versions; the second replaced the first.
  Repo read for what exists. Take above written. Nothing built.
