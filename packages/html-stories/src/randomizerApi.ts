/**
 * The randomizer's agent endpoints, token-gated like the publish API
 * (`Authorization: Bearer $HTML_STORIES_TOKEN`), so the MCP server and any
 * agent with the token can spin, save research and refresh the Desk's heat.
 * vizmaya-fyi serves them for every randomizer (the MCP server calls it);
 * footshorts serves the spin routes and the Football Desk's news table, so an
 * agent holding only the footshorts token can work a Football Desk spin; viznba
 * does the same for the NBA Desk. All
 * spins share one log (one Supabase project), so the draw rules hold
 * whichever site is asked. Admin has its own session-gated routes over the
 * same @vismay/randomizer/spins helpers.
 *
 *   GET  /api/randomizer/spins?randomizer=&limit=   the spin log
 *   POST /api/randomizer/spins                      spin (or re-spin):
 *        { randomizer, from?, locks?, respin?, reason?, pair?, sequence?, source? }
 *   GET  /api/randomizer/spins/<id>                 one spin, with its research stub
 *   PUT  /api/randomizer/spins/<id>                 { research: "<markdown>" }
 *   GET  /api/randomizer/heat                       every Desk segment's heat and staleness
 *   POST /api/randomizer/heat                       { refreshed?: [{ subId, heat, topHeadlines? }],
 *                                                     failed?: [{ subId, error }], source? }
 *   GET  /api/randomizer/news                       the Football Desk's live news snapshot:
 *                                                     tournaments and teams with heat, headlines, fixtures
 *                                                     (on viznba: the NBA Desk's, conferences and
 *                                                     franchises with heat, headlines, games)
 *   GET  /api/randomizer/ocw?topic=&kind=&course=&u=  a page of the OCW Desk's pool (vizmaya only):
 *                                                     the files of one kind under one topic, or in one
 *                                                     course, as a spin would see them; without a query,
 *                                                     the taxonomy (fields, topics with their file counts, kinds)
 *   GET  /api/randomizer/cron/ocw                   the OCW Desk's daily spin (Vercel Cron, CRON_SECRET):
 *                                                     spins once per UTC day unless a kept spin exists
 *   GET  /api/randomizer/landmark?prize=&era=&laureate=  the Landmark Desk's pool (vizmaya only): the awards
 *                                                     of one prize in one era, as a spin would read them;
 *                                                     with `laureate` (a laureateId from them), that laureate's
 *                                                     works; without a query, the taxonomy (fields, prizes
 *                                                     with their award counts per era, eras, lenses)
 *   GET  /api/randomizer/cron/landmark              the Landmark Desk's daily spin (Vercel Cron, CRON_SECRET)
 *   GET  /api/randomizer/hundred?rank=              The 100 Desk's pool (vizmaya only): Hart's ranking with
 *                                                     its domains, eras and lenses; with `rank` (1 to 100),
 *                                                     that person's live profile as a spin would read it
 *   GET  /api/randomizer/cron/hundred               The 100 Desk's daily spin (Vercel Cron, CRON_SECRET)
 *   GET  /api/randomizer/curious?claim=             the Curious Desk's pool (vizmaya only): the eras, themes,
 *                                                     grades and lenses, how many approved claims sit in each era
 *                                                     and theme, and the 30 newest approvals; with `claim` (an id),
 *                                                     that claim and its live record as a spin would read it
 *   GET  /api/randomizer/cron/curious               the Curious Desk's daily spin (Vercel Cron, CRON_SECRET)
 *   GET  /api/randomizer/evidence?study=            the Evidence Desk's pool (vizmaya only): the annotated
 *                                                     collection with its themes, designs and lenses; with
 *                                                     `study` (1 to 83), that study and its live citation
 *                                                     record as a spin would read it
 *   GET  /api/randomizer/cron/evidence              the Evidence Desk's daily spin (Vercel Cron, CRON_SECRET)
 *   GET  /api/randomizer/frontier?paper=            the Frontier Desk's pool (vizmaya only): AI Daily's kept
 *                                                     arXiv papers as a spin reads them (areas, windows, lenses,
 *                                                     counts per area and window, the newest papers); with
 *                                                     `paper` (an arXiv id), that paper and its live arXiv and
 *                                                     OpenAlex record
 *   GET  /api/randomizer/cron/frontier              the Frontier Desk's daily spin (Vercel Cron, CRON_SECRET)
 *   GET  /api/randomizer/ledger?case=               Ledger's pool (vizmaya only): the catalogue of past
 *                                                     financial crimes with its eras, sectors, typologies and
 *                                                     lenses, each case with today's era and its legal status;
 *                                                     with `case` (an id), that one case
 *
 * The brief for a spin is GET /api/html-stories/brief?spin=<id> (./briefApi)
 * on the spin's own site, with &format=book|board|deck for a paged story
 * format.
 *
 * Server only.
 */

import { CURIOUS,DESK, EVIDENCE, FRONTIER, HUNDRED, LANDMARK, LEDGER, OCW, evidenceByNumber, frontierWindowOf, hundredByRank, ledgerBand, ledgerEraOf, ledgerLegalStatus } from '@vismay/randomizer/datasets'
import { DRAW_RULES } from '@vismay/randomizer/draw'
import { loadEvidenceRecord } from '@vismay/randomizer/evidencePool'
import { loadFrontierRecord } from '@vismay/randomizer/frontierPool'
import { loadCuriousRecord } from '@vismay/randomizer/curiousPool'
import { loadHundredProfile } from '@vismay/randomizer/hundredPool'
import { enrichLandmarkAward, loadLandmarkAwards, loadLandmarkWorks } from '@vismay/randomizer/landmarkPool'
import { loadOcwPool } from '@vismay/randomizer/ocwPool'
import { assignmentSection } from '@vismay/randomizer/spinBrief'
import { HTML_STORY_APP_META, type HtmlStoryApp } from './apps'
import { suggestedFormatFor } from './formats'
import {
  createSpin,
  getSpin,
  hasRandomizerEnv,
  isSpinId,
  listDeskHeat,
  listSpins,
  loadFootshortsNews,
  loadFrontierPool,
  loadViznbaNews,
  refreshDeskHeat,
  saveSpinResearch,
  SpinError,
  spunOn,
  type HeatFailure,
  type HeatRefresh,
  loadCuriousPool,
} from '@vismay/randomizer/spins'
import { researchFileName, researchStub } from '@vismay/randomizer/stub'
import { isRandomizerId, RANDOMIZER_META, RANDOMIZERS, RESPIN_REASONS, type RandomizerId, type SpinRecord } from '@vismay/randomizer/types'
import { authenticateStoryRequest } from './tokenAuth'

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })
}

/** The site's shared token, or a personal token whose owner has a role on `app`. */
async function gate(req: Request, app: HtmlStoryApp): Promise<Response | null> {
  const auth = await authenticateStoryRequest(req, app, 'the randomizer API')
  if ('error' in auth) return json({ error: auth.error }, auth.status)
  if (!hasRandomizerEnv()) return json({ error: 'the randomizer needs Supabase service credentials' }, 503)
  return null
}

function fail(e: unknown): Response {
  if (e instanceof SpinError) return json({ error: e.message }, e.status)
  return json({ error: e instanceof Error ? e.message : String(e) }, 500)
}

async function body(req: Request): Promise<Record<string, unknown> | null> {
  const parsed = await req.json().catch(() => null)
  return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null
}

/** The `source` an agent names itself with, folded into created_by / refreshed_by. */
function sourceOf(b: Record<string, unknown>): string {
  const s = typeof b.source === 'string' ? b.source.trim().slice(0, 40) : ''
  return s === 'mcp' ? 'mcp' : s ? `api:${s}` : 'api'
}

const RANDOMIZER_LIST = RANDOMIZERS.join(', ')

/**
 * A spin as the agent endpoints return it: the record plus what to do with
 * it, including the story format its kind of story suits (./formats; the
 * brief is for a scrolling page unless asked for that one). The brief lives
 * on the spin's own site: this deployment's origin when that is the site
 * answering, its production origin otherwise.
 */
export function spinPayload(spin: SpinRecord, origin: string, app: HtmlStoryApp = 'vizmaya-fyi') {
  const suggestedFormat = suggestedFormatFor(spin.randomizer)
  const home = RANDOMIZER_META[spin.randomizer].app
  const site = home === app ? origin : HTML_STORY_APP_META[home].siteUrl
  return {
    spin,
    app: home,
    assignment: assignmentSection(spin),
    researchFile: researchFileName(spin),
    briefUrl: `${site}/api/html-stories/brief?spin=${spin.id}`,
    suggestedFormat,
    formatBriefUrl: `${site}/api/html-stories/brief?spin=${spin.id}&format=${suggestedFormat}`,
  }
}

/** GET and POST /api/randomizer/spins. `app` is the site answering. */
export async function handleRandomizerSpinsRequest(req: Request, app: HtmlStoryApp = 'vizmaya-fyi'): Promise<Response> {
  const denied = await gate(req, app)
  if (denied) return denied
  const url = new URL(req.url)
  try {
    if (req.method === 'GET') {
      const r = url.searchParams.get('randomizer')
      if (r && !isRandomizerId(r)) return json({ error: `randomizer must be one of ${RANDOMIZER_LIST}` }, 400)
      const limit = Number(url.searchParams.get('limit') ?? 30) || 30
      return json({ spins: await listSpins({ randomizer: r && isRandomizerId(r) ? r : undefined, limit }) })
    }
    if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405)

    const b = await body(req)
    if (!b) return json({ error: 'expected a JSON object' }, 400)
    if (!isRandomizerId(b.randomizer)) return json({ error: `randomizer must be one of ${RANDOMIZER_LIST}` }, 400)
    const from = typeof b.from === 'string' && b.from ? b.from : null
    if (from && !isSpinId(from)) return json({ error: 'from must be a spin id' }, 400)
    const locks = Array.isArray(b.locks) ? b.locks.filter((l): l is string => typeof l === 'string') : []
    const reason = typeof b.reason === 'string' ? b.reason : null
    const spin = await createSpin({
      randomizer: b.randomizer,
      from,
      locks,
      respin: b.respin === true,
      reason,
      pair: b.pair === true,
      sequence: b.sequence === true,
      createdBy: sourceOf(b),
    })
    return json({ ...spinPayload(spin, url.origin, app), respinReasons: RESPIN_REASONS }, 201)
  } catch (e) {
    return fail(e)
  }
}

/** GET and PUT /api/randomizer/spins/<id>. `app` is the site answering. */
export async function handleRandomizerSpinRequest(req: Request, id: string, app: HtmlStoryApp = 'vizmaya-fyi'): Promise<Response> {
  const denied = await gate(req, app)
  if (denied) return denied
  if (!isSpinId(id)) return json({ error: 'not a spin id' }, 400)
  const origin = new URL(req.url).origin
  try {
    if (req.method === 'GET') {
      const spin = await getSpin(id)
      if (!spin) return json({ error: `no spin ${id}` }, 404)
      return json({ ...spinPayload(spin, origin, app), researchStub: researchStub(spin) })
    }
    if (req.method !== 'PUT' && req.method !== 'PATCH') return json({ error: 'method not allowed' }, 405)
    const b = await body(req)
    if (!b || typeof b.research !== 'string' || !b.research.trim()) {
      return json({ error: 'expected { "research": "<markdown>" }' }, 400)
    }
    const spin = await saveSpinResearch(id, b.research)
    const next =
      spin.status === 'researching'
        ? 'No HERO INSIGHT section with a sentence yet. Add it, then save again.'
        : spin.status === 'insight_review'
          ? 'Hero insight saved. A human approves it in admin before the page can go public; post the page as a draft meanwhile.'
          : 'Hero insight saved. Build the page and the reel script from it.'
    return json({ ...spinPayload(spin, origin, app), next })
  } catch (e) {
    return fail(e)
  }
}

/** Every Desk segment with its live heat, for a refresh job to work through. */
async function heatTable() {
  const live = new Map((await listDeskHeat()).map((h) => [h.subId, h]))
  const now = Date.now()
  return DESK.sub_industries.map((s) => {
    const h = live.get(s.id)
    const updated = h?.heatUpdated ?? s.heat_updated
    const ageDays = updated ? Math.floor((now - Date.parse(updated)) / 864e5) : null
    return {
      subId: s.id,
      industry: DESK.industries.find((i) => i.id === s.industry)?.name ?? s.industry,
      name: s.name,
      heat: h?.heat ?? s.heat,
      heatUpdated: updated,
      ageDays,
      stale: ageDays === null || ageDays > DRAW_RULES.heatStaleDays,
      refreshStatus: h?.refreshStatus ?? null,
      refreshError: h?.refreshError ?? null,
      topHeadlines: h?.topHeadlines ?? s.top_headlines,
      keyMetrics: s.key_metrics,
      primarySources: s.primary_sources,
    }
  })
}

export type DeskHeatTableRow = Awaited<ReturnType<typeof heatTable>>[number]
export { heatTable as deskHeatTable }

function parseRefreshed(v: unknown): HeatRefresh[] | null {
  if (v === undefined) return []
  if (!Array.isArray(v)) return null
  const out: HeatRefresh[] = []
  for (const r of v) {
    if (!r || typeof r !== 'object') return null
    const { subId, heat, topHeadlines } = r as Record<string, unknown>
    if (typeof subId !== 'string' || typeof heat !== 'number' || !Number.isFinite(heat)) return null
    out.push({ subId, heat, topHeadlines: Array.isArray(topHeadlines) ? (topHeadlines as HeatRefresh['topHeadlines']) : [] })
  }
  return out
}

function parseFailed(v: unknown): HeatFailure[] | null {
  if (v === undefined) return []
  if (!Array.isArray(v)) return null
  const out: HeatFailure[] = []
  for (const r of v) {
    if (!r || typeof r !== 'object') return null
    const { subId, error } = r as Record<string, unknown>
    if (typeof subId !== 'string') return null
    out.push({ subId, error: typeof error === 'string' && error.trim() ? error.trim() : 'refresh failed' })
  }
  return out
}

/** GET and POST /api/randomizer/heat. */
export async function handleDeskHeatRequest(req: Request): Promise<Response> {
  const denied = await gate(req, 'vizmaya-fyi')
  if (denied) return denied
  try {
    if (req.method === 'GET') return json({ staleAfterDays: DRAW_RULES.heatStaleDays, subIndustries: await heatTable() })
    if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405)
    const b = await body(req)
    const refreshed = b ? parseRefreshed(b.refreshed) : null
    const failed = b ? parseFailed(b.failed) : null
    if (!b || !refreshed || !failed) {
      return json({ error: 'expected { refreshed?: [{ subId, heat, topHeadlines? }], failed?: [{ subId, error }] }' }, 400)
    }
    await refreshDeskHeat({ refreshed, failed }, sourceOf(b))
    return json({ ok: true, staleAfterDays: DRAW_RULES.heatStaleDays, subIndustries: await heatTable() })
  } catch (e) {
    return fail(e)
  }
}

/**
 * GET /api/randomizer/news: the Football Desk's live news snapshot, the
 * same one a spin draws from (tournaments and teams with fixtures in the
 * window, their news heat, newest headlines, recent and next fixtures).
 * Read-only: it is computed from the footshorts feed, never written.
 */
export async function handleFootshortsNewsRequest(req: Request): Promise<Response> {
  const denied = await gate(req, 'footshorts')
  if (denied) return denied
  if (req.method !== 'GET') return json({ error: 'method not allowed' }, 405)
  try {
    return json(await loadFootshortsNews())
  } catch (e) {
    return fail(e)
  }
}

/**
 * GET /api/randomizer/news on viznba: the NBA Desk's live news snapshot, the
 * same one a spin draws from (conferences and all 30 franchises, their news
 * heat, newest headlines, the people in the news, recent and next games).
 * Read-only: computed from the viznba_ tables and ESPN's scoreboard.
 */
export async function handleViznbaNewsRequest(req: Request): Promise<Response> {
  const denied = await gate(req, 'viznba')
  if (denied) return denied
  if (req.method !== 'GET') return json({ error: 'method not allowed' }, 405)
  try {
    return json(await loadViznbaNews())
  } catch (e) {
    return fail(e)
  }
}

/**
 * GET /api/randomizer/ocw on vizmaya: a page of the OCW Desk's pool, read
 * the way a spin reads it (packages/randomizer ocwPool.ts), for an agent
 * that wants to look before locking a topic or a course. `topic` (a topic
 * name from the taxonomy) and `kind` (a resource kind) select the page;
 * `course` (a MIT Learn course id) reads that course's files of the kind
 * instead; `u` in [0, 1) picks where the page starts (random otherwise).
 * Without `topic` or `course` it answers the taxonomy: fields, topics with
 * their file counts per kind, kinds and lenses. Read-only.
 */
export async function handleOcwPoolRequest(req: Request): Promise<Response> {
  const denied = await gate(req, 'vizmaya-fyi')
  if (denied) return denied
  if (req.method !== 'GET') return json({ error: 'method not allowed' }, 405)
  const url = new URL(req.url)
  const topicName = url.searchParams.get('topic')?.trim() || null
  const kindName = url.searchParams.get('kind')?.trim() || null
  const courseParam = url.searchParams.get('course')?.trim() || null
  if (!topicName && !courseParam) {
    return json({
      fields: OCW.fields,
      topics: OCW.topics,
      kinds: OCW.kinds,
      lenses: OCW.lenses,
      note: 'Pass topic and kind (or course and kind) for a page of files, as a spin would read it.',
    })
  }
  const kind = kindName ? OCW.kinds.find((k) => k.name.toLowerCase() === kindName.toLowerCase()) : undefined
  if (!kind) return json({ error: `kind must be one of ${OCW.kinds.map((k) => k.name).join(', ')}` }, 400)
  const topic = topicName ? OCW.topics.find((t) => t.name.toLowerCase() === topicName.toLowerCase()) : undefined
  if (topicName && !topic) return json({ error: `unknown topic "${topicName}": see GET /api/randomizer/ocw for the taxonomy` }, 400)
  const courseId = courseParam ? Number(courseParam) : null
  if (courseParam && !(courseId! > 0 && Number.isInteger(courseId))) return json({ error: 'course must be a MIT Learn course id' }, 400)
  const uParam = url.searchParams.get('u')
  const u = uParam === null ? Math.random() : Number(uParam)
  if (!(u >= 0 && u < 1)) return json({ error: 'u must be in [0, 1)' }, 400)
  const field = topic ? OCW.fields.find((f) => f.id === topic.field)! : OCW.fields[0]!
  try {
    const pool = await loadOcwPool({
      field,
      topic: topic ?? { id: 0, field: field.id, name: '', files: {} },
      kind,
      lens: OCW.lenses[0]!,
      u,
      query: { topic: topic?.name ?? '', kind: kind.name, courseId },
      keepFile: null,
      afterFile: null,
    })
    return json(pool)
  } catch (e) {
    return json({ error: `The OCW pool could not be read: ${e instanceof Error ? e.message : String(e)}` }, 503)
  }
}

/**
 * GET /api/randomizer/landmark on vizmaya: the Landmark Desk's pool, read
 * the way a spin reads it (packages/randomizer landmarkPool.ts), for an
 * agent that wants to look before locking a prize, an era or a laureate.
 * `prize` (a prize id from the taxonomy) and `era` (an era id) select the
 * awards; `laureate` (a laureateId from those awards) reads that laureate's
 * works instead, with how each source fared. Without `prize` it answers
 * the taxonomy: fields, prizes with their award counts per era, eras and
 * lenses. Read-only; the works read uses the server's OPENALEX_API_KEY and
 * UNPAYWALL_EMAIL when set.
 */
export async function handleLandmarkPoolRequest(req: Request): Promise<Response> {
  const denied = await gate(req, 'vizmaya-fyi')
  if (denied) return denied
  if (req.method !== 'GET') return json({ error: 'method not allowed' }, 405)
  const url = new URL(req.url)
  const prizeId = url.searchParams.get('prize')?.trim() || null
  const eraId = url.searchParams.get('era')?.trim() || null
  const laureateId = url.searchParams.get('laureate')?.trim() || null
  if (!prizeId) {
    return json({
      fields: LANDMARK.fields,
      eras: LANDMARK.eras,
      prizes: LANDMARK.prizes,
      lenses: LANDMARK.lenses,
      note: 'Pass prize and era for the awards, as a spin would read them; add laureate (a laureateId from the awards) for that laureate\'s works.',
    })
  }
  const prize = LANDMARK.prizes.find((p) => p.id === prizeId)
  if (!prize) return json({ error: `unknown prize "${prizeId}": see GET /api/randomizer/landmark for the taxonomy` }, 400)
  const era = eraId ? LANDMARK.eras.find((e) => e.id === eraId) : undefined
  if (!era) return json({ error: `era must be one of ${LANDMARK.eras.map((e) => e.id).join(', ')}` }, 400)
  try {
    const pool = await loadLandmarkAwards({ prize, era, query: { prize: prize.id, era: era.id } })
    if (!laureateId) return json(pool)
    const found = pool.awards.find((a) => a.laureateId === laureateId)
    if (!found) return json({ error: `no award for laureate "${laureateId}" in the ${prize.name} between ${era.from} and ${era.to}` }, 404)
    const award = await enrichLandmarkAward(found, prize)
    const works = await loadLandmarkWorks(award, prize)
    return json({ asOf: pool.asOf, query: pool.query, award, works })
  } catch (e) {
    return json({ error: `The Landmark pool could not be read: ${e instanceof Error ? e.message : String(e)}` }, 503)
  }
}

/**
 * GET /api/randomizer/hundred on vizmaya: The 100 Desk's pool. Without
 * `rank` it answers the whole ranking (the book, domains, eras, regions,
 * people and lenses); with `rank` (1 to 100) that person and their live
 * profile, read the way a spin reads it (packages/randomizer
 * hundredPool.ts: Wikidata, the Wikipedia summary, pageviews), for an agent
 * that wants to look before locking a person. Read-only; a source that
 * fails is recorded in the profile, never an error.
 */
export async function handleHundredPoolRequest(req: Request): Promise<Response> {
  const denied = await gate(req, 'vizmaya-fyi')
  if (denied) return denied
  if (req.method !== 'GET') return json({ error: 'method not allowed' }, 405)
  const raw = new URL(req.url).searchParams.get('rank')?.trim()
  if (!raw) return json({ ...HUNDRED, note: 'Pass rank (1 to 100) for that person\'s live profile, as a spin would read it.' })
  const person = /^\d+$/.test(raw) ? hundredByRank(Number(raw)) : undefined
  if (!person) return json({ error: `rank must be a whole number from 1 to ${HUNDRED.people.length}` }, 400)
  return json({ person, profile: await loadHundredProfile(person) })
}

/**
 * GET /api/randomizer/ledger on vizmaya: Ledger's pool. Without `case` it
 * answers the whole catalogue (eras, sectors, typology families with their
 * checks, charts and sources, typologies, lenses, regions, outcomes,
 * detection routes, scale bands and the cases), each case with the era it
 * sits in today, its legal status and its scale band written out; with
 * `case` (a case id) that one case, for an agent that wants to look before
 * locking it. Read-only, nothing is fetched: the catalogue is committed.
 * Every field of a case is a seed value, and a live case's note and links
 * are search leads, not verified sources.
 */
export async function handleLedgerPoolRequest(req: Request): Promise<Response> {
  const denied = await gate(req, 'vizmaya-fyi')
  if (denied) return denied
  if (req.method !== 'GET') return json({ error: 'method not allowed' }, 405)
  const now = Date.now()
  const view = (c: (typeof LEDGER.cases)[number]) => ({ ...c, era: ledgerEraOf(c, now).id, legal_status: ledgerLegalStatus(c), band_label: ledgerBand(c) })
  const id = new URL(req.url).searchParams.get('case')?.trim()
  if (!id) return json({ ...LEDGER, cases: LEDGER.cases.map(view), note: 'Pass case (a case id) for one case. Seed fields are provisional; notes and sources on live cases are search leads, not verified sources.' })
  const found = LEDGER.cases.find((c) => c.id === id)
  if (!found) return json({ error: `no case with id "${id}" in the catalogue` }, 404)
  return json({ case: view(found) })
}

/**
 * GET /api/randomizer/evidence on vizmaya: the Evidence Desk's pool. Without
 * `study` it answers the whole collection (its summary, key findings and
 * caveats, the themes with their verdicts, the designs, the 83 studies and
 * the lenses); with `study` (1 to 83) that study and its live citation
 * record, read the way a spin reads it (packages/randomizer evidencePool.ts:
 * OpenAlex, Unpaywall), for an agent that wants to look before locking a
 * study. Read-only; a source that fails is recorded in the record, never an
 * error.
 */
export async function handleEvidencePoolRequest(req: Request): Promise<Response> {
  const denied = await gate(req, 'vizmaya-fyi')
  if (denied) return denied
  if (req.method !== 'GET') return json({ error: 'method not allowed' }, 405)
  const raw = new URL(req.url).searchParams.get('study')?.trim()
  if (!raw) return json({ ...EVIDENCE, note: `Pass study (1 to ${EVIDENCE.studies.length}) for that study's live citation record, as a spin would read it.` })
  const study = /^\d+$/.test(raw) ? evidenceByNumber(Number(raw)) : undefined
  if (!study) return json({ error: `study must be a whole number from 1 to ${EVIDENCE.studies.length}` }, 400)
  return json({ study, record: await loadEvidenceRecord(study) })
}

/**
 * GET /api/randomizer/frontier on vizmaya: the Frontier Desk's pool, read
 * from AI Daily's dc_papers the way a spin reads it. Without `paper` it
 * answers the areas, windows and lenses, how many kept papers sit in each
 * area and window today, and the 30 newest; with `paper` (an arXiv id such
 * as 2609.11902) that paper as the pool holds it and its live record
 * (packages/randomizer frontierPool.ts: arXiv, OpenAlex), for an agent that
 * wants to look before locking a paper. Read-only; a source that fails is
 * recorded in the record, never an error.
 */
export async function handleFrontierPoolRequest(req: Request): Promise<Response> {
  const denied = await gate(req, 'vizmaya-fyi')
  if (denied) return denied
  if (req.method !== 'GET') return json({ error: 'method not allowed' }, 405)
  if (!hasRandomizerEnv()) return json({ error: 'the Frontier Desk needs Supabase service credentials to read dc_papers' }, 503)
  const raw = new URL(req.url).searchParams.get('paper')?.trim().replace(/^arxiv:/i, '').replace(/v\d+$/, '')
  if (raw !== undefined && raw !== '' && !/^\d{4}\.\d{4,5}$/.test(raw)) return json({ error: 'paper must be an arXiv id like 2609.11902' }, 400)
  try {
    const pool = await loadFrontierPool()
    if (raw) {
      const paper = pool.papers.find((p) => p.arxivId === raw)
      if (!paper) return json({ error: `${raw} is not among AI Daily's kept papers from the last ${pool.windowDays} days` }, 404)
      return json({ paper, window: frontierWindowOf(paper, Date.now()), record: await loadFrontierRecord(paper) })
    }
    const now = Date.now()
    const counts = FRONTIER.areas.map((a) => ({
      area: a.id,
      name: a.name,
      windows: Object.fromEntries(FRONTIER.windows.map((w) => [w.id, pool.papers.filter((p) => p.area === a.id && frontierWindowOf(p, now).id === w.id).length])),
    }))
    const newest = pool.papers.slice(0, 30).map(({ abstract: _a, ...p }) => p)
    return json({
      ...FRONTIER,
      pool: { asOf: pool.asOf, windowDays: pool.windowDays, size: pool.papers.length, editionsRead: pool.editionsRead, counts, newest },
      note: "Pass paper (an arXiv id) for that paper's live arXiv and OpenAlex record, as a spin would read it.",
    })
  } catch (e) {
    return fail(e)
  }
}

/**
 * The daily spin of a randomizer with a cron (the OCW Desk, the Landmark
 * Desk, The 100 Desk, the Evidence Desk, the Frontier Desk, the Curious Desk). Vercel Cron calls the route (apps/vizmaya-fyi/vercel.json) with
 * `Authorization: Bearer $CRON_SECRET`; it fails closed without the secret.
 * One spin per UTC day: when a kept spin of that randomizer already exists
 * today (someone spun by hand), it answers with that one and spins nothing.
 */
async function handleDailySpinRequest(req: Request, origin: string, randomizer: RandomizerId): Promise<Response> {
  const secret = process.env.CRON_SECRET
  if (!secret) return json({ error: 'CRON_SECRET is not set on this project' }, 503)
  if (req.headers.get('authorization') !== `Bearer ${secret}`) return json({ error: 'unauthorized' }, 401)
  if (!hasRandomizerEnv()) return json({ error: 'the randomizer needs Supabase service credentials' }, 503)
  try {
    const existing = await spunOn(randomizer)
    if (existing) return json({ ok: true, spun: false, ...spinPayload(existing, origin) })
    const spin = await createSpin({ randomizer, createdBy: 'cron' })
    console.log(`[randomizer] ${randomizer} daily spin ${spin.id}: ${spin.summary}`)
    return json({ ok: true, spun: true, ...spinPayload(spin, origin) })
  } catch (e) {
    return fail(e)
  }
}

/** GET /api/randomizer/cron/ocw on vizmaya: the OCW Desk's daily spin. */
export async function handleOcwDailySpinRequest(req: Request, origin: string): Promise<Response> {
  return handleDailySpinRequest(req, origin, 'ocw')
}

/** GET /api/randomizer/cron/landmark on vizmaya: the Landmark Desk's daily spin. */
export async function handleLandmarkDailySpinRequest(req: Request, origin: string): Promise<Response> {
  return handleDailySpinRequest(req, origin, 'landmark')
}

/** GET /api/randomizer/cron/hundred on vizmaya: The 100 Desk's daily spin. */
export async function handleHundredDailySpinRequest(req: Request, origin: string): Promise<Response> {
  return handleDailySpinRequest(req, origin, 'hundred')
}

/** GET /api/randomizer/cron/evidence on vizmaya: the Evidence Desk's daily spin. */
export async function handleEvidenceDailySpinRequest(req: Request, origin: string): Promise<Response> {
  return handleDailySpinRequest(req, origin, 'evidence')
}

/** GET /api/randomizer/cron/frontier on vizmaya: the Frontier Desk's daily spin. */
export async function handleFrontierDailySpinRequest(req: Request, origin: string): Promise<Response> {
  return handleDailySpinRequest(req, origin, 'frontier')
}

/**
 * GET /api/randomizer/curious on vizmaya: the Curious Desk's pool. Without a
 * query it answers the eras, regions, themes, grades and lenses, how many
 * approved claims sit in each era and theme today, and the 30 newest
 * approvals (evidence quotes cut to 140 characters); with `claim` (a claim
 * id) that claim as the pool holds it and its live record
 * (packages/randomizer curiousPool.ts: Crossref, Google Books, Wikidata,
 * Wayback), for an agent that wants to look before locking a claim.
 * Read-only; a source that fails is recorded in the record, never an error.
 */
export async function handleCuriousPoolRequest(req: Request): Promise<Response> {
  const denied = await gate(req, 'vizmaya-fyi')
  if (denied) return denied
  if (req.method !== 'GET') return json({ error: 'method not allowed' }, 405)
  if (!hasRandomizerEnv()) return json({ error: 'the Curious Desk needs Supabase service credentials to read curious_claim_pool' }, 503)
  const raw = new URL(req.url).searchParams.get('claim')?.trim()
  if (raw !== undefined && raw !== '' && !isSpinId(raw)) return json({ error: 'claim must be a claim id (uuid)' }, 400)
  try {
    const pool = await loadCuriousPool()
    if (raw) {
      const claim = pool.claims.find((c) => c.id === raw)
      if (!claim) return json({ error: `${raw} is not an approved claim` }, 404)
      return json({ claim, record: await loadCuriousRecord(claim) })
    }
    const counts = CURIOUS.eras.map((e) => ({
      era: e.id,
      name: e.name,
      themes: Object.fromEntries(CURIOUS.themes.map((t) => [t.id, pool.claims.filter((c) => c.era === e.id && c.theme === t.id).length])),
    }))
    const grades = Object.fromEntries((['A', 'B', 'C', 'D', 'E'] as const).map((g) => [g, pool.claims.filter((c) => c.grade === g).length]))
    const newest = pool.claims.slice(0, 30).map(({ scoreFeatures: _f, ...c }) => ({ ...c, evidenceQuote: c.evidenceQuote.length > 140 ? `${c.evidenceQuote.slice(0, 139)}…` : c.evidenceQuote }))
    return json({
      ...CURIOUS,
      pool: { asOf: pool.asOf, size: pool.claims.length, counts, grades, newest },
      note: "Pass claim (a claim id) for that claim's live record (Crossref, Google Books, Wikidata, Wayback), as a spin would read it. Claims are approved on the admin Curious claims tab.",
    })
  } catch (e) {
    return fail(e)
  }
}

/** GET /api/randomizer/cron/curious on vizmaya: the Curious Desk's daily spin. */
export async function handleCuriousDailySpinRequest(req: Request, origin: string): Promise<Response> {
  return handleDailySpinRequest(req, origin, 'curious')
}
