/**
 * GET /api/html-stories/brief on each hosting site: the agent brief as plain
 * markdown, so any agent with web access can be told "read
 * <site>/api/html-stories/brief and write a story about X". Public on purpose:
 * the generic brief holds no secrets (the publish token is the user's).
 *
 * Query:
 *   - `format=book|board|deck|collage|quiz|trail|duel|mystery|recap` writes the brief for that story format
 *     (./formats; default `scroll`): its hosted runtime and authoring rules
 *     replace the scroll format's motion and Mapbox sections. `recap` is
 *     vizf1 only (it frames the race replay); other sites answer 400.
 *   - `tone=humorous` adds a "Tone" section asking for a wry, sarcastic voice
 *     under the same accuracy rules (./tone; default `straight`).
 *   - `style=random` swaps the house style for a palette and font trio drawn
 *     from the app's published viz-engine stories (./styles); falls back to the
 *     house style if the stories can't be read.
 *   - `style=competition:<slug>` or `style=team:<slug>` (footshorts) uses that
 *     competition's or team's style from the Asset Studio
 *     (`entities.story_style`); 404 when it has none.
 *   - `style=story:<palette slug>[,<fonts slug>]` pins a draw: the palette of
 *     one of the app's stories and the font trio of another (one slug: both
 *     from it). This is what the admin's style die hands an agent, so the
 *     brief it reads by URL matches the one copied; 404 when either is gone.
 *   - footshorts only: `fixtures=<id>,<id>` (up to MAX_CONTEXT_MATCHES) appends
 *     the match context for those matches (./footshortsBrief), with an optional
 *     `prompt`. The context is read from the match tables with the service
 *     client, so this variant wants the same bearer token as publishing — the
 *     MCP server and admin send it; the plain brief stays public.
 *   - footshorts only: `club=<team slug>` adds that club's fixtures across
 *     every competition to the match context: its `last=<n>` results
 *     (default 5) and `next=<n>` upcoming matches (default 3), each up to
 *     MAX_CLUB_FIXTURES_SIDE, after any `fixtures`. Token-gated like them.
 *   - vizf1 only: `sessions=<key>,<key>` (telemetry session keys, up to
 *     MAX_RACE_CONTEXT_SESSIONS) appends the race context for those sessions
 *     (./vizf1Brief), following `drivers=VER,NOR` (codes or car numbers, up to
 *     MAX_RACE_CONTEXT_DRIVERS; omitted, the top scorers), with an optional
 *     `prompt`. Token-gated like the match context.
 *   - viznba only: `games=<espn event id>,<id>` (up to MAX_GAME_CONTEXT)
 *     appends the game context for those games (./viznbaBrief: box scores
 *     from ESPN's public API), with an optional `prompt`. Token-gated like
 *     the match context.
 *   - travel only: `trip=<trip slug>` (and optionally `day=<n>`) appends the
 *     trip context (./travelBrief: the itinerary and the curated photos' URLs),
 *     with an optional `prompt`. A trip is private, so this is token-gated
 *     like the match context.
 *   - `spin=<id>` renders the brief for a logged randomizer spin
 *     (@vismay/randomizer) on the site its randomizer writes for (Desk,
 *     Atlas and Epics on vizmaya, the Football Desk on footshorts, the NBA
 *     Desk on viznba): its
 *     assignment, research protocol, format and research file. Read-only on
 *     purpose: spins are created by the authenticated spin endpoint, never
 *     here, so the public URL cannot fill the log the repeat blocks read.
 *     Spin ids are random uuids. A Football Desk spin's brief carries the
 *     match context for the fixtures the spin drew without the bearer token:
 *     the spin id is the capability, as it is for the spin's research. An
 *     NBA Desk spin's brief carries the box scores of its games the same way.
 *
 * Server only.
 */

import type { HtmlStoryApp } from './apps'
import { htmlStoryBrief } from './brief'
import {
  CLUB_FIXTURES_DEFAULT,
  footshortsHtmlStoryBrief,
  isEspnEventId,
  MAX_CLUB_FIXTURES_SIDE,
  MAX_CONTEXT_MATCHES,
  type ClubFixturesPick,
} from './footshortsBrief'
import { HTML_STORY_APP_META } from './apps'
import { MAX_RACE_CONTEXT_DRIVERS, MAX_RACE_CONTEXT_SESSIONS, vizf1HtmlStoryBrief } from './vizf1Brief'
import { isGameId, MAX_GAME_CONTEXT, viznbaHtmlStoryBrief } from './viznbaBrief'
import { travelHtmlStoryBrief, type TripLoader } from './travelBrief'
import { AUTHORABLE_HTML_STORY_FORMATS, formatsForApp, isFormatForApp, isRetiredHtmlStoryFormat, parseHtmlStoryFormat } from './formats'
import { getSpin, isSpinId } from '@vismay/randomizer/spins'
import { RANDOMIZER_META, type SpinRecord } from '@vismay/randomizer/types'
import { authenticateStoryRequest } from './tokenAuth'
import { loadEntityStyle, loadStoryStylePool } from './storyStyles'
import { HTML_STORY_TONES, parseHtmlStoryTone } from './tone'
import {
  entityStoryStyle,
  parseStoryStyleToken,
  pickRandomStyle,
  storyStyleFromPool,
  type EntityStyleKind,
  type StoryStyle,
} from './styles'

/** A list param as the pickers send it: a comma list, or repeated params. Deduplicated. */
export function parseListParam(params: URLSearchParams, name: string): string[] {
  const ids = params
    .getAll(name)
    .flatMap((v) => v.split(','))
    .map((v) => v.trim())
    .filter(Boolean)
  return Array.from(new Set(ids))
}

/** Fixture ids as the picker sends them: a comma list, or repeated params. */
export function parseFixtureIds(params: URLSearchParams): string[] {
  return parseListParam(params, 'fixtures')
}

export interface BriefRequestOptions {
  /** travel: how to read a trip (the travel app falls back to its git files). Default: the database. */
  loadTrip?: TripLoader
}

export async function handleHtmlStoryBriefRequest(
  req: Request,
  app: HtmlStoryApp,
  { loadTrip }: BriefRequestOptions = {},
): Promise<Response> {
  const url = new URL(req.url)
  const styleParam = url.searchParams.get('style')?.trim() ?? ''
  const random = styleParam === 'random'
  // style=competition:<slug> | team:<slug> — a footshorts competition's or team's Asset Studio style.
  const entityMatch = /^(competition|team):(.*)$/.exec(styleParam)
  const entityStyle = entityMatch ? { kind: entityMatch[1] as EntityStyleKind, slug: entityMatch[2]!.trim() } : null
  // style=story:<palette slug>[,<fonts slug>] — a randomizer draw, pinned (the admin's style die).
  const storySlugs = styleParam.startsWith('story:') ? parseStoryStyleToken(styleParam) : null
  if (styleParam.startsWith('story:') && !storySlugs) {
    return new Response('style=story:<palette story slug>[,<fonts story slug>] needs story slugs', { status: 400 })
  }
  if (entityStyle) {
    if (app !== 'footshorts') return new Response(`${entityStyle.kind} styles are footshorts only`, { status: 400 })
    if (!/^[a-z0-9-]{1,80}$/.test(entityStyle.slug)) {
      return new Response(`style=${entityStyle.kind}:<slug> needs a ${entityStyle.kind} slug`, { status: 400 })
    }
  }
  const fixtureIds = app === 'footshorts' ? parseFixtureIds(url.searchParams) : []
  const clubParam = url.searchParams.get('club')?.trim() || null
  if (clubParam && app !== 'footshorts') return new Response('club is footshorts only', { status: 400 })
  if (clubParam && !/^[a-z0-9-]{1,80}$/.test(clubParam)) return new Response('club must be a team slug', { status: 400 })
  let club: ClubFixturesPick | null = null
  if (clubParam) {
    const count = (name: 'last' | 'next'): number | null => {
      const raw = url.searchParams.get(name)?.trim()
      if (!raw) return CLUB_FIXTURES_DEFAULT[name]
      const n = Number(raw)
      return Number.isInteger(n) && n >= 0 && n <= MAX_CLUB_FIXTURES_SIDE ? n : null
    }
    const last = count('last')
    const next = count('next')
    if (last == null || next == null) {
      return new Response(`last and next must be whole numbers from 0 to ${MAX_CLUB_FIXTURES_SIDE}`, { status: 400 })
    }
    if (!last && !next) return new Response('club needs last or next above 0', { status: 400 })
    club = { team: clubParam, last, next }
  }
  const sessionKeys = app === 'vizf1' ? parseListParam(url.searchParams, 'sessions') : []
  const drivers = app === 'vizf1' ? parseListParam(url.searchParams, 'drivers').map((d) => d.toUpperCase()) : []
  const gameIds = app === 'viznba' ? parseListParam(url.searchParams, 'games') : []
  const tripSlug = app === 'travel' ? url.searchParams.get('trip')?.trim() || null : null
  const dayRaw = app === 'travel' ? url.searchParams.get('day')?.trim() || null : null
  const day = dayRaw != null ? Number(dayRaw) : null
  const spinId = url.searchParams.get('spin')?.trim() || null
  const format = parseHtmlStoryFormat(url.searchParams.get('format'))
  if (!format) return new Response(`format must be one of ${AUTHORABLE_HTML_STORY_FORMATS.join(', ')}`, { status: 400 })
  if (isRetiredHtmlStoryFormat(format)) {
    return new Response(`the ${format} format is retired; use one of ${formatsForApp(app).join(', ')}`, { status: 400 })
  }
  if (!isFormatForApp(app, format)) {
    return new Response(`the ${format} format isn't available on this site; use one of ${formatsForApp(app).join(', ')}`, { status: 400 })
  }
  const tone = parseHtmlStoryTone(url.searchParams.get('tone'))
  if (!tone) return new Response(`tone must be one of ${HTML_STORY_TONES.join(', ')}`, { status: 400 })

  let spin: SpinRecord | null = null
  if (spinId) {
    if (app === 'vizf1' || app === 'travel') return new Response(`${app} has no randomizer`, { status: 400 })
    if (!isSpinId(spinId)) return new Response('spin must be a spin id', { status: 400 })
    try {
      spin = await getSpin(spinId)
    } catch (e) {
      return new Response(`spin lookup failed: ${e instanceof Error ? e.message : String(e)}`, { status: 502 })
    }
    if (!spin) return new Response(`no spin ${spinId}`, { status: 404 })
    const home = RANDOMIZER_META[spin.randomizer].app
    if (home !== app) {
      return new Response(`spin ${spin.id} is a ${RANDOMIZER_META[spin.randomizer].name} spin: read its brief on ${HTML_STORY_APP_META[home].siteUrl}`, {
        status: 400,
      })
    }
  }

  if (fixtureIds.length > MAX_CONTEXT_MATCHES) {
    return new Response(`at most ${MAX_CONTEXT_MATCHES} matches per brief`, { status: 400 })
  }
  if (fixtureIds.some(isEspnEventId)) {
    return new Response('cup fixtures (ESPN event ids) are admin-only: build that brief in the admin', { status: 400 })
  }
  if (sessionKeys.length > MAX_RACE_CONTEXT_SESSIONS) {
    return new Response(`at most ${MAX_RACE_CONTEXT_SESSIONS} sessions per brief`, { status: 400 })
  }
  if (drivers.length > MAX_RACE_CONTEXT_DRIVERS) {
    return new Response(`at most ${MAX_RACE_CONTEXT_DRIVERS} drivers per brief`, { status: 400 })
  }
  if (drivers.length && !sessionKeys.length) {
    return new Response('drivers need sessions: pass sessions=<key>,<key> too', { status: 400 })
  }
  if (gameIds.length > MAX_GAME_CONTEXT) {
    return new Response(`at most ${MAX_GAME_CONTEXT} games per brief`, { status: 400 })
  }
  if (gameIds.some((id) => !isGameId(id))) {
    return new Response('games must be ESPN event ids (digits)', { status: 400 })
  }
  if (day != null && (!Number.isInteger(day) || day < 0)) return new Response('day must be a day number', { status: 400 })
  if (day != null && !tripSlug) return new Response('day needs a trip: pass trip=<slug> too', { status: 400 })
  const contextKind = fixtureIds.length || club
    ? 'match context'
    : sessionKeys.length
      ? 'race context'
      : gameIds.length
        ? 'game context'
        : tripSlug
          ? 'trip context'
          : null
  if (contextKind) {
    // The site's shared token or anyone's personal token with a role here.
    const auth = await authenticateStoryRequest(req, app, `the ${contextKind}`)
    if ('error' in auth) {
      const why =
        auth.status === 401
          ? `the ${contextKind} needs Authorization: Bearer $HTML_STORIES_TOKEN (or a personal token)`
          : auth.error
      return new Response(why, { status: auth.status === 503 ? 401 : auth.status })
    }
  }

  let style: StoryStyle | null = null
  if (entityStyle) {
    try {
      const option = await loadEntityStyle(app, entityStyle.kind, entityStyle.slug)
      if (!option) {
        return new Response(`no style set for ${entityStyle.kind} ${entityStyle.slug} (set one in the Asset Studio)`, { status: 404 })
      }
      style = entityStoryStyle(option)
    } catch (e) {
      return new Response(`${entityStyle.kind} style lookup failed: ${e instanceof Error ? e.message : String(e)}`, { status: 502 })
    }
  } else if (storySlugs) {
    try {
      style = storyStyleFromPool(await loadStoryStylePool(app), storySlugs)
    } catch (e) {
      return new Response(`style lookup failed: ${e instanceof Error ? e.message : String(e)}`, { status: 502 })
    }
    if (!style) return new Response(`no story palette ${storySlugs.palette} or fonts ${storySlugs.fonts} on this site`, { status: 404 })
  } else if (random) {
    try {
      style = pickRandomStyle(await loadStoryStylePool(app))
    } catch (e) {
      console.error('[html-stories/brief] style pool failed', e)
    }
  }

  const prompt = url.searchParams.get('prompt')?.trim() || undefined
  let brief: string
  try {
    brief =
      app === 'footshorts'
        ? await footshortsHtmlStoryBrief({ siteUrl: url.origin, style, fixtureIds, club, prompt, format, spin, tone })
        : app === 'vizf1'
          ? await vizf1HtmlStoryBrief({ siteUrl: url.origin, style, sessionKeys, drivers, prompt, format, tone })
          : app === 'viznba'
            ? await viznbaHtmlStoryBrief({ siteUrl: url.origin, style, gameIds, prompt, format, spin, tone })
            : app === 'travel'
              ? await travelHtmlStoryBrief({ siteUrl: url.origin, style, tripSlug, day, prompt, format, loadTrip, tone })
              : htmlStoryBrief({ app, siteUrl: url.origin, style, spin, format, tone })
  } catch (e) {
    const what =
      app === 'vizf1' ? 'race context' : app === 'viznba' ? 'game context' : app === 'travel' ? 'trip context' : 'match context'
    return new Response(`${what} failed: ${e instanceof Error ? e.message : String(e)}`, { status: 502 })
  }

  return new Response(brief, {
    headers: {
      'content-type': 'text/markdown; charset=utf-8',
      // A random, match-, club-, race-, trip- or spin-specific brief must differ per request; the house brief is cacheable.
      'cache-control': random || contextKind || spin ? 'no-store' : 'public, s-maxage=3600',
    },
  })
}
