/**
 * Tools: `get_html_story_brief`, `publish_html_story`,
 * `get_html_story_preview_link`, and the story's media: `save_story_image` and
 * `generate_story_image`.
 *
 * A draft's public URL (<site>/s/<slug>) is a 404 until the story is
 * published. A draft save also returns `previewUrl`, the same page behind an
 * expiring token (packages/html-stories/src/previewLink.ts); that is the link
 * an agent hands a person. `get_html_story_preview_link` mints a fresh one.
 *
 * The agent-authored HTML story pipeline (packages/html-stories): the agent
 * reads the brief, writes one self-contained HTML page, and publishes it to
 * <site>/s/<slug> through the token-gated publish API. Five sites host them —
 * vizmaya.fyi (the default), footshorts.com, vizf1.com, viznba and travel —
 * chosen with `app`.
 * Pure HTTP to the deployed site, so no dev server is needed.
 *
 * A footshorts brief can carry a MATCH CONTEXT: pass `fixtureIds` (up to 40 footshorts
 * fixture uuids, from the admin HTML stories tab's match picker or a
 * footshorts.com/match/<id> URL) and the site appends everything its match
 * tables know — Opta facts and the full stat set, the timeline, insights,
 * commentary, the build-up, both sides' form and schedule, the table and the
 * competition's next fixtures. Or pass `club` (a team slug) and the context
 * covers that club's fixtures across every competition: its last `clubLast`
 * results (default 5) and next `clubNext` matches (default 3). That variant
 * needs the publish token.
 *
 * A vizf1 brief can carry a RACE CONTEXT the same way: pass `sessionKeys` (up to
 * 24 telemetry session keys — races, sprints, qualifying, practice, across
 * weekends and seasons, e.g. `2026_australian_grand_prix_R`) and optionally
 * `drivers` (up to 8 codes like VER, or car numbers) and the site appends the
 * classifications, lap-by-lap timing, sectors and speed traps, strategy, key
 * moments, the drivers' head-to-head across every session, and the
 * championship standings round by round. Also token-gated.
 *
 * A viznba brief can carry a GAME CONTEXT: pass `gameIds` (up to 12 ESPN event
 * ids) and the site appends each game's box score from ESPN. Also token-gated.
 *
 * A travel brief can carry a TRIP CONTEXT: pass `tripSlug` (and optionally
 * `day`) and the site appends the itinerary stop by stop and the trip's
 * curated photos and clips with their URLs. Also token-gated: a trip is
 * private, and so is every travel story (served only to people with the
 * trip's password; the page must carry <meta name="travel:trip">).
 *
 * A vizmaya, footshorts or viznba brief can carry a randomizer spin instead
 * (`spinId`, from `spin_randomizer` in ./randomizer): the assignment,
 * research protocol, output format and research file for that spin (a
 * Football Desk spin's also carries its fixtures' match context, an NBA Desk
 * spin's its games' box scores). Publishing
 * with the same `spinId` ties the page to the spin.
 *
 * Any brief can be for a STORY FORMAT (`format`): a scrolling page (the
 * default), a book, a pinned board, a deck, a cut-out collage, a quiz, a
 * trail game (a dice race on a board), a card duel (a stat-card game), a mystery card game (a
 * guessing game dealt from the same kind of deck), or (vizf1) a race recap. These run on a runtime the site hosts
 * (packages/html-stories/formats), so the brief says how to load it and write
 * pages, board items, slides, scenes, questions, squares, cards or chapters for it.
 *
 * Photos, video and AI illustrations go to the site's assets endpoint
 * (packages/html-stories/src/assetsApi.ts) under the story's slug, with the
 * same publish token, so the page links to files on our own storage.
 */

import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { htmlStoryBrief } from '@vismay/html-stories/brief'
import { AUTHORABLE_HTML_STORY_FORMATS } from '@vismay/html-stories/formats'
import { HTML_STORY_TONES } from '@vismay/html-stories/tone'
import {
  htmlStoriesUrlFor,
  requireHtmlStoriesToken,
  SITE_URL_ENV,
  tokenSource,
  type HtmlStoryApp,
  type VismayMcpConfig,
} from '../config'
import { localFileShape, readLocalBytes, readLocalText } from '../localFiles'
import { siteFetch } from '../siteFetch'

const appSchema = z
  .enum(['vizmaya-fyi', 'footshorts', 'vizf1', 'viznba', 'travel'])
  .default('vizmaya-fyi')
  .describe(
    'Which site hosts the story: vizmaya.fyi (default), footshorts.com, vizf1.com, viznba, or travel (the trips site; ' +
      'each story private to one trip).',
  )

const previewDaysSchema = z
  .number()
  .int()
  .min(1)
  .max(30)
  .default(7)
  .describe('How many days the draft preview link (previewUrl) stays valid. Default 7, at most 30.')

export function registerHtmlStoryTools(server: McpServer, config: VismayMcpConfig): void {
  registerHtmlStoryBriefTool(server, config)
  registerHtmlStoryPublishTools(server, config)
}

/** `get_html_story_brief`: public, except the context briefs (match, race, game, trip), which need the token. */
export function registerHtmlStoryBriefTool(server: McpServer, config: VismayMcpConfig): void {
  server.registerTool(
    'get_html_story_brief',
    {
      title: 'Get the HTML story brief',
      description:
        'Read this before writing a vizmaya, footshorts, vizf1, viznba or travel HTML story. It covers the hosting ' +
        'contract (one self-contained HTML file), the site\'s house design direction, chart ' +
        'rules, a self-check list, and how to publish. Pass randomStyle=true to swap the house ' +
        'style for a palette and fonts drawn at random from the site\'s existing stories (footshorts: or pass ' +
        'competitionStyle=<competition slug> or teamStyle=<team slug> for its own palette and fonts). When the admin ' +
        'handed you a style (the randomizer\'s style die), pass it as storyStyle exactly as given. For ' +
        'footshorts, pass fixtureIds (up to 40 fixture ids) to append the match context — Opta ' +
        'facts, timeline, insights, commentary, schedules and the table — the story must be ' +
        'written from, plus an optional editorial prompt; or pass club=<team slug> (with clubLast / clubNext) ' +
        "to cover that club's latest results and upcoming matches across every competition. " +
        'For vizf1, pass sessionKeys (up to 24 telemetry ' +
        'session keys, e.g. 2026_australian_grand_prix_R, across races and seasons) and optionally drivers ' +
        '(up to 8 codes such as VER) to append the race context: classifications, lap-by-lap timing, sectors, ' +
        'speed traps, strategy, the head-to-head across sessions and the standings round by round. ' +
        'For viznba, pass gameIds (up to 12 ESPN event ids, as in viznba\'s /game/<id> URLs) to append the game ' +
        'context: each game\'s box score from ESPN (quarters, team stats, every player\'s line, runs, leaders, recap; ' +
        'for a game ahead the records, form, injury report and win probability). ' +
        'For travel, pass tripSlug (e.g. new-york-2026) and optionally day to append the trip context: the ' +
        'itinerary stop by stop and the curated photos and clips with their URLs. ' +
        'For a randomizer spin, pass spinId (from spin_randomizer) with the spin\'s app (vizmaya-fyi for desk, ' +
        'atlas and epics; footshorts for the Football Desk; viznba for the NBA Desk) to get its assignment, research ' +
        'protocol, output format and research file; a Football Desk spin\'s brief also carries the match context of ' +
        'its fixtures, an NBA Desk spin\'s the box scores of its games. ' +
        'Pass format to write something other than a scrolling page: "book" (pages the reader turns; ' +
        'suits a chronology or a journey), "board" (a pinned board with a guided camera tour; suits a ' +
        'case built from many connected pieces), "deck" (slides or a stack of cards; suits an argument ' +
        'made one point at a time), ' +
        '"collage" (a cut-out collage: torn-paper pieces on a kraft board, cut-paper ' +
        'charts and a stamp on each claim, choreographed in stop-motion as the page scrolls; suits places, objects ' +
        'or claims laid side by side), "quiz" (a quiz the reader plays one question at a time: each answer is ' +
        'marked and explained, and a score at the end says how well they know the topic; suits a subject readers ' +
        'think they know), "trail" (a board game: a dice race along numbered squares for two to four players on one ' +
        'device or against the computer, where each square is a moment of the story that moves a player forward or ' +
        'back or asks a question; suits a journey, career or campaign with a start, an end and setbacks between), ' +
        '"duel" (a stat-card game for two to four players on one device or against the computer: each card is one ' +
        'row of data, the caller picks the stat they think their card wins on and the best number takes every card ' +
        'played; suits a set of comparable things with real numbers, such as the players of a match, the drivers of ' +
        'a season or the teams of a league, and on footshorts, vizf1 and viznba it deals from the match, race or ' +
        'game context), ' +
        '"mystery" (a guessing game for one to four players: a card of real data is drawn in secret, its numbers ' +
        'and where they rank come out one clue at a time, then written clues, and naming it from the line-up on ' +
        'fewer clues scores more; suits a set of things readers think they know, such as the planets, countries or ' +
        'the clubs of a league) ' +
        'or, for vizf1 with a race in sessionKeys, "recap" (chapters the reader ' +
        'scrolls while the 3D race replay beside them jumps to each moment; suits a race told through its moments). ' +
        'Pass tone="humorous" for a wry, a little sarcastic voice (the facts stay exact).',
      inputSchema: {
        app: appSchema,
        randomStyle: z
          .boolean()
          .default(false)
          .describe('Use a random palette + font trio from an existing story instead of the house style.'),
        competitionStyle: z
          .string()
          .regex(/^[a-z0-9-]{1,80}$/)
          .optional()
          .describe(
            'footshorts only: a competition slug (e.g. premier-league, champions-league) whose palette and fonts, ' +
              'set in the Asset Studio, replace the house style. Wins over randomStyle.',
          ),
        teamStyle: z
          .string()
          .regex(/^[a-z0-9-]{1,80}$/)
          .optional()
          .describe(
            'footshorts only: a team slug (e.g. arsenal) whose palette and fonts, set in the Asset Studio, ' +
              'replace the house style. Wins over competitionStyle and randomStyle.',
          ),
        storyStyle: z
          .string()
          .regex(/^(story:[a-z0-9][a-z0-9_-]{0,119}(,[a-z0-9][a-z0-9_-]{0,119})?|(competition|team):[a-z0-9-]{1,80})$/)
          .optional()
          .describe(
            'A style the admin picked, as given: story:<palette story slug>[,<fonts story slug>] (a randomizer draw), ' +
              'or competition:<slug> / team:<slug> (footshorts). Wins over the other style options.',
          ),
        fixtureIds: z
          .array(z.string().min(1))
          .max(40)
          .optional()
          .describe('footshorts only: fixture ids the story is about; their match context is appended to the brief.'),
        club: z
          .string()
          .regex(/^[a-z0-9-]{1,80}$/)
          .optional()
          .describe(
            "footshorts only: a team slug (e.g. arsenal); the club's fixtures across every competition (its last " +
              'clubLast results and next clubNext matches) join the match context, after any fixtureIds.',
          ),
        clubLast: z
          .number()
          .int()
          .min(0)
          .max(20)
          .optional()
          .describe("footshorts only, with club: how many of the club's latest results to cover. Default 5."),
        clubNext: z
          .number()
          .int()
          .min(0)
          .max(20)
          .optional()
          .describe("footshorts only, with club: how many of the club's upcoming matches to cover. Default 3."),
        sessionKeys: z
          .array(z.string().min(1))
          .max(24)
          .optional()
          .describe(
            'vizf1 only: telemetry session keys (<year>_<grand_prix_slug>_<R|S|Q|SQ|SS|FP1-3>) the story covers; their race context is appended.',
          ),
        drivers: z
          .array(z.string().min(1))
          .max(8)
          .optional()
          .describe('vizf1 only, with sessionKeys: the drivers to follow, by code (VER) or car number. Omitted: the top scorers.'),
        gameIds: z
          .array(z.string().regex(/^\d{6,12}$/, 'an ESPN event id'))
          .max(12)
          .optional()
          .describe('viznba only: ESPN event ids of the games the story covers; their box scores are appended.'),
        tripSlug: z
          .string()
          .regex(/^[a-z0-9][a-z0-9_-]{1,63}$/, 'a trip slug')
          .optional()
          .describe('travel only: the trip the story is about; its itinerary and curated photos are appended.'),
        day: z
          .number()
          .int()
          .min(0)
          .optional()
          .describe('travel only, with tripSlug: one day of the trip (its number). Omitted: the whole trip.'),
        prompt: z
          .string()
          .optional()
          .describe(
            'footshorts (with fixtureIds or club), vizf1 (with sessionKeys), viznba (with gameIds) or travel (with tripSlug: how the day ' +
              'really went): the editorial angle, surfaced at the top of the context.',
          ),
        spinId: z
          .string()
          .uuid()
          .optional()
          .describe('A randomizer spin id (vizmaya-fyi, footshorts or viznba, matching the spin); the brief carries its assignment and research.'),
        format: z
          .enum(AUTHORABLE_HTML_STORY_FORMATS as unknown as ['scroll', 'book', 'board', 'deck', 'collage', 'quiz', 'trail', 'duel', 'mystery', 'recap'])
          .default('scroll')
          .describe('The story format: scroll (one long page, the default), book, board, deck, collage (a cut-out collage on a kraft board), quiz (a playable quiz with a score at the end), trail (a playable dice-race board game), duel (a playable stat-card game), mystery (a playable guessing game: clues from a card\'s numbers), or recap (vizf1 only).'),
        tone: z
          .enum(HTML_STORY_TONES as unknown as ['straight', 'humorous'])
          .default('straight')
          .describe('The voice: straight (plain, the default) or humorous (wry, a little sarcastic; accuracy rules unchanged).'),
      },
    },
    async ({ app, randomStyle, competitionStyle, teamStyle, storyStyle, fixtureIds, club, clubLast, clubNext, sessionKeys, drivers, gameIds, tripSlug, day, prompt, spinId, format, tone }) => {
      const site = htmlStoriesUrlFor(config, app)
      const houseBrief = () => htmlStoryBrief({ app, siteUrl: site, format, tone })
      const ids = app === 'footshorts' ? (fixtureIds ?? []).filter(Boolean) : []
      if ((club || clubLast != null || clubNext != null) && app !== 'footshorts') throw new Error('club is footshorts only.')
      if ((clubLast != null || clubNext != null) && !club) throw new Error('clubLast and clubNext need club.')
      const matchContext = ids.length > 0 || !!club
      const keys = app === 'vizf1' ? (sessionKeys ?? []).filter(Boolean) : []
      const games = app === 'viznba' ? (gameIds ?? []).filter(Boolean) : []
      const trip = app === 'travel' ? tripSlug ?? null : null
      if (drivers?.length && !keys.length) throw new Error('drivers need sessionKeys (vizf1 only).')
      if (day != null && !trip) throw new Error('day needs tripSlug (travel only).')
      if (spinId && (app === 'vizf1' || app === 'travel')) {
        throw new Error(`${app} has no randomizer: use app "vizmaya-fyi", "footshorts" or "viznba", whichever the spin is for.`)
      }

      // Styles come from the site's stories, the match context from its tables
      // and the Mapbox token from its env, so ask the deployed site for the
      // brief rather than building it here. The local build is the fallback.
      const url = new URL(`${site}/api/html-stories/brief`)
      if ((competitionStyle || teamStyle) && app !== 'footshorts') {
        throw new Error('competitionStyle and teamStyle are footshorts only.')
      }
      if (storyStyle && !storyStyle.startsWith('story:') && app !== 'footshorts') {
        throw new Error('competition and team styles are footshorts only.')
      }
      if (storyStyle) url.searchParams.set('style', storyStyle)
      else if (teamStyle) url.searchParams.set('style', `team:${teamStyle}`)
      else if (competitionStyle) url.searchParams.set('style', `competition:${competitionStyle}`)
      else if (randomStyle) url.searchParams.set('style', 'random')
      if (format !== 'scroll') url.searchParams.set('format', format)
      if (tone !== 'straight') url.searchParams.set('tone', tone)
      if (spinId) url.searchParams.set('spin', spinId)
      if (ids.length) url.searchParams.set('fixtures', ids.join(','))
      if (club) {
        url.searchParams.set('club', club)
        if (clubLast != null) url.searchParams.set('last', String(clubLast))
        if (clubNext != null) url.searchParams.set('next', String(clubNext))
      }
      if (matchContext && prompt?.trim()) url.searchParams.set('prompt', prompt.trim())
      if (keys.length) {
        url.searchParams.set('sessions', keys.join(','))
        if (drivers?.length) url.searchParams.set('drivers', drivers.join(','))
        if (prompt?.trim()) url.searchParams.set('prompt', prompt.trim())
      }
      if (games.length) {
        url.searchParams.set('games', games.join(','))
        if (prompt?.trim()) url.searchParams.set('prompt', prompt.trim())
      }
      if (trip) {
        url.searchParams.set('trip', trip)
        if (day != null) url.searchParams.set('day', String(day))
        if (prompt?.trim()) url.searchParams.set('prompt', prompt.trim())
      }
      const token = config.tokenFor(app)
      if (!token) {
        const context = matchContext ? 'match' : keys.length ? 'race' : games.length ? 'game' : trip ? 'trip' : null
        if (context) throw new Error(`The ${context} context needs ${tokenSource(config, app)}.`)
      }
      try {
        const res = await siteFetch(url, token ? { headers: { authorization: `Bearer ${token}` } } : {}, SITE_URL_ENV[app])
        if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`)
        return { content: [{ type: 'text', text: await res.text() }] }
      } catch (e) {
        const reason = e instanceof Error ? e.message : String(e)
        if (matchContext) throw new Error(`Could not build the match context: ${reason}`)
        if (keys.length) throw new Error(`Could not build the race context: ${reason}`)
        if (games.length) throw new Error(`Could not build the game context: ${reason}`)
        if (trip) throw new Error(`Could not build the trip context: ${reason}`)
        if (spinId) throw new Error(`Could not build the brief for spin ${spinId}: ${reason}`)
        if (storyStyle) throw new Error(`Could not read the style ${storyStyle}: ${reason}`)
        if (teamStyle) throw new Error(`Could not read the ${teamStyle} team style: ${reason}`)
        if (competitionStyle) throw new Error(`Could not read the ${competitionStyle} competition style: ${reason}`)
        if (!randomStyle) return { content: [{ type: 'text', text: houseBrief() }] }
        return {
          content: [
            { type: 'text', text: `(Random style unavailable: ${reason}. Using the house style.)\n\n${houseBrief()}` },
          ],
        }
      }
    },
  )
}

/** `publish_html_story`, `save_story_image` and `generate_story_image`: all need the site's publish token. */
export function registerHtmlStoryPublishTools(server: McpServer, config: VismayMcpConfig): void {
  server.registerTool(
    'publish_html_story',
    {
      title: 'Publish an HTML story',
      description:
        'Publish one complete, self-contained HTML document to vizmaya.fyi/s/<slug>, (app: ' +
        '"footshorts") footshorts.com/s/<slug>, (app: "vizf1") vizf1.com/s/<slug>, (app: "viznba") the VizNBA ' +
        'site\'s /s/<slug> or (app: "travel") the trips site\'s /s/<slug>, private to the trip the page names in ' +
        '<meta name="travel:trip"> (its slug must start with the trip\'s). Pass the document as `html`' +
        (config.hosted ? '' : ' or as a local `filePath`') +
        '. Without publish=true it saves as a draft (re-posting an already published ' +
        'slug keeps it live). Posting to an existing slug replaces it; earlier versions stay ' +
        'restorable in admin. Returns the URL and lint warnings: fix them and post again to the ' +
        'same slug. IMPORTANT: `url` only works once the story is published. A draft save also ' +
        'returns `previewUrl` (expires at `previewExpiresAt`, 7 days by default): when you share the ' +
        'story with a person while it is a draft, give them previewUrl, never url. It keeps showing ' +
        'the latest re-post. Pass spinId when the page answers a randomizer spin, so the spin log records ' +
        'what shipped (an Atlas or Epics spin whose hero insight is not approved yet saves as a draft). A spin ' +
        'publishes to its own app: vizmaya-fyi for desk, atlas and epics, footshorts for the Football Desk, viznba for ' +
        'the NBA Desk.',
      inputSchema: localFileShape(config, {
        app: appSchema,
        slug: z
          .string()
          .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'lowercase words joined by single hyphens')
          .max(80)
          .optional()
          .describe('URL slug, e.g. india-solar-boom-2026. Derived from <title> if omitted.'),
        html: z.string().optional().describe('The complete HTML document.'),
        filePath: z.string().optional().describe('Absolute path to a local .html file (instead of html).'),
        publish: z.boolean().default(false).describe('Make the story public now.'),
        title: z.string().optional().describe('Override the <title>-derived title.'),
        description: z.string().optional().describe('Override the meta description.'),
        aura: z
          .string()
          .optional()
          .describe(
            'aura.promad.design scene slug (or scene URL) to lay behind the page and use as its listing card ' +
              'background. Only when the user names one; omitted, a re-post keeps the current aura.',
          ),
        category: z
          .enum(['economy', 'ai-tech', 'politics', 'science', 'history', 'society'])
          .optional()
          .describe(
            'vizmaya-fyi only: the one subject area the story is filed under, which is how the home page groups ' +
              'stories (economy = Economy & Business, ai-tech = AI & Technology, politics = Politics & World, science, ' +
              'history = History & Culture, society = Society & Health). Always pass it for a new vizmaya story; ' +
              'omitted, a re-post keeps the current one.',
          ),
        spinId: z.string().uuid().optional().describe('The randomizer spin this page answers (vizmaya-fyi, footshorts or viznba, matching the spin).'),
        previewDays: previewDaysSchema,
      }),
    },
    async ({ app, slug, html, filePath, publish, title, description, aura, category, spinId, previewDays }) => {
      const { token } = requireHtmlStoriesToken(config, app)
      if (!html && !filePath) throw new Error(config.hosted ? 'Pass html.' : 'Pass either html or filePath.')
      const doc = html ?? (await readLocalText(config, filePath!))

      const res = await siteFetch(`${htmlStoriesUrlFor(config, app)}/api/html-stories`, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          slug,
          html: doc,
          status: publish ? 'published' : undefined,
          title,
          description,
          aura,
          category,
          spinId,
          previewTtl: previewDays * 86400,
          source: 'mcp',
        }),
      }, SITE_URL_ENV[app])
      const body = await res.text()
      return {
        isError: !res.ok,
        content: [{ type: 'text', text: res.ok ? body : `Publish failed (HTTP ${res.status}): ${body}` }],
      }
    },
  )
  server.registerTool(
    'get_html_story_preview_link',
    {
      title: 'Get a preview link for an HTML story',
      description:
        'A fresh shareable preview link for a story that already exists, typically a draft: <site>/s/<slug>?draft=<token>. ' +
        'Anyone with the link sees the story as it now stands (later re-posts included) until it expires, with a ' +
        '"Draft preview" badge; it is not indexed or listed. Use it to show a person a draft, or when an earlier ' +
        'previewUrl has expired. A published story\'s plain url works for everyone and needs no preview link.',
      inputSchema: {
        app: appSchema,
        slug: z
          .string()
          .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'lowercase words joined by single hyphens')
          .max(80)
          .describe('The story\'s slug.'),
        previewDays: previewDaysSchema,
      },
    },
    async ({ app, slug, previewDays }) => {
      const { token } = requireHtmlStoriesToken(config, app)
      const url = new URL(`${htmlStoriesUrlFor(config, app)}/api/html-stories/preview`)
      url.searchParams.set('slug', slug)
      url.searchParams.set('ttl', String(previewDays * 86400))
      const res = await siteFetch(url, { headers: { authorization: `Bearer ${token}` } }, SITE_URL_ENV[app])
      const body = await res.text()
      return {
        isError: !res.ok,
        content: [{ type: 'text', text: res.ok ? body : `Could not make a preview link (HTTP ${res.status}): ${body}` }],
      }
    },
  )

  const slugSchema = z
    .string()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'lowercase words joined by single hyphens')
    .max(80)
    .describe('The slug the story is (or will be) posted under; its images are filed with it.')

  /** POST to the site's assets endpoint (packages/html-stories/src/assetsApi.ts). */
  async function postAsset(app: HtmlStoryApp, query: Record<string, string | undefined>, init: RequestInit) {
    const { token } = requireHtmlStoriesToken(config, app)
    const url = new URL(`${htmlStoriesUrlFor(config, app)}/api/html-stories/assets`)
    for (const [k, v] of Object.entries(query)) if (v) url.searchParams.set(k, v)
    const res = await siteFetch(
      url,
      { ...init, method: 'POST', headers: { authorization: `Bearer ${token}`, ...init.headers } },
      SITE_URL_ENV[app],
    )
    const body = await res.text()
    return {
      isError: !res.ok,
      content: [{ type: 'text' as const, text: res.ok ? body : `Saving the image failed (HTTP ${res.status}): ${body}` }],
    }
  }

  server.registerTool(
    'save_story_image',
    {
      title: 'Save a photo or video for an HTML story',
      description:
        'Host an openly licensed photo or short mp4 for an HTML story on the site\'s own storage, so the page ' +
        'never depends on the source keeping it. Pass `fromUrl` (the direct https file URL, e.g. a Wikimedia ' +
        'Commons upload.wikimedia.org thumbnail or an Openverse result\'s url)' +
        (config.hosted ? '' : ' or a local `filePath`') +
        ', plus its `credit` and `license` (CC0, PDM, CC BY or CC BY-SA only). Returns a permanent https `url` to use in ' +
        'the page; the same file saved twice returns the same url. Credit it in the figure\'s figcaption too.',
      inputSchema: localFileShape(config, {
        app: appSchema,
        slug: slugSchema,
        fromUrl: z.string().url().optional().describe('Direct https URL of the image or mp4 file (not its web page).'),
        filePath: z.string().optional().describe('Absolute path to a local image or mp4 (instead of fromUrl).'),
        credit: z.string().max(500).optional().describe('Author and source, e.g. "Jane Doe / Wikimedia Commons".'),
        license: z.string().max(100).optional().describe('e.g. "CC BY-SA 4.0", "CC0", "Public domain".'),
        sourcePage: z.string().url().optional().describe('The file\'s page (Commons file page, Flickr page) for the credit link.'),
        filename: z.string().max(80).optional().describe('A readable name; a content hash is appended.'),
      }),
    },
    async ({ app, slug, fromUrl, filePath, credit, license, sourcePage, filename }) => {
      if (!fromUrl === !filePath) throw new Error(config.hosted ? 'Pass fromUrl.' : 'Pass exactly one of fromUrl or filePath.')
      if (fromUrl) {
        return postAsset(app, { slug }, {
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ fromUrl, credit, license, sourcePage, filename }),
        })
      }
      const ext = filePath!.split('.').pop()?.toLowerCase() ?? ''
      const type = ext === 'mp4' ? 'video/mp4' : `image/${ext === 'jpg' ? 'jpeg' : ext || 'jpeg'}`
      return postAsset(
        app,
        { slug, credit, license, sourcePage, filename: filename ?? filePath!.split('/').pop() },
        { headers: { 'content-type': type }, body: await readLocalBytes(config, filePath!) },
      )
    },
  )

  server.registerTool(
    'generate_story_image',
    {
      title: 'Generate an AI illustration for an HTML story',
      description:
        'Generate an illustration through the Vismay AI gateway and host it with the story. For ideas, moods ' +
        'and section openers only, when no real photo fits: never a photorealistic real person, event or ' +
        'document. Write the prompt in the story\'s palette and one consistent style across the story. Returns ' +
        'a permanent https `url`; caption it "Illustration: AI-generated". Costs credits on each call.',
      inputSchema: {
        app: appSchema,
        slug: slugSchema,
        prompt: z.string().min(1).max(4000).describe('What to draw, in what style and palette.'),
        aspectRatio: z.enum(['16:9', '1:1', '9:16', '4:3', '3:4']).default('16:9'),
        filename: z.string().max(80).optional().describe('A readable name; a content hash is appended.'),
      },
    },
    async ({ app, slug, prompt, aspectRatio, filename }) =>
      postAsset(app, { slug }, {
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ generate: { prompt, aspectRatio }, filename }),
      }),
  )
}
