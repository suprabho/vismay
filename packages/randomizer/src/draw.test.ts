/** Checks for the shared draw, the research stub and the brief sections.
 *  (run: npx tsx src/draw.test.ts) */
import assert from 'node:assert/strict'
import { LEDGER, ledgerBand, ledgerEraOf, ledgerLegalStatus } from './datasets'
import { ATLAS, CURIOUS, curiousEraOf, DESK, EPICS, EVIDENCE, FOOTSHORTS, FRONTIER, frontierWindowOf, HUNDRED, evidenceByNumber, evidenceDesigns, LANDMARK, OCW, VIZNBA, epicRoute, hundredByRank, hundredEras, isHandsOn, isLiterary, isPhilosophical, isWorkLevel, landmarkLenses, landmarkStocked, reelPool } from './datasets'
import { DRAW_RULES, draw, normalizeLocks, planLandmark, planOcw } from './draw'
import {
  awardsFromNobel,
  awardsFromSparql,
  booksFromOpenLibrary,
  enrichLandmarkAward,
  enrichedNobelAward,
  laureateFromSparql,
  loadLandmarkAwards,
  loadLandmarkWorks,
  normalizeDoi,
  pickOpenAlexAuthor,
  withUnpaywall,
  workFromNamed,
  workFromOpenAlex,
  type NobelPrizeRow,
  type OpenAlexWork,
  type OpenLibraryDoc,
} from './landmarkPool'
import { loadEvidenceRecord, recordFromOpenAlex, titleOverlap } from './evidencePool'
import { arxivEntryFromAtom, frontierPoolFromRows, loadFrontierRecord } from './frontierPool'
import { curiousPoolFromRows, loadCuriousRecord, type CuriousPoolRow } from './curiousPool'
import { commonsFilePage, completeMonths, formatWikidataTime, loadHundredProfile, pageviewWindow, pageviewsFromBody, parsePoint, profileFromSparql } from './hundredPool'
import { enrichedOcwCourse, loadOcwPool, ocwFileFromHit, ocwPageOffset, type OcwHit } from './ocwPool'
import { assignmentSection, deliverablesSection, formatSection, researchAppendix } from './spinBrief'
import { CURIOUS_LENS_METRICS, curiousCreditLine, EVIDENCE_LENS_METRICS, FRONTIER_LENS_METRICS, HUNDRED_LENS_METRICS, evidenceCreditLine, frontierCreditLine, LANDMARK_CONTRIBUTION_LENS, LANDMARK_CONTRIBUTION_LENS_METRICS, LANDMARK_LENS_METRICS, landmarkFocus, landmarkLensDescription, OCW_LENS_METRICS, extractHeroInsight, gameSummary, hundredCreditLine, hundredLife, hundredYear, landmarkAwardLabel, landmarkBackgroundLabel, landmarkCreditLine, landmarkLicenceNote, ocwCourseLabel, ocwCreditLine, researchFileName, researchStub } from './stub'
import { splitTeamFixtures } from './spins'
import { hasEmDash } from './text'
import { LEDGER_LEGAL_MEANING } from './stub'
import type { LedgerPicks, LedgerSubject } from './types'
import {
  randomizersFor,
  type AtlasPicks,
  type CuriousPicks,
  type CuriousSubject,
  type DeskPicks,
  type DrawResult,
  type EpicsPicks,
  type EvidencePicks,
  type EvidenceSubject,
  type FrontierPicks,
  type FrontierSubject,
  type FootshortsFixtureRef,
  type FootshortsNews,
  type FootshortsPicks,
  type FootshortsTeamNews,
  type HundredPicks,
  type HundredProfile,
  type HundredSubject,
  type LandmarkAward,
  type LandmarkPicks,
  type LandmarkPlan,
  type LandmarkPool,
  type LandmarkSubject,
  type LandmarkWork,
  type OcwFile,
  type OcwPicks,
  type OcwPlan,
  type OcwPool,
  type SpinHistoryEntry,
  type SpinRecord,
  type ViznbaGameRef,
  type ViznbaNews,
  type ViznbaPicks,
} from './types'

const NOW = new Date('2026-10-05T12:00:00Z')
/** Async checks, awaited before the file reports ok. */
const pending: Promise<void>[] = []
const daysAgo = (d: number) => new Date(NOW.getTime() - d * 864e5).toISOString()
const entry = (r: DrawResult, d: number, status: SpinHistoryEntry['status'] = 'spun'): SpinHistoryEntry => ({
  status,
  primary: r.primary,
  combo: r.combo,
  meta: r.meta,
  picks: r.picks,
  createdAt: daysAgo(d),
})
const asSpin = (r: DrawResult, extra: Partial<SpinRecord> = {}): SpinRecord => ({
  ...r,
  id: '00000000-0000-4000-8000-000000000001',
  seed: '0000002a',
  status: 'spun',
  rejectedReason: null,
  respinOf: null,
  options: { locks: [] },
  researchMd: null,
  heroInsight: null,
  reviewNote: null,
  storySlug: null,
  createdBy: 'test',
  createdAt: NOW.toISOString(),
  updatedAt: NOW.toISOString(),
  ...extra,
})

// Datasets: the playbook's coverage.
assert.equal(ATLAS.countries.filter((c) => !c.extra).length, 193)
assert.equal(new Set(ATLAS.countries.map((c) => c.iso)).size, ATLAS.countries.length)
for (const c of ATLAS.countries) assert.ok(ATLAS.regions.includes(c.region), c.name)
for (const e of EPICS.epics) {
  assert.ok(EPICS.traditions.includes(e.tradition), `${e.title}: tradition ${e.tradition}`)
  assert.ok(e.episodes.length && e.episodes.every((ep) => ep.places.length), `${e.title}: empty episode`)
  const ids = epicRoute(e).map((r) => `${r.episodeId}/${r.place.id}`)
  assert.equal(new Set(ids).size, ids.length, `${e.title}: duplicate place`)
}
for (const s of DESK.sub_industries) {
  assert.ok(DESK.industries.some((i) => i.id === s.industry), s.id)
  assert.ok(s.key_metrics.length >= 3 && s.key_metrics.length <= 5, `${s.id}: 3 to 5 metrics`)
}
assert.ok(EPICS.epics.some((e) => isPhilosophical(e.types)))

// Determinism: same seed, same spin.
for (const randomizer of ['desk', 'atlas', 'epics'] as const) {
  const a = draw({ randomizer, seed: 7, now: NOW })
  const b = draw({ randomizer, seed: 7, now: NOW })
  assert.deepEqual(a, b)
  assert.ok(a.rules.length > 0)
  for (const r of a.rules) assert.ok(!hasEmDash(r.text), r.text)
}

// Locks: parents come along; option reels and unknown keys drop.
assert.deepEqual(normalizeLocks('desk', ['sub']), ['industry', 'sub'])
assert.deepEqual(normalizeLocks('epics', ['place']), ['epic', 'episode', 'place'])
assert.deepEqual(normalizeLocks('atlas', ['pair', 'nope', 'lens']), ['lens'])

// Desk: a locked sub-industry keeps its value; a locked industry keeps the draw inside it.
{
  const first = draw({ randomizer: 'desk', seed: 1, now: NOW })
  const p = first.picks as DeskPicks
  for (let seed = 2; seed < 40; seed++) {
    const next = draw({ randomizer: 'desk', seed, now: NOW, prev: first, locks: ['industry'] })
    const sub = DESK.sub_industries.find((s) => s.id === (next.picks as DeskPicks).subId)!
    assert.equal(sub.industry, DESK.sub_industries.find((s) => s.id === p.subId)!.industry)
    const locked = draw({ randomizer: 'desk', seed, now: NOW, prev: first, locks: ['sub', 'lens'] })
    assert.equal((locked.picks as DeskPicks).subId, p.subId)
    assert.equal((locked.picks as DeskPicks).lens, p.lens)
  }
}

// Desk: 30-day block, with the heat exemption.
{
  const cool = DESK.sub_industries.find((s) => s.heat < DRAW_RULES.heatExempt)!
  const hot = DESK.sub_industries.find((s) => s.heat >= DRAW_RULES.heatExempt)!
  const fake = (id: string) => ({ ...draw({ randomizer: 'desk', seed: 3, now: NOW }), primary: id, combo: `${id}|x|y` })
  const history = [entry(fake(cool.id), 10), entry(fake(hot.id), 10)]
  let sawHot = false
  for (let seed = 0; seed < 300; seed++) {
    const r = draw({ randomizer: 'desk', seed, now: NOW, history })
    assert.notEqual((r.picks as DeskPicks).subId, cool.id, 'blocked inside 30 days')
    if ((r.picks as DeskPicks).subId === hot.id) sawHot = true
  }
  assert.ok(sawHot, 'heat-exempt segment can come back')
  // Outside 30 days it is back in the pool.
  const old = [entry(fake(cool.id), 31)]
  assert.ok([...Array(400).keys()].some((seed) => (draw({ randomizer: 'desk', seed, now: NOW, history: old }).picks as DeskPicks).subId === cool.id))
}

// Desk: once most segments were spun this month, the hot ones do not take over.
// (Regression: HBM memory and Data center power, both above heatExempt, came up
// on nearly every spin because they were the only segments left in the pool.)
{
  const fake = (id: string, lens = 'x') => ({ ...draw({ randomizer: 'desk', seed: 3, now: NOW }), primary: id, combo: `${id}|${lens}|y` })
  const hot = DESK.sub_industries.filter((s) => s.heat >= DRAW_RULES.heatExempt)
  const cool = DESK.sub_industries.filter((s) => s.heat < DRAW_RULES.heatExempt)
  // Every cool segment 20 to 25 days ago, every hot one yesterday.
  const history = [...cool.map((s, i) => entry(fake(s.id), 20 + (i % 6))), ...hot.map((s) => entry(fake(s.id), 1))]
  for (let seed = 0; seed < 300; seed++) {
    const r = draw({ randomizer: 'desk', seed, now: NOW, history })
    assert.ok(!hot.some((s) => s.id === r.primary), 'a hot segment spun yesterday stays out')
  }
  // The lifted block favours the segments spun longest ago (the oldest third: 23 to 25 days).
  const oldest = new Set(cool.filter((_, i) => i % 6 >= 3).map((s) => s.id))
  for (let seed = 0; seed < 100; seed++) {
    const r = draw({ randomizer: 'desk', seed, now: NOW, history })
    assert.ok(oldest.has(r.primary), `lifted to the oldest spins, got ${r.primary}`)
  }
  // A hot segment comes back with a lens it has not had.
  const h = hot[0]!
  const used = [entry(fake(h.id, 'Regulatory'), 8), entry(fake(h.id, 'Market'), 9)]
  for (let seed = 0; seed < 300; seed++) {
    const r = draw({ randomizer: 'desk', seed, now: NOW, history: used })
    if (r.primary === h.id) assert.ok(!['Regulatory', 'Market'].includes((r.picks as DeskPicks).lens), 'a fresh lens for a repeat segment')
  }
}

// Desk: never-refreshed heat is stale; a failed refresh forces Evergreen; old news shifts the window.
{
  const r = draw({ randomizer: 'desk', seed: 11, now: NOW })
  assert.ok(r.subject.randomizer === 'desk' && r.subject.heatStale)
  const subId = (r.picks as DeskPicks).subId
  const failed = draw({
    randomizer: 'desk',
    seed: 11,
    now: NOW,
    prev: r,
    locks: ['sub'],
    heat: [{ subId, heat: 50, heatUpdated: daysAgo(1), topHeadlines: [], refreshStatus: 'failed', refreshError: 'feed down', refreshedBy: 'test' }],
  })
  assert.equal((failed.picks as DeskPicks).fresh, 'Evergreen')
  assert.ok(failed.rules.some((x) => x.tag === 'refresh'))
  const oldNews = draw({
    randomizer: 'desk',
    seed: 11,
    now: NOW,
    prev: { picks: { ...(r.picks as DeskPicks), freshDrawn: 'Breaking' } },
    locks: ['sub', 'fresh'],
    heat: [{ subId, heat: 50, heatUpdated: daysAgo(1), topHeadlines: [{ title: 't', url: 'https://x', date: daysAgo(30).slice(0, 10) }], refreshStatus: 'ok', refreshError: null, refreshedBy: 'test' }],
  })
  assert.equal((oldNews.picks as DeskPicks).freshDrawn, 'Breaking')
  assert.equal((oldNews.picks as DeskPicks).fresh, 'Developing')
  assert.ok(oldNews.subject.randomizer === 'desk' && !oldNews.subject.heatStale)
  assert.ok(oldNews.rules.some((x) => x.tag === 'fallback'))
}

// Desk: 90-day block re-draws the free reels.
{
  const r = draw({ randomizer: 'desk', seed: 5, now: NOW })
  for (let seed = 0; seed < 50; seed++) {
    const again = draw({ randomizer: 'desk', seed, now: NOW, prev: r, locks: ['sub'], history: [entry(r, 40)] })
    // Same segment is fine (heat or lock), same full combination is not.
    if ((again.picks as DeskPicks).subId === (r.picks as DeskPicks).subId) assert.notEqual(again.combo, r.combo)
  }
}

// Atlas: region balance re-draws once after a repeat; the 30-day block holds.
{
  const first = draw({ randomizer: 'atlas', seed: 9, now: NOW })
  const region = first.meta.region
  let repeats = 0
  for (let seed = 0; seed < 500; seed++) {
    const r = draw({ randomizer: 'atlas', seed, now: NOW, history: [entry(first, 2)] })
    assert.notEqual((r.picks as AtlasPicks).iso, (first.picks as AtlasPicks).iso)
    if (r.meta.region === region) repeats++
  }
  // Without balancing a region repeats 1 in 5; one re-draw makes it 1 in 25.
  assert.ok(repeats < 500 / 10, `region repeated ${repeats} times in 500`)
  const pair = draw({ randomizer: 'atlas', seed: 4, now: NOW, pair: true })
  assert.ok(pair.reels.pair && (pair.picks as AtlasPicks).pairIso && (pair.picks as AtlasPicks).pairIso !== (pair.picks as AtlasPicks).iso)
  const pairAgain = draw({ randomizer: 'atlas', seed: 5, now: NOW, pair: true, history: [entry(pair, 3)] })
  assert.ok(pairAgain.rules.some((x) => x.tag === 'pair' && x.kind === 'warn'), 'second pair spin in a week warns')
}

// Epics: never the same tradition twice in a row; the philosophical quota; sequence mode.
{
  const first = draw({ randomizer: 'epics', seed: 2, now: NOW })
  for (let seed = 0; seed < 200; seed++) {
    const r = draw({ randomizer: 'epics', seed, now: NOW, history: [entry(first, 1)] })
    assert.notEqual(r.meta.tradition, first.meta.tradition)
  }
  const heroic = EPICS.epics.filter((e) => !isPhilosophical(e.types))
  const fakeHeroic = (i: number): SpinHistoryEntry => ({
    status: 'spun',
    primary: heroic[i]!.id,
    combo: `${heroic[i]!.id}|x`,
    meta: { tradition: heroic[i]!.tradition, types: heroic[i]!.types },
    picks: { epicId: heroic[i]!.id, episodeId: heroic[i]!.episodes[0]!.id, placeId: heroic[i]!.episodes[0]!.places[0]!.id, lens: 'Is it real' },
    createdAt: daysAgo(3 - i),
  })
  for (let seed = 0; seed < 200; seed++) {
    const r = draw({ randomizer: 'epics', seed, now: NOW, history: [fakeHeroic(0), fakeHeroic(1)] })
    assert.ok(isPhilosophical(r.meta.types), 'quota forces a philosophical or foundational epic')
  }
  const odyssey = EPICS.epics.find((e) => e.id === 'odyssey')!
  const route = epicRoute(odyssey)
  const start: SpinHistoryEntry = {
    status: 'spun',
    primary: 'odyssey',
    combo: 'odyssey|x',
    meta: { tradition: odyssey.tradition, types: odyssey.types },
    picks: { epicId: 'odyssey', episodeId: route[0]!.episodeId, placeId: route[0]!.place.id, lens: 'Is it real' },
    createdAt: daysAgo(1),
  }
  const next = draw({ randomizer: 'epics', seed: 1, now: NOW, history: [start], sequence: true })
  assert.equal((next.picks as EpicsPicks).placeId, route[1]!.place.id)
  assert.ok(next.subject.randomizer === 'epics' && next.subject.sequence)
}

// Footshorts: a synthetic news snapshot. Six Premier League sides (one with
// no news), four in the Champions League, and nothing in the rest.
const fx = (id: string, comp: string, home: FootshortsTeamNews | string, away: FootshortsTeamNews | string, d: number, done: boolean): FootshortsFixtureRef => ({
  id,
  competition: comp,
  kickoff: daysAgo(d),
  status: done ? 'finished' : 'scheduled',
  homeId: typeof home === 'string' ? `id-${home}` : home.id,
  awayId: typeof away === 'string' ? `id-${away}` : away.id,
  home: typeof home === 'string' ? home : home.name,
  away: typeof away === 'string' ? away : away.name,
  homeScore: done ? 2 : null,
  awayScore: done ? 1 : null,
})
const team = (slug: string, competitions: string[], heat: number, newsDaysAgo: number[]): FootshortsTeamNews => ({
  id: `id-${slug}`,
  slug,
  name: slug.replace(/(^|-)\w/g, (m) => m.replace('-', ' ').toUpperCase()),
  country: 'England',
  crestUrl: null,
  competitions,
  heat,
  articles: newsDaysAgo.length,
  headlines: newsDaysAgo.slice(0, 3).map((d) => ({ title: `${slug} news`, url: `https://example.com/${slug}/${d}`, publisher: 'BBC Sport', date: daysAgo(d).slice(0, 10) })),
  recent: [fx(`f-${slug}-1`, competitions[0]!, slug, 'other', 3, true)],
  upcoming: [fx(`f-${slug}-2`, competitions[0]!, 'other', slug, -4, false)],
})
const PL = ['arsenal', 'chelsea', 'liverpool', 'everton', 'fulham', 'brentford']
const NEWS: FootshortsNews = {
  asOf: NOW.toISOString(),
  windowDays: 14,
  competitions: FOOTSHORTS.competitions.map((c) => ({
    slug: c.slug,
    heat: c.slug === 'premier-league' ? 100 : c.slug === 'champions-league' ? 60 : 0,
    articles: c.slug === 'premier-league' ? 40 : 10,
    headlines: [],
    teams: c.slug === 'premier-league' ? 6 : c.slug === 'champions-league' ? 4 : 0,
  })),
  teams: PL.map((slug, i) =>
    team(slug, i < 4 ? ['premier-league', 'champions-league'] : ['premier-league'], slug === 'brentford' ? 0 : 90 - i * 15, slug === 'brentford' ? [] : [1, 2, 6]),
  ),
}
// Arsenal host Chelsea in the window: the head-to-head should find it.
NEWS.teams[0]!.upcoming = [fx('f-ars-che', 'premier-league', NEWS.teams[0]!, NEWS.teams[1]!, -5, false)]

assert.deepEqual(randomizersFor('footshorts'), ['footshorts'])
assert.deepEqual(randomizersFor('vizmaya-fyi'), ['desk', 'atlas', 'epics', 'ledger', 'ocw', 'landmark', 'hundred', 'evidence', 'frontier', 'curious'])
assert.deepEqual(normalizeLocks('footshorts', ['team', 'pair']), ['competition', 'team'])
assert.deepEqual(reelPool('footshorts', 'team', ['A', 'B']), ['A', 'B'])
assert.throws(() => draw({ randomizer: 'footshorts', seed: 1, now: NOW }), /news snapshot/)
{
  const a = draw({ randomizer: 'footshorts', seed: 7, now: NOW, news: NEWS })
  assert.deepEqual(a, draw({ randomizer: 'footshorts', seed: 7, now: NOW, news: NEWS }))
  for (const r of a.rules) assert.ok(!hasEmDash(r.text), r.text)
  const live = new Set(['premier-league', 'champions-league'])
  for (let seed = 0; seed < 200; seed++) {
    const r = draw({ randomizer: 'footshorts', seed, now: NOW, news: NEWS })
    const p = r.picks as FootshortsPicks
    assert.ok(live.has(p.competition), `only tournaments with fixtures: ${p.competition}`)
    const t = NEWS.teams.find((x) => x.slug === p.team)!
    assert.ok(t.competitions.includes(p.competition), 'the team plays in the tournament')
    assert.equal(r.primary, p.team)
    assert.ok(r.subject.randomizer === 'footshorts' && r.subject.fixtureIds.length > 0)
    // Brentford have no news: Matchday can never stand for them.
    if (p.team === 'brentford') assert.notEqual(p.fresh, 'Matchday')
  }
  // Locks keep the team and angle; the same tournament twice in a row is re-drawn once.
  for (let seed = 0; seed < 40; seed++) {
    const locked = draw({ randomizer: 'footshorts', seed, now: NOW, news: NEWS, prev: a, locks: ['team', 'angle'] })
    assert.equal((locked.picks as FootshortsPicks).team, (a.picks as FootshortsPicks).team)
    assert.equal((locked.picks as FootshortsPicks).angle, (a.picks as FootshortsPicks).angle)
  }
  let repeats = 0
  for (let seed = 0; seed < 400; seed++) {
    const r = draw({ randomizer: 'footshorts', seed, now: NOW, news: NEWS, history: [entry(a, 1)] })
    if (r.meta.competition === a.meta.competition) repeats++
    assert.notEqual(r.primary, a.primary === 'arsenal' ? '__' : a.primary, 'blocked inside 30 days unless heat forces it')
  }
  assert.ok(repeats < 400 * 0.75, `tournament repeated ${repeats} times in 400`)
}
{
  // Head-to-head: Arsenal's opponent is Chelsea, the side they meet in the window.
  const prev = draw({ randomizer: 'footshorts', seed: 1, now: NOW, news: NEWS })
  const ars = { picks: { ...(prev.picks as FootshortsPicks), competition: 'premier-league', team: 'arsenal' } }
  const h2h = draw({ randomizer: 'footshorts', seed: 3, now: NOW, news: NEWS, prev: ars, locks: ['team'], pair: true })
  assert.equal((h2h.picks as FootshortsPicks).opponent, 'chelsea')
  assert.ok(h2h.reels.pair && h2h.summary.includes(' v '))
  assert.ok(h2h.subject.randomizer === 'footshorts' && h2h.subject.fixtureIds[0] === 'f-ars-che')
  assert.ok(h2h.rules.some((x) => x.tag === 'pair' && x.kind === 'good'))
}
{
  // The snapshot's fixture lists: fixtures.status is stored lower case
  // (scheduled, live, finished, postponed, cancelled), so those are the
  // values that must land a fixture in recent / upcoming.
  const row = (id: string, status: string, hoursAgo: number) => ({ id, status, kickoff_at: new Date(NOW.getTime() - hoursAgo * 3600e3).toISOString() })
  const rows = [
    row('old', 'finished', 24 * 20),
    row('older', 'finished', 24 * 27),
    row('oldest', 'finished', 24 * 34),
    row('last', 'finished', 24 * 3),
    row('under-way', 'live', 1),
    row('stale', 'scheduled', 5),
    row('off', 'postponed', -24 * 2),
    row('scrapped', 'cancelled', -24 * 3),
    row('walkover', 'awarded', 24 * 10),
    row('later', 'scheduled', -24 * 11),
    row('next', 'scheduled', -24 * 4),
  ]
  const { recent, upcoming } = splitTeamFixtures(rows, NOW.getTime())
  assert.deepEqual(recent.map((f) => f.id), ['last', 'old', 'older'], 'the three newest finished fixtures, newest first')
  assert.deepEqual(upcoming.map((f) => f.id), ['under-way', 'next'], 'the next two still to be played, soonest first')
  assert.deepEqual(splitTeamFixtures([row('a', 'finished', 48), row('b', 'scheduled', -48)], NOW.getTime()), {
    recent: [row('a', 'finished', 48)],
    upcoming: [row('b', 'scheduled', -48)],
  })
  assert.deepEqual(splitTeamFixtures([], NOW.getTime()), { recent: [], upcoming: [] })
}

// VizNBA: all 30 franchises, the Celtics and Knicks busy and meeting in the
// window, the Jazz with no news at all.
const game = (id: string, away: string, home: string, d: number): ViznbaGameRef => {
  const done = d > 0
  const name = (t: string) => VIZNBA.teams.find((x) => x.id === t)?.name ?? t
  return {
    id,
    date: daysAgo(d),
    state: done ? 'post' : 'pre',
    season: 'Regular Season',
    homeId: home,
    awayId: away,
    home: name(home),
    away: name(away),
    homeScore: done ? 108 : null,
    awayScore: done ? 112 : null,
  }
}
const NBA: ViznbaNews = {
  asOf: NOW.toISOString(),
  windowDays: 14,
  conferences: [
    { slug: 'east', heat: 100, articles: 30, headlines: [] },
    { slug: 'west', heat: 70, articles: 20, headlines: [] },
  ],
  teams: VIZNBA.teams.map((t, i) => {
    const heat = t.id === 'utah' ? 0 : t.id === 'bos' || t.id === 'ny' ? 95 : 20 + (i % 5) * 10
    const news = t.id === 'utah' ? [] : [1, 4, 9]
    return {
      id: t.id,
      espnId: t.espn_id,
      abbreviation: t.abbreviation,
      name: t.name,
      conference: t.conference,
      division: t.division,
      logoUrl: null,
      color: t.color,
      heat,
      articles: news.length,
      headlines: news.map((d) => ({ title: `${t.name} news`, url: `https://example.com/${t.id}/${d}`, publisher: 'ESPN', date: daysAgo(d).slice(0, 10), topic: 'game' })),
      people: [],
      recent: [game(`g-${t.id}-1`, t.id, 'other', 2)],
      upcoming: [game(`g-${t.id}-2`, 'other', t.id, -2)],
    }
  }),
  schedule: { ok: true, games: 60, error: null },
}
// The Celtics visit the Knicks in the window: the head-to-head should find it.
NBA.teams.find((t) => t.id === 'bos')!.upcoming = [game('g-bos-ny', 'bos', 'ny', -3)]

assert.equal(VIZNBA.teams.length, 30)
assert.equal(new Set(VIZNBA.teams.map((t) => t.id)).size, 30)
for (const c of VIZNBA.conferences) assert.equal(VIZNBA.teams.filter((t) => t.conference === c.slug).length, 15)
assert.deepEqual(randomizersFor('viznba'), ['viznba'])
assert.deepEqual(normalizeLocks('viznba', ['team', 'pair']), ['conference', 'team'])
assert.equal(reelPool('viznba', 'team').length, 30)
assert.throws(() => draw({ randomizer: 'viznba', seed: 1, now: NOW }), /news snapshot/)
assert.equal(gameSummary(game('g', 'bos', 'ny', 2)), `Boston Celtics 112 @ New York Knicks 108 · ${daysAgo(2).slice(0, 10)} · Regular Season, final`)
{
  const a = draw({ randomizer: 'viznba', seed: 7, now: NOW, nbaNews: NBA })
  assert.deepEqual(a, draw({ randomizer: 'viznba', seed: 7, now: NOW, nbaNews: NBA }))
  for (const r of a.rules) assert.ok(!hasEmDash(r.text), r.text)
  for (let seed = 0; seed < 200; seed++) {
    const r = draw({ randomizer: 'viznba', seed, now: NOW, nbaNews: NBA })
    const p = r.picks as ViznbaPicks
    const t = NBA.teams.find((x) => x.id === p.team)!
    assert.equal(t.conference, p.conference, 'the team plays in the conference')
    assert.equal(r.primary, p.team)
    assert.ok(r.subject.randomizer === 'viznba' && r.subject.gameIds.length > 0)
    // The Jazz have no news: Last night can never stand for them.
    if (p.team === 'utah') assert.notEqual(p.fresh, 'Last night')
  }
  for (let seed = 0; seed < 40; seed++) {
    const locked = draw({ randomizer: 'viznba', seed, now: NOW, nbaNews: NBA, prev: a, locks: ['team', 'angle'] })
    assert.equal((locked.picks as ViznbaPicks).team, (a.picks as ViznbaPicks).team)
    assert.equal((locked.picks as ViznbaPicks).angle, (a.picks as ViznbaPicks).angle)
  }
  let repeats = 0
  for (let seed = 0; seed < 400; seed++) {
    const r = draw({ randomizer: 'viznba', seed, now: NOW, nbaNews: NBA, history: [entry(a, 1)] })
    if (r.meta.conference === a.meta.conference) repeats++
    if (NBA.teams.find((x) => x.id === a.primary)!.heat < DRAW_RULES.heatExempt) assert.notEqual(r.primary, a.primary, 'blocked inside 30 days')
  }
  assert.ok(repeats < 400 * 0.5, `conference repeated ${repeats} times in 400`)
  // A failed schedule read is said, and the spin carries no games.
  const noSchedule = { ...NBA, schedule: { ok: false, games: 0, error: 'HTTP 503' }, teams: NBA.teams.map((t) => ({ ...t, recent: [], upcoming: [] })) }
  const quiet = draw({ randomizer: 'viznba', seed: 5, now: NOW, nbaNews: noSchedule })
  assert.ok(quiet.rules.some((x) => x.tag === 'schedule' && x.kind === 'warn'))
  assert.ok(quiet.subject.randomizer === 'viznba' && quiet.subject.gameIds.length === 0)
}
{
  // Head-to-head: the Celtics' opponent is the Knicks, the team they play in the window.
  const prev = draw({ randomizer: 'viznba', seed: 1, now: NOW, nbaNews: NBA })
  const bos = { picks: { ...(prev.picks as ViznbaPicks), conference: 'east' as const, team: 'bos' } }
  const h2h = draw({ randomizer: 'viznba', seed: 3, now: NOW, nbaNews: NBA, prev: bos, locks: ['team'], pair: true })
  assert.equal((h2h.picks as ViznbaPicks).opponent, 'ny')
  assert.ok(h2h.reels.pair && h2h.summary.includes(' v '))
  assert.ok(h2h.subject.randomizer === 'viznba' && h2h.subject.gameIds[0] === 'g-bos-ny')
  assert.ok(h2h.rules.some((x) => x.tag === 'pair' && x.kind === 'good'))
}


// OCW Desk: the committed taxonomy, then a synthetic pool (no network).
assert.equal(OCW.fields.length, 11)
assert.ok(OCW.topics.length >= 90)
assert.equal(new Set(OCW.topics.map((t) => t.id)).size, OCW.topics.length)
for (const t of OCW.topics) assert.ok(OCW.fields.some((f) => f.id === t.field), t.name)
for (const f of OCW.fields) assert.ok(OCW.topics.some((t) => t.field === f.id), `${f.name}: no topics`)
assert.deepEqual(OCW.kinds.map((k) => k.name), ['Lecture Notes'], 'the OCW Desk draws lecture notes only, for now')
assert.equal(OCW.lenses.length, 7)
for (const l of OCW.lenses) assert.ok(OCW_LENS_METRICS[l.name]?.length === 3, `${l.name}: no chart metrics`)
for (const t of OCW.topics) for (const k of OCW.kinds) assert.equal(typeof t.files[k.name], 'number', `${t.name}: no count for ${k.name}`)
/** A dataset with several kinds, for the rules that need a choice (the hands-on quota, a kind the topic lacks). */
const OCW_KINDS = {
  ...OCW,
  kinds: [
    { name: 'Lecture Notes', hands_on: false, description: 'notes' },
    { name: 'Readings', hands_on: false, description: 'readings' },
    { name: 'Problem Sets', hands_on: true, description: 'problems' },
    { name: 'Exams', hands_on: true, description: 'exams' },
  ],
  topics: OCW.topics.map((t, i) => ({
    ...t,
    files: { 'Lecture Notes': t.files['Lecture Notes']!, Readings: i % 3 ? 40 : 0, 'Problem Sets': i % 2 ? 25 : 0, Exams: i % 5 ? 10 : 0 },
  })),
}
assert.ok(OCW.topics.some((t) => OCW.kinds.every((k) => t.files[k.name] === 0)), 'the taxonomy records topics with no files')
{
  // The plan never lands on a topic without files, nor on a kind the topic has none of.
  for (let seed = 0; seed < 300; seed++) {
    const plan = planOcw({ randomizer: 'ocw', seed, now: NOW })
    assert.ok(plan.topic.files[plan.kind.name]! > 0, `${plan.topic.name} has no ${plan.kind.name}`)
  }
  // With several kinds (a synthetic dataset): a kind the topic has none of is never planned, and a topic
  // with only reading kinds yields the quota.
  const D = { ocw: OCW_KINDS }
  for (let seed = 0; seed < 300; seed++) {
    const plan = planOcw({ randomizer: 'ocw', seed, now: NOW, datasets: D })
    assert.ok(plan.topic.files[plan.kind.name]! > 0, `${plan.topic.name} has no ${plan.kind.name}`)
  }
  const readingOnly = OCW_KINDS.topics.find((t) => t.files['Lecture Notes']! > 0 && t.files['Problem Sets'] === 0 && t.files.Exams === 0)!
  const prev = { picks: { field: readingOnly.field, topic: readingOnly.id, kind: 'Lecture Notes', lens: 'The one idea', courseId: 1, fileId: 1 } }
  const past = (d: number): SpinHistoryEntry => ({ status: 'spun', primary: 'x', combo: 'x', meta: { kind: 'Readings', topic: 0, field: 0 }, picks: prev.picks, createdAt: daysAgo(d) })
  const plan = planOcw({ randomizer: 'ocw', seed: 5, now: NOW, prev, locks: ['topic'], history: [past(2), past(1)], datasets: D })
  assert.equal(plan.topic.id, readingOnly.id)
  assert.ok(!plan.kind.hands_on && plan.topic.files[plan.kind.name]! > 0)
}
assert.ok(isHandsOn('Problem Sets', OCW_KINDS) && !isHandsOn('Lecture Notes') && !isHandsOn(undefined))
assert.deepEqual(normalizeLocks('ocw', ['resource']), ['field', 'topic', 'course', 'resource'])
assert.deepEqual(normalizeLocks('ocw', ['course', 'lens']), ['field', 'topic', 'course', 'lens'])
assert.equal(reelPool('ocw', 'field').length, 11)
assert.deepEqual(reelPool('ocw', 'course', ['A', 'B']), ['A', 'B'])
assert.throws(() => draw({ randomizer: 'ocw', seed: 1, now: NOW }), /pool/)

/** A pool page for a plan: `n` files spread over `courses` courses, every file of the plan's kind. */
const ocwFile = (i: number, course: number, kind: string, courseTitle = `Course ${course}`): OcwFile => ({
  id: 1000 + i,
  key: `courses/c-${course}/resources/f-${String(i).padStart(3, '0')}/`,
  url: `https://ocw.mit.edu/courses/c-${course}/resources/f-${i}/`,
  title: `File ${i}`,
  contentType: 'pdf',
  fileType: 'application/pdf',
  kinds: [kind],
  youtubeId: null,
  courseId: course,
  courseReadableId: `${course}.000+fall_2020`,
  courseTitle,
  courseSlug: `courses/c-${course}`,
  courseNumber: `${course}.000`,
  departments: ['Physics'],
  year: 2020,
  semester: 'Fall',
})
const poolFor = (plan: OcwPlan, n = 30, courses = 6): OcwPool => ({
  asOf: NOW.toISOString(),
  query: plan.query,
  count: plan.query.courseId === null ? 3862 : n,
  offset: plan.query.courseId === null ? Math.floor(plan.u * 3862) : 0,
  files: [...Array(n).keys()].map((i) => ocwFile(i, plan.query.courseId ?? 1 + (i % courses), plan.query.kind)),
})
const spinOcw = (input: Omit<Parameters<typeof draw>[0], 'randomizer' | 'ocwPool'>, n?: number, courses?: number) => {
  const plan = planOcw({ ...input, randomizer: 'ocw' })
  return draw({ ...input, randomizer: 'ocw', ocwPool: poolFor(plan, n, courses) })
}
{
  // The plan is deterministic, and the draw reproduces it from the same seed.
  const plan = planOcw({ randomizer: 'ocw', seed: 7, now: NOW })
  assert.deepEqual(plan, planOcw({ randomizer: 'ocw', seed: 7, now: NOW }))
  assert.equal(plan.topic.field, plan.field.id)
  assert.ok(plan.u >= 0 && plan.u < 1)
  assert.deepEqual(plan.query, { topic: plan.topic.name, kind: plan.kind.name, courseId: null })
  const a = draw({ randomizer: 'ocw', seed: 7, now: NOW, ocwPool: poolFor(plan) })
  assert.deepEqual(a, draw({ randomizer: 'ocw', seed: 7, now: NOW, ocwPool: poolFor(plan) }))
  const p = a.picks as OcwPicks
  assert.equal(p.field, plan.field.id)
  assert.equal(p.topic, plan.topic.id)
  assert.equal(p.kind, plan.kind.name)
  assert.equal(p.lens, plan.lens.name)
  assert.ok(a.subject.randomizer === 'ocw' && a.subject.file.id === p.fileId && a.subject.course.id === p.courseId)
  assert.ok(a.subject.randomizer === 'ocw' && a.subject.siblings.every((f) => f.courseId === p.courseId && f.id !== p.fileId))
  assert.ok(a.subject.randomizer === 'ocw' && a.subject.pool.count === 3862 && a.subject.pool.pageSize === 30)
  assert.equal(a.primary, a.subject.randomizer === 'ocw' ? a.subject.file.courseReadableId : '')
  assert.ok(a.reels.course && a.reels.resource && a.reels.lens && !a.reels.kind, 'no kind reel while the dataset holds one kind')
  assert.ok(a.rules.some((r) => r.tag === 'pool') && a.rules.some((r) => r.tag === 'licence'))
  for (const r of a.rules) assert.ok(!hasEmDash(r.text), r.text)
  // A pool for another query is refused, so a stale or wrong fetch can never be drawn from.
  const other = planOcw({ randomizer: 'ocw', seed: 8, now: NOW })
  assert.notDeepEqual(other.query, plan.query)
  assert.throws(() => draw({ randomizer: 'ocw', seed: 7, now: NOW, ocwPool: poolFor(other) }), /not the one the plan asked for/)
  // A page with none of the kind is said.
  assert.throws(() => draw({ randomizer: 'ocw', seed: 7, now: NOW, ocwPool: { ...poolFor(plan), files: [] } }), /No .* files on OCW/)
  assert.equal(ocwCourseLabel(a.subject.randomizer === 'ocw' ? a.subject.course : { number: '', title: '', semester: null, year: null }).endsWith('(Fall 2020)'), true)
  assert.ok(ocwCreditLine(a.subject as { course: OcwFile extends never ? never : any }).includes('CC BY-NC-SA 4.0'))
}
{
  // Locks: field, topic, kind and lens keep their values; a course lock narrows the pool to the course; a resource lock keeps the file.
  const first = spinOcw({ seed: 3, now: NOW })
  const fp = first.picks as OcwPicks
  for (let seed = 10; seed < 40; seed++) {
    const kept = spinOcw({ seed, now: NOW, prev: first, locks: ['topic', 'lens'] })
    const kp = kept.picks as OcwPicks
    assert.equal(kp.field, fp.field)
    assert.equal(kp.topic, fp.topic)
    assert.equal(kp.kind, fp.kind)
    assert.equal(kp.lens, fp.lens)
    const plan = planOcw({ randomizer: 'ocw', seed, now: NOW, prev: first, locks: ['course'] })
    assert.equal(plan.query.courseId, fp.courseId)
    assert.equal(plan.keepFile, null)
    const course = draw({ randomizer: 'ocw', seed, now: NOW, prev: first, locks: ['course'], ocwPool: poolFor(plan, 12) })
    assert.equal((course.picks as OcwPicks).courseId, fp.courseId)
    const res = planOcw({ randomizer: 'ocw', seed, now: NOW, prev: first, locks: ['resource'] })
    assert.equal(res.keepFile, fp.fileId)
    const pool = poolFor(res, 12)
    pool.files.push(ocwFile(fp.fileId - 1000, fp.courseId, res.query.kind))
    const same = draw({ randomizer: 'ocw', seed, now: NOW, prev: first, locks: ['resource'], ocwPool: pool })
    assert.equal((same.picks as OcwPicks).fileId, fp.fileId)
  }
}
{
  // Balancing: the field is re-drawn once after a repeat; a topic spun in the last 30 days is left out; two reading spins force a hands-on kind.
  const first = spinOcw({ seed: 2, now: NOW })
  let sameField = 0
  const stockedIn = (field: number) => OCW.topics.filter((t) => t.field === field && OCW.kinds.some((k) => t.files[k.name]! > 0)).length
  for (let seed = 0; seed < 400; seed++) {
    const plan = planOcw({ randomizer: 'ocw', seed, now: NOW, history: [entry(first, 1)] })
    if (plan.field.id === first.meta.field) sameField++
    // The topic block holds unless the field has only that one topic with files (then it lifts, and says so).
    if (plan.field.id === first.meta.field && stockedIn(plan.field.id) > 1) assert.notEqual(plan.topic.id, first.meta.topic, 'topic blocked for 30 days')
  }
  // Without the re-draw a field repeats 1 in 11; one re-draw makes it about 1 in 121.
  assert.ok(sameField < 400 / 30, `field repeated ${sameField} times in 400`)
  const reading = (d: number): SpinHistoryEntry => ({
    status: 'spun',
    primary: `9.000+fall_2020`,
    combo: `x|Lecture Notes|9.000+fall_2020|y`,
    meta: { field: OCW.fields[0]!.id, topic: OCW.topics[0]!.id, kind: 'Lecture Notes' },
    picks: { field: OCW.fields[0]!.id, topic: OCW.topics[0]!.id, kind: 'Lecture Notes', lens: 'The one idea', courseId: 9, fileId: 9 },
    createdAt: daysAgo(d),
  })
  for (let seed = 0; seed < 100; seed++) {
    const plan = planOcw({ randomizer: 'ocw', seed, now: NOW, history: [reading(2), reading(1)], datasets: { ocw: OCW_KINDS } })
    const canHandsOn = OCW_KINDS.kinds.some((k) => k.hands_on && plan.topic.files[k.name]! > 0)
    assert.ok(plan.kind.hands_on || !canHandsOn, `quota forces a hands-on kind, got ${plan.kind.name} for ${plan.topic.name}`)
  }
  // With one kind in the dataset, every plan is that kind and the quota never fires.
  for (let seed = 0; seed < 50; seed++) {
    const plan = planOcw({ randomizer: 'ocw', seed, now: NOW, history: [reading(2), reading(1)] })
    assert.equal(plan.kind.name, 'Lecture Notes')
  }
}
{
  // The 30-day block on courses, and the 90-day block on the combination.
  const first = spinOcw({ seed: 5, now: NOW })
  const fp = first.picks as OcwPicks
  for (let seed = 0; seed < 100; seed++) {
    const plan = planOcw({ randomizer: 'ocw', seed, now: NOW, prev: first, locks: ['topic'], history: [entry(first, 3)] })
    const r = draw({ randomizer: 'ocw', seed, now: NOW, prev: first, locks: ['topic'], history: [entry(first, 3)], ocwPool: poolFor(plan) })
    assert.notEqual((r.picks as OcwPicks).courseId, fp.courseId, 'a course spun in the last 30 days is left out')
    assert.ok(r.rules.some((x) => x.tag === '30 days' && x.kind === 'block'))
  }
  // Every course on the page spun this month: the block lifts, and says so.
  const plan = planOcw({ randomizer: 'ocw', seed: 6, now: NOW, prev: first, locks: ['topic'], history: [entry(first, 3)] })
  const onlyThatCourse = { ...poolFor(plan, 10), files: [...Array(10).keys()].map((i) => ocwFile(i, fp.courseId, plan.query.kind)) }
  const lifted = draw({ randomizer: 'ocw', seed: 6, now: NOW, prev: first, locks: ['topic'], history: [entry(first, 3)], ocwPool: onlyThatCourse })
  assert.ok(lifted.rules.some((x) => x.tag === '30 days' && x.kind === 'warn'))
  // The combination is blocked for 90 days: with the course locked, the lens changes.
  for (let seed = 0; seed < 60; seed++) {
    const p2 = planOcw({ randomizer: 'ocw', seed, now: NOW, prev: first, locks: ['course'], history: [entry(first, 40)] })
    const r = draw({ randomizer: 'ocw', seed, now: NOW, prev: first, locks: ['course'], history: [entry(first, 40)], ocwPool: poolFor(p2, 8) })
    assert.notEqual(r.combo, first.combo)
    assert.equal((r.picks as OcwPicks).courseId, fp.courseId)
  }
}
{
  // Sequence mode: the next file of the course in key order; past the end, the first not yet spun; a full course warns.
  const first = spinOcw({ seed: 9, now: NOW })
  const fp = first.picks as OcwPicks
  const plan = planOcw({ randomizer: 'ocw', seed: 1, now: NOW, history: [entry(first, 1)], sequence: true })
  assert.deepEqual(plan.query, { topic: plan.topic.name, kind: fp.kind, courseId: fp.courseId })
  assert.equal(plan.afterFile, fp.fileId)
  const course = poolFor(plan, 5)
  const sorted = [...course.files].sort((a, b) => a.key.localeCompare(b.key))
  course.files.push(ocwFile(fp.fileId - 1000, fp.courseId, fp.kind))
  const prevKey = course.files[course.files.length - 1]!.key
  const next = draw({ randomizer: 'ocw', seed: 1, now: NOW, history: [entry(first, 1)], sequence: true, ocwPool: course })
  const expected = [...course.files].sort((a, b) => a.key.localeCompare(b.key)).find((f) => f.key > prevKey) ?? sorted[0]!
  assert.equal((next.picks as OcwPicks).fileId, expected.id)
  assert.ok(next.subject.randomizer === 'ocw' && next.subject.sequence)
  assert.ok(next.rules.some((x) => x.tag === 'sequence' && x.kind === 'good'))
  // A full course: every file spun, the last in key order most recently.
  const byKey = [...course.files].sort((a, b) => a.key.localeCompare(b.key))
  const all = byKey.map((f, i) => ({ ...entry(next, byKey.length - i), primary: f.courseReadableId, picks: { ...(next.picks as OcwPicks), fileId: f.id } }))
  const done = draw({ randomizer: 'ocw', seed: 1, now: NOW, history: all, sequence: true, ocwPool: course })
  assert.ok(done.rules.some((x) => x.tag === 'sequence' && x.kind === 'warn'))
  // No OCW spin to continue from: a fresh draw.
  const fresh = planOcw({ randomizer: 'ocw', seed: 1, now: NOW, sequence: true })
  assert.equal(fresh.afterFile, null)
  assert.equal(fresh.query.courseId, null)
}

// OCW pool: the hit mapping, the page offset, the enrichment and the loader on a fake API.
{
  const hit: OcwHit = {
    id: 8525629,
    key: 'courses/2-61-internal-combustion-engines-spring-2017/resources/mit2_61s17_ps6/',
    url: 'https://ocw.mit.edu/courses/2-61-internal-combustion-engines-spring-2017/resources/mit2_61s17_ps6/',
    title: 'Internal Combustion Engines, Problem set 6',
    content_type: 'pdf',
    file_type: 'application/pdf',
    content_feature_type: ['Problem Sets'],
    resource_id: '3661',
    resource_readable_id: '2.61+spring_2017',
    run_title: 'Internal Combustion Engines',
    run_slug: 'courses/2-61-internal-combustion-engines-spring-2017',
    course_number: ['2.61'],
    departments: [{ name: 'Mechanical Engineering' }],
    year: 2017,
    semester: 'Spring',
  }
  const f = ocwFileFromHit(hit)!
  assert.equal(f.courseId, 3661)
  assert.equal(f.courseNumber, '2.61')
  assert.equal(f.courseSlug, 'courses/2-61-internal-combustion-engines-spring-2017')
  assert.deepEqual(f.departments, ['Mechanical Engineering'])
  assert.deepEqual(f.kinds, ['Problem Sets'])
  // A bare file name title and a missing course number fall back to the key and the readable id.
  const bare = ocwFileFromHit({ ...hit, title: '', content_title: 'lec15.pdf', course_number: null, run_title: null })!
  assert.equal(bare.title, 'lec15.pdf')
  assert.equal(bare.courseNumber, '2.61')
  assert.equal(bare.courseTitle, '2.61')
  assert.equal(ocwFileFromHit({ ...hit, resource_id: null }), null)
  assert.equal(ocwFileFromHit({ ...hit, key: null }), null)

  assert.equal(ocwPageOffset(0, 3862), 0)
  assert.equal(ocwPageOffset(1, 3862), 3832, 'the last page still fits')
  assert.equal(ocwPageOffset(0.5, 10), 0, 'fewer files than a page: the page starts at 0')
  assert.equal(ocwPageOffset(1, 50000), 10000 - DRAW_RULES.ocwPageSize, 'the search cap holds')
  for (let i = 0; i < 100; i++) {
    const o = ocwPageOffset(i / 100, 3862)
    assert.ok(o >= 0 && o + DRAW_RULES.ocwPageSize <= 3862)
  }

  const course = enrichedOcwCourse(
    { id: 3661, readableId: '2.61+spring_2017', number: '2.61', title: 'x', url: 'u', slug: 's', departments: [], year: 2017, semester: 'Spring', instructors: [], level: [], courseFeatures: [] },
    { id: 3661, title: 'Internal Combustion Engines', url: 'https://ocw.mit.edu/courses/2-61/', course_feature: ['Problem Sets'], runs: [{ instructors: [{ full_name: 'Prof. Wai Cheng' }, { first_name: 'A', last_name: 'B' }], level: [{ name: 'Graduate' }] }] },
  )
  assert.deepEqual(course.instructors, ['Prof. Wai Cheng', 'A B'])
  assert.deepEqual(course.level, ['Graduate'])
  assert.equal(course.title, 'Internal Combustion Engines')

  // The loader: a topic page needs the count then the page at the plan's offset; a course pool pages the course's files.
  // (The file runs as CommonJS, so the async part is collected and awaited at the end.)
  const calls: string[] = []
  const fakeFetch = (async (url: string | URL | Request) => {
    const u = String(url)
    calls.push(u)
    const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })
    if (u.includes('/content_file_search/') && u.includes('limit=0')) return json({ count: 3862, results: [] })
    if (u.includes('/content_file_search/')) {
      const offset = Number(new URL(u).searchParams.get('offset'))
      return json({ count: 3862, results: [...Array(30).keys()].map((i) => ({ ...hit, id: offset + i, key: `${hit.key}${i}/` }))})
    }
    if (u.includes('/learning_resources/3661/contentfiles/')) {
      const offset = Number(new URL(u).searchParams.get('offset'))
      const n = Math.max(0, Math.min(100, 130 - offset))
      return json({ count: 130, results: [...Array(n).keys()].map((i) => ({ ...hit, id: 50000 + offset + i, key: `${hit.key}${offset + i}/` })) })
    }
    return new Response('nope', { status: 404 })
  }) as typeof fetch
  const plan = planOcw({ randomizer: 'ocw', seed: 7, now: NOW })
  pending.push(
    (async () => {
      const pool = await loadOcwPool({ ...plan, query: { ...plan.query, kind: 'Problem Sets' } }, { now: NOW, fetch: fakeFetch })
      assert.equal(pool.count, 3862)
      assert.equal(pool.offset, ocwPageOffset(plan.u, 3862))
      assert.equal(pool.files.length, 30)
      assert.equal(calls.length, 2)
      assert.ok(calls[0]!.includes(`topic=${encodeURIComponent(plan.topic.name)}`) && calls[0]!.includes('platform=ocw'))
      assert.ok(calls[1]!.includes(`offset=${pool.offset}`) && calls[1]!.includes(`limit=${DRAW_RULES.ocwPageSize}`))
      calls.length = 0
      const inCourse = await loadOcwPool({ ...plan, query: { topic: plan.topic.name, kind: 'Problem Sets', courseId: 3661 } }, { now: NOW, fetch: fakeFetch })
      assert.equal(inCourse.count, 130)
      assert.equal(inCourse.files.length, 130)
      assert.equal(calls.length, 2)
      await assert.rejects(loadOcwPool({ ...plan, query: { topic: plan.topic.name, kind: 'Problem Sets', courseId: 1 } }, { fetch: fakeFetch }), /HTTP 404/)
    })(),
  )
}

// Landmark Desk: the committed taxonomy, then synthetic awards and works (no network).
assert.equal(LANDMARK.fields.length, 11)
assert.equal(LANDMARK.eras.length, 5)
assert.ok(LANDMARK.prizes.length >= 40)
assert.equal(new Set(LANDMARK.prizes.map((p) => p.id)).size, LANDMARK.prizes.length)
for (const p of LANDMARK.prizes) {
  assert.ok(LANDMARK.fields.some((f) => f.id === p.field), p.id)
  assert.ok(landmarkStocked(p), `${p.id}: no awards in any era`)
  for (const e of LANDMARK.eras) assert.equal(typeof p.awards[e.id], 'number', `${p.id}: no count for ${e.id}`)
  // The Nobels are work-level through their scientific background documents; Literature rewards a body of writing and is not.
  if (p.source.kind === 'nobel') assert.ok(p.work_level === !isLiterary(p) && /^Q\d+$/.test(p.source.item), p.id)
  else assert.ok(/^Q\d+$/.test(p.source.item), p.id)
}
for (const f of LANDMARK.fields) assert.ok(LANDMARK.prizes.some((p) => p.field === f.id), `${f.name}: no prizes`)
assert.ok(LANDMARK.prizes.filter((p) => p.work_level).length >= 5, 'the work-level prizes: the Nobels, the Gödel Prize, the book prizes')
assert.ok(isWorkLevel('godel') && isWorkLevel('nobel-physics') && !isWorkLevel('abel') && !isWorkLevel(undefined))
assert.equal(LANDMARK.lenses.length, 12)
for (const l of LANDMARK.lenses) assert.ok(LANDMARK_LENS_METRICS[l.name]?.length === 3, `${l.name}: no chart metrics`)
// Literature: the Nobel Prize in Literature, its presentation speech as the account, its own lenses plus the shared ELI5 one.
const literature = LANDMARK.prizes.find((p) => p.id === 'nobel-literature')!
assert.ok(literature && literature.field === 'literature' && isLiterary(literature) && !isWorkLevel(literature) && literature.works === 'body')
assert.ok(literature.source.kind === 'nobel' && literature.source.category === 'lit' && literature.source.background === 'ceremony-speech')
assert.ok(literature.awards.founding! > 30 && literature.awards.recent! > 10, 'the Literature laureates are counted per era')
assert.deepEqual(landmarkLenses('literature').map((l) => l.name), ["Explain like I'm 5", "The Academy's words", 'The work in numbers', 'Where to start', 'The world of the book', 'The other nominees'])
assert.deepEqual(landmarkLenses('physics').map((l) => l.name), ['Why it won', 'One figure', 'What it replaced', 'Read it today', 'Citation trail', 'Missing names', "Explain like I'm 5"])
for (const f of LANDMARK.fields) assert.ok(landmarkLenses(f.id).length >= 5, `${f.name}: too few lenses`)
assert.equal(landmarkBackgroundLabel(literature), 'presentation speech')
assert.equal(landmarkBackgroundLabel(LANDMARK.prizes.find((p) => p.id === 'nobel-physics')!), 'scientific background document')
assert.ok(landmarkLicenceNote(literature).includes('in copyright'))
assert.deepEqual(normalizeLocks('landmark', ['work']), ['field', 'prize', 'era', 'laureate', 'work'])
assert.deepEqual(normalizeLocks('landmark', ['era', 'lens']), ['field', 'prize', 'era', 'lens'])
assert.equal(reelPool('landmark', 'field').length, 11)
assert.deepEqual(reelPool('landmark', 'laureate', ['A', 'B']), ['A', 'B'])
assert.throws(() => draw({ randomizer: 'landmark', seed: 1, now: NOW }), /pool/)

/** An award of a prize in a year, for a synthetic pool. */
const lmAward = (prize: string, year: number, i: number, extra: Partial<LandmarkAward> = {}): LandmarkAward => ({
  prize,
  year,
  laureateId: `wd:Q${year}${i}`,
  name: `Laureate ${year}-${i}`,
  wikidata: `Q${year}${i}`,
  nobelId: null,
  motivation: `for work ${year}-${i}`,
  share: null,
  coLaureates: [],
  namedWorks: [],
  url: `https://www.wikidata.org/wiki/Q${year}${i}`,
  links: {},
  orcid: null,
  openalexId: null,
  openLibraryId: null,
  ...extra,
})
/** The awards of a plan's prize and era: two laureates a year, every third year. */
const lmAwardsFor = (plan: LandmarkPlan): LandmarkAward[] => {
  const out: LandmarkAward[] = []
  const to = Math.min(plan.era.to, 2026)
  for (let y = Math.max(plan.era.from, plan.prize.since); y <= to; y += 3) for (let i = 1; i <= 2; i++) out.push(lmAward(plan.prize.id, y, i))
  for (const a of out) a.coLaureates = out.filter((b) => b.year === a.year && b !== a).map((b) => b.name)
  return out
}
const lmWork = (id: string, basis: LandmarkWork['basis'], extra: Partial<LandmarkWork> = {}): LandmarkWork => ({
  id,
  title: `Work ${id}`,
  year: 1999,
  doi: `10.1000/${id}`,
  url: `https://doi.org/10.1000/${id}`,
  oaUrl: null,
  oaStatus: 'closed',
  venue: 'Journal',
  authors: ['A'],
  citedBy: 100,
  fwci: 2,
  topOnePercent: false,
  countsByYear: [{ year: 2020, citations: 5 }],
  type: 'article',
  retracted: false,
  basis,
  representative: basis !== 'citation',
  ...extra,
})
const lmPoolFor = (plan: LandmarkPlan, awards: LandmarkAward[], works: LandmarkWork[] = [lmWork('w1', 'top-cited'), lmWork('w2', 'top-cited', { oaUrl: 'https://x/pdf', oaStatus: 'green' })]): LandmarkPool => ({
  asOf: NOW.toISOString(),
  query: plan.query,
  awards,
  works: plan.award ? { laureateId: plan.award.laureateId, items: works, sources: { wikidata: 'ok', openalex: 'ok', openlibrary: 'skipped', unpaywall: 'no email', errors: [], notes: [] } } : null,
})
const spinLandmark = (input: Omit<Parameters<typeof draw>[0], 'randomizer' | 'landmarkPool'>, works?: LandmarkWork[]) => {
  const first = planLandmark({ ...input, randomizer: 'landmark' })
  const awards = lmAwardsFor(first)
  const plan = planLandmark({ ...input, randomizer: 'landmark' }, awards)
  return draw({ ...input, randomizer: 'landmark', landmarkPool: lmPoolFor(plan, awards, works) })
}
{
  // The plan is deterministic in both stages, and the draw reproduces it from the same seed.
  const plan = planLandmark({ randomizer: 'landmark', seed: 7, now: NOW })
  assert.deepEqual(plan, planLandmark({ randomizer: 'landmark', seed: 7, now: NOW }))
  assert.equal(plan.award, null)
  assert.equal(plan.prize.field, plan.field.id)
  assert.ok(landmarkStocked(plan.prize, plan.era.id), 'the plan only asks for a stocked prize and era')
  assert.deepEqual(plan.query, { prize: plan.prize.id, era: plan.era.id })
  const awards = lmAwardsFor(plan)
  const planned = planLandmark({ randomizer: 'landmark', seed: 7, now: NOW }, awards)
  assert.deepEqual({ ...planned, award: null }, plan, 'the second pass repeats the first')
  assert.ok(planned.award && awards.includes(planned.award))
  const a = draw({ randomizer: 'landmark', seed: 7, now: NOW, landmarkPool: lmPoolFor(planned, awards) })
  assert.deepEqual(a, draw({ randomizer: 'landmark', seed: 7, now: NOW, landmarkPool: lmPoolFor(planned, awards) }))
  const p = a.picks as LandmarkPicks
  assert.equal(p.prize, plan.prize.id)
  assert.equal(p.era, plan.era.id)
  assert.equal(p.lens, plan.lens.name)
  assert.equal(p.laureateId, planned.award!.laureateId)
  assert.equal(a.primary, p.laureateId)
  assert.ok(a.subject.randomizer === 'landmark' && a.subject.award.laureateId === p.laureateId && a.subject.work?.id === p.workId)
  assert.ok(a.subject.randomizer === 'landmark' && a.subject.related.length === 1 && a.subject.pool.count === awards.length)
  assert.ok(a.reels.field && a.reels.prize && a.reels.era && a.reels.laureate && a.reels.work && a.reels.lens)
  assert.ok(a.rules.some((r) => r.tag === 'pool') && a.rules.some((r) => r.tag === 'licence') && a.rules.some((r) => r.tag === 'work' && r.kind === 'warn'), 'a top-cited work is flagged as representative')
  for (const r of a.rules) assert.ok(!hasEmDash(r.text), r.text)
  assert.ok(a.summary.includes(planned.award!.name) && a.summary.includes(String(planned.award!.year)))
  assert.deepEqual(a.meta, { fieldId: plan.field.id, prize: plan.prize.id, workLevel: plan.prize.work_level })
  // A pool for another query, or works for another laureate, is refused.
  const other = planLandmark({ randomizer: 'landmark', seed: 8, now: NOW })
  assert.notDeepEqual(other.query, plan.query)
  assert.throws(() => draw({ randomizer: 'landmark', seed: 7, now: NOW, landmarkPool: lmPoolFor({ ...planned, query: other.query }, awards) }), /not the one the plan asked for/)
  assert.throws(() => draw({ randomizer: 'landmark', seed: 7, now: NOW, landmarkPool: { ...lmPoolFor(planned, awards), works: null } }), /works in the pool/)
  // No awards in the era is said.
  assert.throws(() => planLandmark({ randomizer: 'landmark', seed: 7, now: NOW }, []), /No .* awards between/)
  // No work at all: the spin stands, with a warning and a null work.
  const bare = draw({ randomizer: 'landmark', seed: 7, now: NOW, landmarkPool: lmPoolFor(planned, awards, []) })
  assert.ok(bare.subject.randomizer === 'landmark' && bare.subject.work === null && (bare.picks as LandmarkPicks).workId === null)
  assert.ok(bare.rules.some((r) => r.tag === 'work' && r.kind === 'warn' && /contribution spin/.test(r.text)))
  assert.ok(bare.subject.randomizer === 'landmark' && bare.subject.focus === 'contribution')
  assert.equal(landmarkAwardLabel(plan.prize, 2001), `${plan.prize.name} 2001`)
  assert.ok(landmarkCreditLine(a.subject as LandmarkSubject).includes('CC0'))
}
{
  // The work tiers: what the award names first, then a notable work, then the top-cited (or, for a book prize, the book); retracted works out; free copies weighted up.
  const plan0 = planLandmark({ randomizer: 'landmark', seed: 3, now: NOW })
  const awards = lmAwardsFor(plan0)
  const plan = planLandmark({ randomizer: 'landmark', seed: 3, now: NOW }, awards)
  const spin = (works: LandmarkWork[]) => draw({ randomizer: 'landmark', seed: 3, now: NOW, landmarkPool: lmPoolFor(plan, awards, works) })
  const named = spin([lmWork('t', 'top-cited', { citedBy: 9000 }), lmWork('n', 'notable'), lmWork('c', 'citation')])
  assert.equal((named.picks as LandmarkPicks).workId, 'c')
  assert.ok(named.rules.some((r) => r.tag === 'work' && r.kind === 'good'))
  assert.ok(named.subject.randomizer === 'landmark' && !named.subject.work!.representative)
  // The focus: a work spin only when the award names a publication; otherwise a contribution spin, and every lens is worded for it.
  assert.ok(named.subject.randomizer === 'landmark' && named.subject.focus === 'work' && landmarkFocus(named.subject) === 'work')
  assert.ok(named.rules.some((r) => r.tag === 'focus' && r.kind === 'good'))
  const rep = spin([lmWork('t', 'top-cited')])
  assert.ok(rep.subject.randomizer === 'landmark' && rep.subject.focus === 'contribution')
  assert.ok(rep.rules.some((r) => r.tag === 'focus' && /Contribution spin/.test(r.text)))
  assert.ok(/lead reading/.test(rep.reels.work!.sub ?? ''))
  // An old spin without the field derives the same focus.
  assert.equal(landmarkFocus({ ...(rep.subject as LandmarkSubject), focus: undefined }), 'contribution')
  for (const l of LANDMARK.lenses.filter((l) => !(l.fields && l.fields.every((f) => isLiterary(f))))) {
    assert.ok(LANDMARK_CONTRIBUTION_LENS[l.name], `${l.name}: no contribution wording`)
    assert.ok(LANDMARK_CONTRIBUTION_LENS_METRICS[l.name]?.length === 3, `${l.name}: no contribution chart metrics`)
    assert.ok(!/winning work|the work itself/.test(LANDMARK_CONTRIBUTION_LENS[l.name]!.replace('No single title is called the winner', '')), `${l.name}: contribution wording assumes a winning work`)
    assert.equal(landmarkLensDescription({ ...(rep.subject as LandmarkSubject), lens: l }), LANDMARK_CONTRIBUTION_LENS[l.name])
    assert.equal(landmarkLensDescription({ ...(named.subject as LandmarkSubject), lens: l }), l.description)
  }
  // The brief follows the focus.
  {
    const repBrief = assignmentSection(asSpin(rep))
    assert.ok(repBrief.includes('Focus: the contribution') && repBrief.includes('Lead readings') && !repBrief.includes('Focus: the work'))
    assert.ok(formatSection(asSpin(rep)).includes('landmark contribution explainer'))
    assert.ok(researchStub(asSpin(rep)).includes('## Lead readings') && !researchStub(asSpin(rep)).includes('## The work\n'))
    const namedBrief = assignmentSection(asSpin(named))
    assert.ok(namedBrief.includes('Focus: the work') && formatSection(asSpin(named)).includes('landmark paper explainer'))
    for (const t of [repBrief, namedBrief, formatSection(asSpin(rep)), researchStub(asSpin(rep))]) assert.ok(!hasEmDash(t))
  }
  const notable = spin([lmWork('t', 'top-cited'), lmWork('n', 'notable')])
  assert.equal((notable.picks as LandmarkPicks).workId, 'n')
  const subject = spin([lmWork('s', 'citation', { type: 'subject', doi: null, year: null }), lmWork('t', 'top-cited')])
  assert.equal((subject.picks as LandmarkPicks).workId, 't', 'a named subject (a theory) stands in only when no publication was found')
  const onlySubject = spin([lmWork('s', 'citation', { type: 'subject', doi: null, year: null })])
  assert.equal((onlySubject.picks as LandmarkPicks).workId, 's')
  assert.ok(onlySubject.rules.some((r) => r.tag === 'work' && r.kind === 'warn' && /as a subject/.test(r.text)))
  const retracted = spin([lmWork('r', 'citation', { retracted: true }), lmWork('t', 'top-cited')])
  assert.equal((retracted.picks as LandmarkPicks).workId, 't')
  assert.ok(retracted.rules.some((r) => r.tag === 'retracted' && r.kind === 'block'))
  let free = 0
  for (let seed = 0; seed < 300; seed++) {
    const p = planLandmark({ randomizer: 'landmark', seed, now: NOW }, lmAwardsFor(planLandmark({ randomizer: 'landmark', seed, now: NOW })))
    const r = draw({ randomizer: 'landmark', seed, now: NOW, landmarkPool: lmPoolFor(p, lmAwardsFor(p), [lmWork('closed', 'top-cited'), lmWork('open', 'top-cited', { oaUrl: 'https://x', oaStatus: 'gold' })]) })
    if ((r.picks as LandmarkPicks).workId === 'open') free++
  }
  assert.ok(free > 180 && free < 270, `the free copy was drawn ${free} times in 300 (3 to 1 is about 225)`)
  // A book prize prefers the book over a top-cited paper.
  const bookPrize = LANDMARK.prizes.find((p) => p.works === 'book')!
  const bookData = { landmark: { ...LANDMARK, prizes: LANDMARK.prizes.filter((p) => p.field === bookPrize.field) } }
  let sawBook = false
  for (let seed = 0; seed < 40 && !sawBook; seed++) {
    const p0 = planLandmark({ randomizer: 'landmark', seed, now: NOW, datasets: bookData })
    if (p0.prize.id !== bookPrize.id) continue
    const aw = lmAwardsFor(p0)
    const p1 = planLandmark({ randomizer: 'landmark', seed, now: NOW, datasets: bookData }, aw)
    const r = draw({ randomizer: 'landmark', seed, now: NOW, datasets: bookData, landmarkPool: lmPoolFor(p1, aw, [lmWork('t', 'top-cited'), lmWork('b', 'book', { doi: null, type: 'book' })]) })
    assert.equal((r.picks as LandmarkPicks).workId, 'b')
    sawBook = true
  }
  assert.ok(sawBook)
  // Literature: the field draws its own lenses, prefers a book to a paper, says the prize rewards a body of work, and briefs a book page.
  const litLenses = new Set(landmarkLenses('literature').map((l) => l.name))
  let litSpins = 0
  for (let seed = 0; seed < 400 && litSpins < 8; seed++) {
    const p0 = planLandmark({ randomizer: 'landmark', seed, now: NOW })
    if (!isLiterary(p0.prize)) {
      assert.ok(!litLenses.has(p0.lens.name) || p0.lens.name === "Explain like I'm 5", `${p0.field.name} drew the Literature lens ${p0.lens.name}`)
      continue
    }
    litSpins++
    assert.ok(litLenses.has(p0.lens.name), `Literature drew ${p0.lens.name}`)
    const aw = lmAwardsFor(p0).map((a) => ({ ...a, links: { background: `https://www.nobelprize.org/prizes/literature/${a.year}/ceremony-speech/` } }))
    const p1 = planLandmark({ randomizer: 'landmark', seed, now: NOW }, aw)
    const r = draw({ randomizer: 'landmark', seed, now: NOW, landmarkPool: lmPoolFor(p1, aw, [lmWork('t', 'top-cited'), lmWork('b', 'book', { doi: null, type: 'book', title: 'A Novel' })]) })
    assert.equal((r.picks as LandmarkPicks).workId, 'b', 'a book before a top-cited paper')
    assert.ok(r.rules.some((x) => x.tag === 'work' && /body of work/.test(x.text) && /presentation speech/.test(x.text)))
    assert.ok(r.rules.some((x) => x.tag === 'read first' && /presentation speech/.test(x.text)))
    assert.ok(!r.rules.some((x) => /scientific background/.test(x.text)), 'no scientific background for Literature')
    for (const x of r.rules) assert.ok(!hasEmDash(x.text), x.text)
    if (r.subject.randomizer !== 'landmark' || r.subject.lens.name === "Explain like I'm 5") continue
    const spin = asSpin(r)
    const brief = assignmentSection(spin)
    assert.ok(brief.includes('presentation speech') && brief.includes('edition and page') && !brief.includes('scientific background'), 'the Literature assignment')
    const format = formatSection(spin)
    assert.ok(format.includes('## Format: landmark book explainer') && !format.includes('landmark paper explainer'))
    const stub = researchStub(spin)
    assert.ok(stub.includes('## What the Academy rewarded') && stub.includes('Presentation speech:') && !stub.includes('## The one result'))
    assert.ok(landmarkCreditLine(r.subject).includes('Open Library'))
    for (const text of [brief, format, stub]) assert.ok(!hasEmDash(text))
  }
  assert.ok(litSpins >= 3, `only ${litSpins} Literature plans in 400 seeds`)
}
{
  // Locks: field, prize, era, lens keep their values; a laureate lock keeps the laureate; a work lock keeps the work.
  const first = spinLandmark({ seed: 11, now: NOW })
  const fp = first.picks as LandmarkPicks
  for (let seed = 20; seed < 50; seed++) {
    const kept = spinLandmark({ seed, now: NOW, prev: first, locks: ['era', 'lens'] })
    const kp = kept.picks as LandmarkPicks
    assert.equal(kp.field, fp.field)
    assert.equal(kp.prize, fp.prize)
    assert.equal(kp.era, fp.era)
    assert.equal(kp.lens, fp.lens)
    const laureate = planLandmark({ randomizer: 'landmark', seed, now: NOW, prev: first, locks: ['laureate'] })
    assert.equal(laureate.keepLaureate, fp.laureateId)
    const planned = planLandmark({ randomizer: 'landmark', seed, now: NOW, prev: first, locks: ['laureate'] }, lmAwardsFor(laureate))
    assert.equal(planned.award?.laureateId, fp.laureateId)
    const work = planLandmark({ randomizer: 'landmark', seed, now: NOW, prev: first, locks: ['work'] }, lmAwardsFor(laureate))
    assert.equal(work.keepWork, fp.workId)
    const same = draw({ randomizer: 'landmark', seed, now: NOW, prev: first, locks: ['work'], landmarkPool: lmPoolFor(work, lmAwardsFor(laureate)) })
    assert.equal((same.picks as LandmarkPicks).workId, fp.workId)
    assert.equal((same.picks as LandmarkPicks).laureateId, fp.laureateId)
  }
}
{
  // Balancing: the field is re-drawn once after a repeat; a prize spun in the last 30 days is left out of its field; the work-level quota.
  const first = spinLandmark({ seed: 2, now: NOW })
  let sameField = 0
  for (let seed = 0; seed < 400; seed++) {
    const plan = planLandmark({ randomizer: 'landmark', seed, now: NOW, history: [entry(first, 1)] })
    if (plan.field.id === first.meta.fieldId) sameField++
    const inField = LANDMARK.prizes.filter((p) => p.field === first.meta.fieldId)
    if (plan.field.id === first.meta.fieldId && inField.length > 1) assert.notEqual(plan.prize.id, first.meta.prize, 'prize blocked for 30 days')
  }
  // Without the re-draw a field repeats 1 in 10; one re-draw makes it about 1 in 100.
  assert.ok(sameField < 400 / 25, `field repeated ${sameField} times in 400`)
  const body = (d: number, prize = 'abel'): SpinHistoryEntry => ({
    status: 'spun',
    primary: `wd:Q1`,
    combo: `${prize}|wd:Q1|x`,
    meta: { fieldId: LANDMARK.prizes.find((p) => p.id === prize)!.field, prize, workLevel: false },
    picks: { field: 'mathematics', prize, era: 'recent', lens: 'Why it won', laureateId: 'wd:Q1', year: 2020, workId: null },
    createdAt: daysAgo(d),
  })
  for (let seed = 0; seed < 100; seed++) {
    const plan = planLandmark({ randomizer: 'landmark', seed, now: NOW, history: [body(2), body(1, 'fields')] })
    assert.ok(plan.prize.work_level, `quota forces a work-level prize, got ${plan.prize.id}`)
  }
  const r = spinLandmark({ seed: 4, now: NOW, history: [body(2), body(1, 'fields')] })
  assert.ok(r.rules.some((x) => x.tag === 'quota'))
  // After a work-level spin the quota rests.
  let nonWorkLevel = 0
  for (let seed = 0; seed < 100; seed++) {
    const plan = planLandmark({ randomizer: 'landmark', seed, now: NOW, history: [body(2), { ...body(1), meta: { ...body(1).meta, prize: 'godel' } }] })
    if (!plan.prize.work_level) nonWorkLevel++
  }
  assert.ok(nonWorkLevel > 0, 'the quota does not fire after a work-level spin')
}
{
  // The 30-day block on laureates, never the same award twice, and the 90-day block on the combination.
  const first = spinLandmark({ seed: 5, now: NOW })
  const fp = first.picks as LandmarkPicks
  for (let seed = 0; seed < 60; seed++) {
    const input = { seed, now: NOW, prev: first, locks: ['era'], history: [entry(first, 3)] }
    const plan = planLandmark({ ...input, randomizer: 'landmark' })
    // The first laureate won the same prize a second time, in another year: that award is in the pool but blocked too.
    const twice = lmAward(plan.prize.id, plan.era.from, 7, { laureateId: fp.laureateId, name: 'Twice Laureate' })
    const awards = [...lmAwardsFor(plan).filter((a) => a.year !== plan.era.from || a.laureateId === fp.laureateId), twice]
    const planned = planLandmark({ ...input, randomizer: 'landmark' }, awards)
    assert.notEqual(planned.award!.laureateId, fp.laureateId, 'a laureate spun in the last 30 days is left out')
    const r = draw({ ...input, randomizer: 'landmark', landmarkPool: lmPoolFor(planned, awards) })
    assert.ok(r.rules.some((x) => x.tag === '30 days' && x.kind === 'block' && x.text.includes('Twice Laureate')))
  }
  // Every award of the era spun this month: the block lifts, and says so.
  const plan = planLandmark({ randomizer: 'landmark', seed: 6, now: NOW, prev: first, locks: ['era'], history: [entry(first, 3)] })
  const only = [lmAward(plan.prize.id, plan.era.from, 9, { laureateId: fp.laureateId })]
  const lifted = planLandmark({ randomizer: 'landmark', seed: 6, now: NOW, prev: first, locks: ['era'], history: [entry(first, 3)] }, only)
  assert.equal(lifted.award?.laureateId, fp.laureateId)
  // The combination is blocked for 90 days: with the laureate locked, the lens changes.
  for (let seed = 0; seed < 60; seed++) {
    const input = { seed, now: NOW, prev: first, locks: ['laureate'], history: [entry(first, 40)] }
    const p = planLandmark({ ...input, randomizer: 'landmark' })
    const awards = lmAwardsFor(p)
    const planned = planLandmark({ ...input, randomizer: 'landmark' }, awards)
    const r = draw({ ...input, randomizer: 'landmark', landmarkPool: lmPoolFor(planned, awards) })
    assert.notEqual(r.combo, first.combo)
    assert.equal((r.picks as LandmarkPicks).laureateId, fp.laureateId)
  }
}
{
  // Sequence mode: the same prize, the year before; past the prize's start, the walk begins again and says so.
  const first = spinLandmark({ seed: 9, now: NOW })
  const fp = first.picks as LandmarkPicks
  const plan = planLandmark({ randomizer: 'landmark', seed: 1, now: NOW, history: [entry(first, 1)], sequence: true })
  assert.equal(plan.prize.id, fp.prize)
  assert.equal(plan.beforeYear, fp.year)
  assert.ok(plan.era.from <= fp.year - 1 || plan.era.id === fp.era)
  const awards = lmAwardsFor(plan)
  const planned = planLandmark({ randomizer: 'landmark', seed: 1, now: NOW, history: [entry(first, 1)], sequence: true }, awards)
  const earlier = awards.filter((a) => a.year < fp.year)
  if (earlier.length) {
    assert.equal(planned.award!.year, Math.max(...earlier.map((a) => a.year)))
    const next = draw({ randomizer: 'landmark', seed: 1, now: NOW, history: [entry(first, 1)], sequence: true, landmarkPool: lmPoolFor(planned, awards) })
    assert.ok(next.subject.randomizer === 'landmark' && next.subject.sequence)
    assert.ok(next.rules.some((x) => x.tag === 'sequence' && x.kind === 'good'))
  }
  // At the start of the prize: the walk starts again from the era's newest year, with a warning.
  const start = { ...first, picks: { ...fp, year: plan.prize.since }, meta: first.meta }
  const again = planLandmark({ randomizer: 'landmark', seed: 1, now: NOW, history: [entry(start, 1)], sequence: true })
  if (again.beforeYear !== null) {
    const aw = lmAwardsFor(again).filter((a) => a.year >= plan.prize.since)
    const wrapped = planLandmark({ randomizer: 'landmark', seed: 1, now: NOW, history: [entry(start, 1)], sequence: true }, aw)
    assert.equal(wrapped.award!.year, Math.max(...aw.map((a) => a.year)))
  }
  // No Landmark spin to continue from: a fresh draw.
  const fresh = planLandmark({ randomizer: 'landmark', seed: 1, now: NOW, sequence: true })
  assert.equal(fresh.beforeYear, null)
}

// Landmark pool: the mappings on recorded responses, and the loaders on a fake API.
{
  const physics = LANDMARK.prizes.find((p) => p.id === 'nobel-physics')!
  const godel = LANDMARK.prizes.find((p) => p.id === 'godel')!
  const wolfson = LANDMARK.prizes.find((p) => p.id === 'wolfson')!
  const era = LANDMARK.eras.find((e) => e.id === 'recent')!
  const nobelRows: NobelPrizeRow[] = [
    {
      awardYear: '2019',
      topMotivation: { en: 'for contributions to our understanding of the evolution of the universe' },
      laureates: [
        { id: '973', knownName: { en: 'James Peebles' }, portion: '1/2', motivation: { en: 'for theoretical discoveries in physical cosmology' } },
        { id: '974', knownName: { en: 'Michel Mayor' }, portion: '1/4', motivation: { en: 'for the discovery of an exoplanet orbiting a solar-type star' } },
        { id: '975', knownName: { en: 'Didier Queloz' }, portion: '1/4', motivation: { en: 'for the discovery of an exoplanet orbiting a solar-type star' } },
      ],
    },
    { awardYear: '2020', laureates: [{ id: '988', knownName: { en: 'Roger Penrose' }, portion: '1/2', motivation: { en: 'for the discovery that black hole formation is a robust prediction of the general theory of relativity' } }] },
    { awardYear: '1942' },
    { awardYear: '2005', laureates: [{ id: '1', fullName: { en: 'Old Laureate' } }] },
  ]
  const awards = awardsFromNobel(nobelRows, physics, era)
  assert.deepEqual(awards.map((a) => a.laureateId), ['nobel:975', 'nobel:973', 'nobel:974', 'nobel:988'], 'in the era, oldest first then by name, no prize-less years')
  const mayor = awards.find((a) => a.name === 'Michel Mayor')!
  assert.deepEqual(mayor.coLaureates, ['James Peebles', 'Didier Queloz'])
  assert.equal(mayor.share, '1/4')
  assert.equal(mayor.links.background, 'https://www.nobelprize.org/prizes/physics/2019/advanced-information/')
  const literature = LANDMARK.prizes.find((p) => p.id === 'nobel-literature')!
  const litAwards = awardsFromNobel([{ awardYear: '2017', laureates: [{ id: '947', knownName: { en: 'Kazuo Ishiguro' }, portion: '1', motivation: { en: 'who, in novels of great emotional force, has uncovered the abyss beneath our illusory sense of connection with the world' } }] }], literature, era)
  assert.equal(litAwards[0]!.links.background, 'https://www.nobelprize.org/prizes/literature/2017/ceremony-speech/', 'Literature links the presentation speech')
  assert.equal(litAwards[0]!.links.summary, 'https://www.nobelprize.org/prizes/literature/2017/summary/')
  assert.equal(mayor.url, 'https://www.nobelprize.org/laureate/974')
  const penrose = enrichedNobelAward(awards[3]!, physics, { id: '988', fileName: 'penrose', wikidata: { id: 'Q193803' }, wikipedia: { english: 'https://en.wikipedia.org/wiki/Roger_Penrose' } })
  assert.equal(penrose.wikidata, 'Q193803')
  assert.equal(penrose.links.lecture, 'https://www.nobelprize.org/prizes/physics/2020/penrose/lecture/')
  assert.equal(penrose.links.wikipedia, 'https://en.wikipedia.org/wiki/Roger_Penrose')

  const wdRow = (person: string, label: string, date: string, extra: Record<string, string> = {}) =>
    Object.fromEntries(
      Object.entries({ person: `http://www.wikidata.org/entity/${person}`, personLabel: label, date, ...extra }).map(([k, v]) => [k, { value: v }]),
    )
  const sparqlRows = [
    wdRow('Q41031593', 'Ronald de Wolf', '2023-01-01T00:00:00Z', { orcid: '0000-0001-9586-0799', article: 'https://en.wikipedia.org/wiki/Ronald_de_Wolf' }),
    wdRow('Q55439598', 'Thomas Rothvoss', '2023-01-01T00:00:00Z', { work: 'http://www.wikidata.org/entity/Q99', workLabel: 'Exponential lower bounds for polytopes', doi: 'https://doi.org/10.1145/2716307', pub: '2015-01-01T00:00:00Z' }),
    wdRow('Q55439598', 'Thomas Rothvoss', '2023-01-01T00:00:00Z', { openalex: 'A5012345678', ol: 'OL1A' }),
    wdRow('Q19597281', 'Craig Gentry', '2022-01-01T00:00:00Z'),
    wdRow('Q1', 'Too Early', '2009-01-01T00:00:00Z'),
  ]
  const godelAwards = awardsFromSparql(sparqlRows, godel, era)
  assert.deepEqual(godelAwards.map((a) => [a.year, a.name]), [[2022, 'Craig Gentry'], [2023, 'Ronald de Wolf'], [2023, 'Thomas Rothvoss']])
  const rothvoss = godelAwards[2]!
  assert.equal(rothvoss.laureateId, 'wd:Q55439598')
  assert.equal(rothvoss.openalexId, 'A5012345678')
  assert.equal(rothvoss.openLibraryId, 'OL1A')
  assert.deepEqual(rothvoss.coLaureates, ['Ronald de Wolf'])
  assert.deepEqual(rothvoss.namedWorks, [{ id: 'wd:Q99', title: 'Exponential lower bounds for polytopes', doi: '10.1145/2716307', isbn: null, year: 2015, basis: 'citation' }])
  assert.equal(godelAwards[1]!.orcid, '0000-0001-9586-0799')
  assert.equal(godelAwards[1]!.links.wikipedia, 'https://en.wikipedia.org/wiki/Ronald_de_Wolf')
  const laureate = laureateFromSparql([
    { orcid: { value: '0000-0002-0000-0000' }, notable: { value: 'http://www.wikidata.org/entity/Q7' }, notableLabel: { value: 'A Book' }, notableIsbn: { value: '978-0' }, notablePub: { value: '1990-01-01T00:00:00Z' } },
    { forWork: { value: 'http://www.wikidata.org/entity/Q7' }, forWorkLabel: { value: 'A Book' } },
  ])
  assert.equal(laureate.orcid, '0000-0002-0000-0000')
  assert.deepEqual(laureate.named, [{ id: 'wd:Q7', title: 'A Book', doi: null, isbn: null, year: null, basis: 'citation' }], 'a work both named and notable keeps its citation basis')

  assert.equal(normalizeDoi('https://doi.org/10.1103/PhysRevLett.116.061102'), '10.1103/physrevlett.116.061102')
  assert.equal(normalizeDoi('doi:10.1145/2716307'), '10.1145/2716307')
  assert.equal(normalizeDoi('not a doi'), null)
  const ligo: OpenAlexWork = {
    id: 'https://openalex.org/W2252795400',
    doi: 'https://doi.org/10.1103/physrevlett.116.061102',
    title: 'Observation of Gravitational Waves from a Binary Black Hole Merger',
    publication_year: 2016,
    cited_by_count: 14206,
    fwci: 815.2475,
    citation_normalized_percentile: { is_in_top_1_percent: true },
    open_access: { is_oa: true, oa_status: 'hybrid', oa_url: 'http://link.aps.org/pdf/10.1103/PhysRevLett.116.061102' },
    is_retracted: false,
    type: 'article',
    primary_location: { landing_page_url: 'https://doi.org/10.1103/physrevlett.116.061102', source: { display_name: 'Physical Review Letters' } },
    authorships: [{ author: { display_name: 'B. P. Abbott' } }, { author: { display_name: 'R. Abbott' } }, { raw_author_name: 'T. D. Abbott' }, { author: { display_name: 'M. R. Abernathy' } }, { author: { display_name: 'F. Acernese' } }],
    counts_by_year: [{ year: 2025, cited_by_count: 900 }, { year: 2024, cited_by_count: 1100 }],
  }
  const w = workFromOpenAlex(ligo, 'top-cited')!
  assert.equal(w.id, 'openalex:W2252795400')
  assert.equal(w.doi, '10.1103/physrevlett.116.061102')
  assert.equal(w.url, 'https://doi.org/10.1103/physrevlett.116.061102')
  assert.equal(w.oaStatus, 'hybrid')
  assert.equal(w.fwci, 815.25)
  assert.equal(w.topOnePercent, true)
  assert.deepEqual(w.authors, ['B. P. Abbott', 'R. Abbott', 'T. D. Abbott', 'M. R. Abernathy', 'et al.'])
  assert.deepEqual(w.countsByYear, [{ year: 2024, citations: 1100 }, { year: 2025, citations: 900 }])
  assert.ok(w.representative)
  assert.equal(workFromOpenAlex({ id: 'https://openalex.org/W1' }, 'citation'), null, 'no title, no work')
  const named = workFromNamed({ id: 'wd:Q99', title: 'T', doi: '10.1/x', isbn: null, year: 2000, basis: 'citation' })
  assert.equal(named.url, 'https://doi.org/10.1/x')
  assert.ok(!named.representative && named.type === null)
  assert.equal(workFromNamed({ id: 'wd:Q11351276', title: 'Weinberg-Salam theory', doi: null, isbn: null, year: null, basis: 'citation' }).type, 'subject')
  assert.equal(workFromNamed({ id: 'wd:Q5', title: 'An Undated Novel', doi: null, isbn: null, year: null, basis: 'notable' }).type, null, 'a notable work is a publication, never a subject')
  assert.deepEqual(pickOpenAlexAuthor([{ id: 'https://openalex.org/A1', display_name: 'R. Penrose', cited_by_count: 9 }, { id: 'https://openalex.org/A2', display_name: 'Roger Penrose', cited_by_count: 5 }], 'Roger Penrose'), { id: 'A2', exact: true })
  assert.deepEqual(pickOpenAlexAuthor([{ id: 'https://openalex.org/A1', display_name: 'R. Penrose', cited_by_count: 9 }, { id: 'https://openalex.org/A2', display_name: 'Penrose R', cited_by_count: 5 }], 'Roger Penrose'), { id: 'A1', exact: false })
  assert.equal(pickOpenAlexAuthor([], 'x'), null)

  const olDocs: OpenLibraryDoc[] = [
    { key: '/works/OL17635697W', title: 'Martin Luther', first_publish_year: 2012, author_name: ['Lyndal Roper'], author_key: ['OL1A'], publisher: ['Random House'] },
    { key: '/works/OL3907270W', title: 'Witch craze', first_publish_year: 2004, author_name: ['Lyndal Roper'], author_key: ['OL1A'], publisher: ['Yale University Press'] },
    { key: '/works/OL1W', title: 'Summer of Fire and Blood', first_publish_year: 2025, author_name: ['Lyndal Roper'], author_key: ['OL1A'] },
    { key: '/works/OL2W', title: 'Someone Else', first_publish_year: 2025, author_name: ['Other Roper'], author_key: ['OL2A'] },
    { key: '/works/OL4W', title: 'Essays for Lyndal', first_publish_year: 2013, author_name: ['Roper, Lyndal'], author_key: ['OL1A'] },
    { key: '/works/OL3W', title: 'Later', first_publish_year: 2030, author_name: ['Lyndal Roper'], author_key: ['OL1A'] },
  ]
  const books = booksFromOpenLibrary(olDocs, { name: 'Lyndal Roper', year: 2026, openLibraryId: 'OL1A', namedWorks: [{ id: 'wd:Q1', title: 'Summer of Fire and Blood', doi: null, isbn: null, year: 2025, basis: 'citation' }] })
  assert.deepEqual(books.map((b) => b.id), ['ol:OL1W'], 'the book from the four years to the prize, by the laureate alone')
  assert.equal(books[0]!.basis, 'citation', 'a named title keeps the citation basis')
  assert.equal(books[0]!.url, 'https://openlibrary.org/works/OL1W')
  const byName = booksFromOpenLibrary(olDocs, { name: 'Lyndal Roper', year: 2014, openLibraryId: null, namedWorks: [] })
  assert.deepEqual(byName.map((b) => [b.id, b.basis, b.representative]), [['ol:OL4W', 'book', true], ['ol:OL17635697W', 'book', true]], 'the whole name, in any order; the year before the prize first')
  const older = booksFromOpenLibrary(olDocs, { name: 'Lyndal Roper', year: 2008, openLibraryId: 'OL1A', namedWorks: [] })
  assert.deepEqual(older.map((b) => b.id), ['ol:OL3907270W'], 'nothing in the window: the newest earlier book')
  // Open Library files J.D. van der Waals Jr.'s 1909 address under his father's record: a science prize takes the most-reprinted earlier books, not the prize year's.
  const vdw: OpenLibraryDoc[] = [
    { key: '/works/OL45012449W', title: 'Over de vraag naar de meest fundamenteele wetten der natur', first_publish_year: 1909, author_key: ['OL119335A'], edition_count: 1 },
    { key: '/works/OL1180607W', title: 'Statistische behandeling der stralingsverschijnselen', first_publish_year: 1900, author_key: ['OL119335A'], edition_count: 1, ebook_access: 'public', ia: ['statistischebeha00waal'] },
    { key: '/works/OL1180608W', title: 'Thermodynamische theorie der capillariteit', first_publish_year: 1893, author_key: ['OL119335A'], edition_count: 1 },
    { key: '/works/OL12854811W', title: 'Bijdrage tot de kennis van de wet der overeenstemmende toestanden', first_publish_year: 1881, author_key: ['OL119335A'], edition_count: 1 },
    { key: '/works/OL1180610W', title: 'Die Continuität des gasförmigen und flüssigen Zustandes', first_publish_year: 1881, author_key: ['OL119335A'], edition_count: 4 },
    { key: '/works/OL1180606W', title: 'Lehrbuch der Thermodynamik', first_publish_year: 1912, author_key: ['OL119335A'], edition_count: 1 },
  ]
  const science = booksFromOpenLibrary(vdw, { name: 'Johannes Diderik van der Waals', year: 1910, openLibraryId: 'OL119335A', namedWorks: [] }, 'paper')
  assert.equal(science[0]!.id, 'ol:OL1180610W', 'the most-reprinted book first')
  assert.ok(!science.some((b) => b.id === 'ol:OL45012449W'), 'not the namesake\'s address from the year before the prize')
  assert.deepEqual(booksFromOpenLibrary(vdw, { name: 'Johannes Diderik van der Waals', year: 1910, openLibraryId: 'OL119335A', namedWorks: [] }).map((b) => b.id)[0], 'ol:OL45012449W', 'a book prize keeps the prize-year rule')
  const scanned = booksFromOpenLibrary(vdw, { name: 'Johannes Diderik van der Waals', year: 1901, openLibraryId: 'OL119335A', namedWorks: [] })
  assert.equal(scanned[0]!.oaUrl, 'https://archive.org/details/statistischebeha00waal', 'a public Internet Archive scan is the free copy')
  assert.equal(scanned[0]!.oaStatus, 'public scan')
  const misdated = booksFromOpenLibrary([{ key: '/works/OL50564W', title: 'Song of Solomon', first_publish_year: 1634, author_key: ['OL1A'], edition_count: 90 }], { name: 'Toni Morrison', year: 1993, openLibraryId: 'OL1A', namedWorks: [] }, 'body')
  assert.deepEqual(misdated.map((b) => [b.title, b.year]), [['Song of Solomon', null]], 'an impossible Open Library year is dropped, the book kept')
  const up = withUnpaywall(w, { is_oa: true, oa_status: 'green', best_oa_location: { url: 'https://arxiv.org/abs/1602.03837', url_for_pdf: 'https://arxiv.org/pdf/1602.03837' } })
  assert.equal(up.oaUrl, 'https://arxiv.org/pdf/1602.03837')
  assert.equal(up.oaStatus, 'green')
  assert.equal(withUnpaywall(w, null), w)
  assert.equal(withUnpaywall(w, { is_oa: false, oa_status: 'closed', best_oa_location: null }).oaUrl, null)

  // The loaders on a fake API: the Nobel awards, the Wikidata awards, then the works with and without the OpenAlex key, a book prize, Unpaywall with an email.
  const calls: string[] = []
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
  const fakeFetch = (async (url: string | URL | Request) => {
    const u = String(url)
    calls.push(u)
    const host = new URL(u).host
    if (host === 'api.nobelprize.org' && u.includes('/nobelPrizes?')) return json({ nobelPrizes: nobelRows })
    if (host === 'api.nobelprize.org' && u.includes('/laureate/988')) return json([{ id: '988', fileName: 'penrose', wikidata: { id: 'Q193803' } }])
    if (host === 'query.wikidata.org') {
      const query = decodeURIComponent(new URL(u).searchParams.get('query') ?? '')
      if (query.includes('p:P166 ?st . ?st ps:P166 wd:Q1417143')) return json({ results: { bindings: sparqlRows } })
      if (query.includes('VALUES ?person { wd:Q193803 }')) return json({ results: { bindings: [{ orcid: { value: '0000-0001-0000-0000' } }] } })
      if (query.includes('VALUES ?person { wd:Q55439598 }')) return json({ results: { bindings: [] } })
      if (query.includes('VALUES ?person { wd:Q77001 }')) return json({ results: { bindings: [{ notable: { value: 'http://www.wikidata.org/entity/Q5' }, notableLabel: { value: 'Witch craze' }, notablePub: { value: '2004-01-01T00:00:00Z' } }] } })
      return json({ results: { bindings: [] } })
    }
    if (host === 'api.openalex.org') {
      if (u.includes('/works/doi:')) return u.includes('2716307') ? json({ ...ligo, id: 'https://openalex.org/W99', doi: 'https://doi.org/10.1145/2716307', title: 'Exponential lower bounds for polytopes' }) : json({}, 404)
      if (u.includes('/authors/orcid:')) return u.includes('api_key=') ? json({ id: 'https://openalex.org/A7', display_name: 'Roger Penrose' }) : json({ error: 'budget' }, 429)
      if (u.includes('/authors?')) return json({ results: [{ id: 'https://openalex.org/A8', display_name: 'Thomas Rothvoss', cited_by_count: 1 }] })
      if (u.includes('/works?')) {
        if (!u.includes('api_key=')) return json({ error: 'budget' }, 429)
        return json({ results: [ligo, { ...ligo, id: 'https://openalex.org/W2', doi: null, title: 'Retracted one', is_retracted: true }] })
      }
    }
    if (host === 'openlibrary.org') return json({ docs: olDocs })
    if (host === 'api.unpaywall.org') return u.includes('2716307') ? json({ is_oa: true, oa_status: 'green', best_oa_location: { url: 'https://repo/x' } }) : json({}, 404)
    return new Response('nope', { status: 404 })
  }) as typeof fetch
  const noKey = { openalexKey: null, email: null }
  const withKey = { openalexKey: 'k', email: 'desk@example.org' }
  pending.push(
    (async () => {
      const plan = { prize: physics, era, query: { prize: 'nobel-physics', era: 'recent' } }
      const pool = await loadLandmarkAwards(plan, { now: NOW, fetch: fakeFetch })
      assert.equal(pool.awards.length, 4)
      assert.equal(pool.works, null)
      assert.ok(calls[0]!.includes('nobelPrizeCategory=phy') && calls[0]!.includes('nobelPrizeYear=2010') && calls[0]!.includes('yearTo=2026'))
      const enriched = await enrichLandmarkAward(pool.awards[3]!, physics, { fetch: fakeFetch })
      assert.equal(enriched.wikidata, 'Q193803')
      // Without a key: the Wikidata record is read, OpenAlex's list calls are skipped and said, nothing else is found, Open Library is tried as the last resort.
      calls.length = 0
      const bare = await loadLandmarkWorks(enriched, physics, { fetch: fakeFetch, env: noKey })
      assert.equal(bare.laureateId, 'nobel:988')
      assert.equal(bare.sources.wikidata, 'ok')
      assert.equal(bare.sources.openalex, 'no key')
      assert.equal(bare.sources.openlibrary, 'ok')
      assert.equal(bare.sources.unpaywall, 'skipped')
      assert.ok(!calls.some((c) => c.includes('api.openalex.org')), 'no OpenAlex call without a key and without a DOI')
      // With a key: the ORCID resolves the author, the top-cited works come back (the retracted one included, flagged), Unpaywall runs on the DOIs.
      calls.length = 0
      const full = await loadLandmarkWorks(enriched, physics, { fetch: fakeFetch, env: withKey })
      assert.equal(full.sources.openalex, 'ok')
      assert.equal(full.sources.unpaywall, 'ok')
      assert.deepEqual(full.items.map((w) => [w.basis, w.retracted]), [['top-cited', false], ['top-cited', true]])
      assert.ok(calls.some((c) => c.includes('/authors/orcid:0000-0001-0000-0000') && c.includes('api_key=k') && c.includes('mailto=desk%40example.org')))
      assert.ok(calls.map(decodeURIComponent).some((c) => c.includes('authorships.author.id:A7') && c.includes('to_publication_date:2020-12-31')))
      assert.ok(calls.some((c) => c.includes('api.unpaywall.org') && c.includes('email=desk%40example.org')))
      // A Wikidata prize: the awards come from SPARQL; a named work with a DOI is looked up on OpenAlex for free, and Unpaywall's link wins.
      calls.length = 0
      const godelPool = await loadLandmarkAwards({ prize: godel, era, query: { prize: 'godel', era: 'recent' } }, { now: NOW, fetch: fakeFetch })
      assert.equal(godelPool.awards.length, 3)
      assert.ok(calls[0]!.includes('query.wikidata.org') && decodeURIComponent(calls[0]!).includes('wd:Q1417143') && decodeURIComponent(calls[0]!).includes('YEAR(?date) >= 2010'))
      const roth = godelPool.awards.find((a) => a.name === 'Thomas Rothvoss')!
      const named = await loadLandmarkWorks(roth, godel, { fetch: fakeFetch, env: { openalexKey: null, email: 'desk@example.org' } })
      assert.equal(named.items.length, 1)
      assert.equal(named.items[0]!.basis, 'citation')
      assert.equal(named.items[0]!.title, 'Exponential lower bounds for polytopes')
      assert.equal(named.items[0]!.oaUrl, 'https://repo/x')
      assert.equal(named.items[0]!.oaStatus, 'green')
      assert.equal(named.sources.openalex, 'ok', 'a DOI lookup needs no key')
      assert.equal(named.sources.openlibrary, 'skipped')
      // A book prize reads Open Library whatever else it found.
      const wolfsonAward = lmAward('wolfson', 2026, 1, { name: 'Lyndal Roper', wikidata: null, openLibraryId: 'OL1A' })
      const books = await loadLandmarkWorks(wolfsonAward, wolfson, { fetch: fakeFetch, env: noKey })
      assert.equal(books.sources.openlibrary, 'ok')
      assert.deepEqual(books.items.map((w) => [w.id, w.basis]), [['ol:OL1W', 'book']])
      assert.ok(books.sources.notes.some((n) => /Open Library/.test(n)))
      // Literature: no OpenAlex list call even with a key; Open Library is read, and a book that is also a notable work fills that entry in.
      calls.length = 0
      const literature = LANDMARK.prizes.find((p) => p.id === 'nobel-literature')!
      const writer = lmAward('nobel-literature', 2014, 1, { name: 'Lyndal Roper', wikidata: 'Q77001', openLibraryId: 'OL1A' })
      const lit = await loadLandmarkWorks(writer, literature, { fetch: fakeFetch, env: withKey })
      assert.ok(!calls.some((c) => c.includes('api.openalex.org')), 'no OpenAlex call for a writer')
      assert.equal(lit.sources.openalex, 'skipped')
      assert.equal(lit.sources.openlibrary, 'ok')
      assert.ok(calls.some((c) => decodeURIComponent(c).includes('wd:Q8261')), 'novels count as notable works')
      const craze = lit.items.find((w) => w.title === 'Witch craze')!
      assert.deepEqual([craze.id, craze.basis, craze.type, craze.url, craze.venue], ['wd:Q5', 'notable', 'book', 'https://openlibrary.org/works/OL3907270W', 'Yale University Press'])
      assert.equal(lit.items.filter((w) => w.title === 'Witch craze').length, 1)
      assert.ok(lit.items.some((w) => w.basis === 'book'), 'the other most-reprinted books are kept')
      assert.ok(lit.sources.notes.some((n) => /translation/.test(n)))
      // A failed awards read throws (spins.ts answers 503).
      await assert.rejects(loadLandmarkAwards({ prize: physics, era, query: { prize: 'nobel-physics', era: 'recent' } }, { fetch: (async () => new Response('down', { status: 503 })) as typeof fetch }), /HTTP 503/)
      // A failed source in the works read is recorded, never thrown.
      const broken = await loadLandmarkWorks(enriched, physics, { fetch: (async () => new Response('down', { status: 503 })) as typeof fetch, env: withKey })
      assert.equal(broken.sources.wikidata, 'failed')
      assert.equal(broken.sources.openalex, 'failed')
      assert.equal(broken.items.length, 0)
    })(),
  )
}

// The 100 Desk: the committed ranking, then the draw (pure, one pass) and the profile mappings (no network).
{
  assert.equal(HUNDRED.people.length, 100)
  assert.deepEqual(HUNDRED.people.map((p) => p.rank), Array.from({ length: 100 }, (_, i) => i + 1))
  assert.equal(new Set(HUNDRED.people.map((p) => p.id)).size, 100)
  assert.equal(new Set(HUNDRED.people.map((p) => p.wikidata)).size, 100)
  for (const p of HUNDRED.people) {
    assert.match(p.wikidata, /^Q\d+$/, p.name)
    assert.ok(HUNDRED.domains.some((d) => d.id === p.domain), `${p.name}: domain`)
    assert.ok(HUNDRED.eras.some((e) => e.id === p.era), `${p.name}: era`)
    assert.ok(HUNDRED.regions.includes(p.region), `${p.name}: region`)
    if (p.flags.includes('no-portrait') || p.flags.includes('duo') || p.flags.includes('authorship')) assert.ok(p.note, `${p.name}: a flag that needs a note`)
  }
  for (const d of HUNDRED.domains) assert.ok(hundredEras(d.id).length > 0, d.name)
  assert.equal(hundredByRank(1)!.name, 'Muhammad')
  assert.equal(hundredByRank(100)!.name, 'Mahavira')
  assert.ok(hundredByRank(1)!.flags.includes('no-portrait'))
  assert.ok(hundredByRank(31)!.flags.includes('authorship'))
  assert.equal(HUNDRED.lenses.length, Object.keys(HUNDRED_LENS_METRICS).length)
  for (const l of HUNDRED.lenses) assert.ok(HUNDRED_LENS_METRICS[l.name], `metrics for ${l.name}`)
  assert.equal(reelPool('hundred', 'person').length, 100)
  assert.deepEqual(normalizeLocks('hundred', ['person']), ['domain', 'era', 'person'])

  // Years: astronomical in the data, BCE on the page.
  assert.equal(hundredYear(1643), '1643')
  assert.equal(hundredYear(-383), '384 BCE')
  assert.equal(hundredLife({ born: -383, died: -321 }), 'c. 384 BCE to 322 BCE')
  assert.equal(hundredLife({ born: 1643, died: 1727 }), '1643 to 1727')
  assert.equal(hundredLife({ born: null, died: null }), 'dates not on record')
  assert.equal(hundredLife({ born: -500, died: -500 }), 'c. 501 BCE')

  // Determinism; the person sits in the drawn domain and era; the reels and rules say so.
  for (let seed = 0; seed < 60; seed++) {
    const a = draw({ randomizer: 'hundred', seed, now: NOW })
    assert.deepEqual(a, draw({ randomizer: 'hundred', seed, now: NOW }))
    const s = a.subject as HundredSubject
    const p = a.picks as HundredPicks
    assert.equal(s.person.rank, p.rank)
    assert.equal(s.person.domain, p.domain)
    assert.equal(s.person.era, p.era)
    assert.equal(a.primary, s.person.id)
    assert.equal(a.combo, `${s.person.id}|${p.lens}`)
    assert.equal(s.profile, null, 'the profile is read after the draw')
    assert.equal(s.neighbours.above?.rank ?? null, p.rank > 1 ? p.rank - 1 : null)
    assert.ok(a.reels.person!.sub!.startsWith(`#${p.rank} · `))
    assert.ok(a.rules.some((r) => r.tag === 'rank'))
    for (const r of a.rules) assert.ok(!hasEmDash(r.text), r.text)
  }

  // Locks keep the person, or keep the draw inside the domain.
  const first = draw({ randomizer: 'hundred', seed: 4, now: NOW })
  const fp = first.picks as HundredPicks
  for (let seed = 5; seed < 30; seed++) {
    assert.equal((draw({ randomizer: 'hundred', seed, now: NOW, prev: first, locks: ['person'] }).picks as HundredPicks).rank, fp.rank)
    assert.equal((draw({ randomizer: 'hundred', seed, now: NOW, prev: first, locks: ['domain'] }).picks as HundredPicks).domain, fp.domain)
    const era = draw({ randomizer: 'hundred', seed, now: NOW, prev: first, locks: ['era'] }).picks as HundredPicks
    assert.deepEqual([era.domain, era.era], [fp.domain, fp.era])
  }

  // The same domain twice in a row is re-drawn once.
  let redrawn = false
  for (let seed = 0; seed < 80 && !redrawn; seed++) {
    const fresh = draw({ randomizer: 'hundred', seed, now: NOW })
    const again = draw({ randomizer: 'hundred', seed, now: NOW, history: [entry(fresh, 1)] })
    redrawn = again.rules.some((r) => r.tag === 'balance' && /twice in a row/.test(r.text))
  }
  assert.ok(redrawn, 'the same-domain rule fires')

  // 30-day block: the only two people in a cell, both spun recently, lift to the one spun longest ago.
  {
    const cell = HUNDRED.people.filter((p) => p.domain === 'faith' && p.era === 'medieval')
    assert.deepEqual(cell.map((p) => p.name), ['Muhammad', 'Pope Urban II'])
    const fake = (rank: number, d: number) => {
      const r = draw({ randomizer: 'hundred', seed: 1, now: NOW, prev: { picks: { domain: 'faith', era: 'medieval', rank, lens: 'Without them' } }, locks: ['person'] })
      return entry(r, d)
    }
    const blockedOne = [fake(1, 5)]
    const blockedBoth = [fake(1, 5), fake(51, 20)]
    for (let seed = 0; seed < 40; seed++) {
      const r = draw({ randomizer: 'hundred', seed, now: NOW, history: blockedOne, prev: { picks: { domain: 'faith', era: 'medieval', rank: 51, lens: 'x' } }, locks: ['era'] })
      assert.equal((r.picks as HundredPicks).rank, 51, 'Muhammad is blocked for 30 days')
      const lifted = draw({ randomizer: 'hundred', seed, now: NOW, history: blockedBoth, prev: { picks: { domain: 'faith', era: 'medieval', rank: 51, lens: 'x' } }, locks: ['era'] })
      assert.equal((lifted.picks as HundredPicks).rank, 51, 'the block lifts to the one spun longest ago')
    }
  }

  // Sequence mode walks the ranking, wrapping from 100 to 1; a person lock wins over it.
  {
    const at = (rank: number) => entry(draw({ randomizer: 'hundred', seed: 2, now: NOW, prev: { picks: { domain: hundredByRank(rank)!.domain, era: hundredByRank(rank)!.era, rank, lens: 'Without them' } }, locks: ['person'] }), 1)
    const next = draw({ randomizer: 'hundred', seed: 9, now: NOW, history: [at(30)], sequence: true })
    assert.equal((next.picks as HundredPicks).rank, 31)
    assert.equal((next.subject as HundredSubject).sequence, true)
    assert.ok(next.rules.some((r) => r.tag === 'contested'), 'Shakespeare carries the authorship rule')
    assert.equal((draw({ randomizer: 'hundred', seed: 9, now: NOW, history: [at(100)], sequence: true }).picks as HundredPicks).rank, 1)
    const none = draw({ randomizer: 'hundred', seed: 9, now: NOW, sequence: true })
    assert.ok(none.rules.some((r) => r.tag === 'sequence' && /previous spin/.test(r.text)))
    const prev = draw({ randomizer: 'hundred', seed: 9, now: NOW, history: [at(30)] })
    const locked = draw({ randomizer: 'hundred', seed: 9, now: NOW, history: [at(30)], sequence: true, prev, locks: ['person'] })
    assert.equal((locked.picks as HundredPicks).rank, (prev.picks as HundredPicks).rank)
  }

  // 90-day block re-draws the lens; flags fire their rules.
  {
    const hitler = { domain: 'power', era: 'modern', rank: 39, lens: 'Without them' }
    const ran = draw({ randomizer: 'hundred', seed: 3, now: NOW, prev: { picks: hitler }, locks: ['person', 'lens'] })
    assert.equal((ran.picks as HundredPicks).lens, 'Without them')
    assert.ok(ran.rules.some((r) => r.tag === 'human cost'))
    // Six of the seven lenses ran with him inside 90 days: every draw ends on the seventh.
    const free = HUNDRED.lenses[HUNDRED.lenses.length - 1]!.name
    const history = HUNDRED.lenses.filter((l) => l.name !== free).map((l, i) => entry({ ...ran, combo: `adolf-hitler|${l.name}` }, 40 + i))
    let blocked = false
    for (let seed = 0; seed < 20; seed++) {
      const again = draw({ randomizer: 'hundred', seed, now: NOW, history, prev: { picks: hitler }, locks: ['person'] })
      assert.equal((again.picks as HundredPicks).lens, free)
      blocked ||= again.rules.some((r) => r.tag === '90 days' && r.kind === 'block')
    }
    assert.ok(blocked, 'the 90-day rule fires')
    const muhammad = draw({ randomizer: 'hundred', seed: 3, now: NOW, prev: { picks: { domain: 'faith', era: 'medieval', rank: 1, lens: 'x' } }, locks: ['person'] })
    assert.ok(muhammad.rules.some((r) => r.tag === 'depiction'))
    assert.ok(muhammad.rules.some((r) => r.tag === 'faith'))
    const moses = draw({ randomizer: 'hundred', seed: 3, now: NOW, prev: { picks: { domain: 'faith', era: 'ancient', rank: 15, lens: 'x' } }, locks: ['person'] })
    assert.ok(moses.rules.some((r) => r.tag === 'historicity'))
  }

  // Profile mappings on recorded Wikidata, Wikipedia and pageviews shapes.
  assert.deepEqual(formatWikidataTime('+1643-01-04T00:00:00Z', 11), { date: '4 January 1643', year: 1643 })
  assert.deepEqual(formatWikidataTime('-0383-01-01T00:00:00Z', 9), { date: '384 BCE', year: -383 })
  assert.deepEqual(formatWikidataTime('-0500-01-01T00:00:00Z', 7), { date: 'c. 6th century BCE', year: -500 })
  assert.deepEqual(formatWikidataTime('+1640-01-01T00:00:00Z', 8), { date: 'c. 1640s', year: 1640 })
  assert.equal(formatWikidataTime('nonsense', 11), null)
  assert.deepEqual(parsePoint('Point(-0.630556 52.809167)'), { lat: 52.809167, lon: -0.630556 })
  assert.equal(parsePoint(undefined), null)
  assert.equal(commonsFilePage('https://commons.wikimedia.org/wiki/Special:FilePath/A%20b.jpg'), 'https://commons.wikimedia.org/wiki/File:A%20b.jpg')
  const v = (value: string) => ({ value })
  const newtonRows = [
    { desc: v('English mathematician'), birth: v('+1642-01-01T00:00:00Z'), birthPrec: v('9'), death: v('+1727-03-31T00:00:00Z'), deathPrec: v('11'), bpLabel: v('Woolsthorpe Manor'), bpCoord: v('Point(-0.63 52.81)'), dpLabel: v('Kensington'), image: v('http://commons.wikimedia.org/wiki/Special:FilePath/N.jpg'), sitelinks: v('303') },
    { birth: v('+1643-01-04T00:00:00Z'), birthPrec: v('11'), death: v('+1727-01-01T00:00:00Z'), deathPrec: v('9') },
    { birth: v('+1001-01-01T00:00:00Z'), birthPrec: v('6') },
  ]
  const newton = profileFromSparql(newtonRows)
  assert.equal(newton.born!.date, '1642 or 4 January 1643 (sources differ)', 'each year once, coarse values dropped')
  assert.equal(newton.died!.date, '31 March 1727', 'the most precise value of a year')
  assert.deepEqual([newton.born!.lat, newton.born!.lon, newton.died!.lat], [52.81, -0.63, null])
  assert.equal(newton.image, 'https://commons.wikimedia.org/wiki/Special:FilePath/N.jpg')
  assert.equal(newton.sitelinks, 303)
  const blank = profileFromSparql([{ birth: v('-0627-01-01T00:00:00Z'), birthPrec: v('9'), bpLabel: v('http://www.wikidata.org/.well-known/genid/abc') }])
  assert.deepEqual(blank.born, { date: '628 BCE', year: -627, place: null, lat: null, lon: null })
  assert.equal(profileFromSparql([]).born, null)
  assert.deepEqual(pageviewWindow(new Date('2026-10-27T06:00:00Z')), { start: '2025100100', end: '2026090100' })
  assert.deepEqual(pageviewsFromBody({ items: [{ timestamp: '2026090100', views: 5 }, { timestamp: '2025100100', views: 9 }, { views: 1 }] }), [
    { month: '2025-10', views: 9 },
    { month: '2026-09', views: 5 },
  ])

  const months = (views: number[]) => views.map((v, i) => ({ month: `2026-${String(i + 1).padStart(2, '0')}`, views: v }))
  assert.deepEqual(completeMonths(months([50, 60, 55, 2])), { series: months([50, 60, 55]), dropped: '2026-04' })
  assert.deepEqual(completeMonths(months([50, 60, 55, 40])).dropped, null)
  assert.deepEqual(completeMonths(months([50, 2])).dropped, null, 'too short to judge')

  // The loader on a fake API: every source read; a portrait withheld; failures recorded, never thrown.
  pending.push(
    (async () => {
      const fakeFetch = (async (input: string | URL | Request) => {
        const url = String(input)
        if (url.startsWith('https://query.wikidata.org/')) return Response.json({ results: { bindings: newtonRows } })
        if (url.includes('/page/summary/')) return Response.json({ extract: ' Sir Isaac Newton was a polymath. ', content_urls: { desktop: { page: 'https://en.wikipedia.org/wiki/Isaac_Newton' } } })
        if (url.includes('/pageviews/')) return Response.json({ items: [{ timestamp: '2026080100', views: 146615 }] })
        return new Response('nope', { status: 404 })
      }) as typeof fetch
      const newtonP = hundredByRank(2)!
      const prof = await loadHundredProfile(newtonP, { fetch: fakeFetch, now: NOW })
      assert.deepEqual([prof.sources.wikidata, prof.sources.wikipedia, prof.sources.pageviews], ['ok', 'ok', 'ok'])
      assert.equal(prof.extract, 'Sir Isaac Newton was a polymath.')
      assert.equal(prof.imagePage, 'https://commons.wikimedia.org/wiki/File:N.jpg')
      assert.deepEqual(prof.pageviews, [{ month: '2026-08', views: 146615 }])
      assert.equal(prof.wikidataUrl, `https://www.wikidata.org/wiki/${newtonP.wikidata}`)
      const withheld = await loadHundredProfile(hundredByRank(1)!, { fetch: fakeFetch, now: NOW })
      assert.equal(withheld.image, null)
      assert.equal(withheld.imagePage, null)
      assert.ok(withheld.sources.notes.some((n) => /withheld/.test(n)))
      const down = await loadHundredProfile(newtonP, { fetch: (async () => new Response('down', { status: 503 })) as typeof fetch, now: NOW })
      assert.deepEqual([down.sources.wikidata, down.sources.wikipedia, down.sources.pageviews], ['failed', 'failed', 'failed'])
      assert.equal(down.sources.errors.length, 3)
      assert.equal(down.wikipediaUrl, 'https://en.wikipedia.org/wiki/Isaac_Newton')

      // The brief with a profile: the life, the pageviews, the credit, no portrait for the Prophet.
      const spin = asSpin(draw({ randomizer: 'hundred', seed: 1, now: NOW, prev: { picks: { domain: 'science', era: 'early-modern', rank: 2, lens: 'Reach in numbers' } }, locks: ['person', 'lens'] }))
      const withProfile = asSpin(spin, { subject: { ...(spin.subject as HundredSubject), profile: prof } })
      const brief = assignmentSection(withProfile)
      assert.ok(brief.includes('#2 of 100'))
      assert.ok(brief.includes('2026-08: 146,615'))
      assert.ok(brief.includes('Woolsthorpe Manor'))
      assert.ok(brief.includes(hundredCreditLine(withProfile.subject as HundredSubject)))
      assert.ok(researchStub(withProfile).includes('146615'))
      const prophet = asSpin(draw({ randomizer: 'hundred', seed: 1, now: NOW, prev: { picks: { domain: 'faith', era: 'medieval', rank: 1, lens: 'x' } }, locks: ['person'] }))
      const prophetBrief = assignmentSection(asSpin(prophet, { subject: { ...(prophet.subject as HundredSubject), profile: withheld as HundredProfile } }))
      assert.ok(/No portrait, figure or likeness of Muhammad/.test(prophetBrief))
      assert.ok(!prophetBrief.includes('Special:FilePath'))
      for (const s of [brief, prophetBrief, formatSection(withProfile)]) assert.ok(!hasEmDash(s))
    })(),
  )
}

// The Evidence Desk: the committed collection, then the draw (pure, one pass) and the record mapping (no network).
{
  assert.equal(EVIDENCE.studies.length, 83)
  assert.deepEqual(EVIDENCE.studies.map((x) => x.n), Array.from({ length: 83 }, (_, i) => i + 1))
  assert.equal(new Set(EVIDENCE.studies.map((x) => x.id)).size, 83)
  assert.equal(new Set(EVIDENCE.studies.map((x) => x.label)).size, 83, 'labels are unique (a/b suffixes)')
  assert.equal(EVIDENCE.themes.length, 7)
  for (const x of EVIDENCE.studies) {
    assert.ok(EVIDENCE.themes.some((t) => t.id === x.theme), `#${x.n}: theme`)
    assert.ok(EVIDENCE.designs.some((d) => d.id === x.design), `#${x.n}: design`)
    assert.ok(x.findings.length > 20, `#${x.n}: findings`)
    assert.ok(!/\\\[|\*\*/.test(x.findings + x.citation), `#${x.n}: markdown left in the text`)
    assert.ok(x.url || x.note, `#${x.n}: a link or a note saying where to find it`)
    for (const r of x.related) assert.ok(evidenceByNumber(r)?.related.includes(x.n), `#${x.n} -> #${r} is linked both ways`)
    if (x.flags.includes('replication') || x.flags.includes('correction')) assert.ok(x.note, `#${x.n}: a flag that needs a note`)
  }
  for (const t of EVIDENCE.themes) assert.ok(evidenceDesigns(t.id).length > 0, t.name)
  assert.equal(evidenceByNumber(2)!.label, 'Orben & Przybylski 2019')
  assert.ok(evidenceByNumber(2)!.related.includes(3), '#2 and #3 are a debate')
  assert.ok(evidenceByNumber(23)!.flags.includes('preprint'))
  assert.ok(evidenceByNumber(31)!.flags.includes('replication'))
  assert.deepEqual([evidenceByNumber(40)!.label, evidenceByNumber(41)!.label], ['Guess et al. 2023a', 'Guess et al. 2023b'])
  assert.equal(EVIDENCE.lenses.length, Object.keys(EVIDENCE_LENS_METRICS).length)
  for (const l of EVIDENCE.lenses) assert.ok(EVIDENCE_LENS_METRICS[l.name], `metrics for ${l.name}`)
  assert.equal(reelPool('evidence', 'study').length, 83)
  assert.deepEqual(normalizeLocks('evidence', ['study']), ['theme', 'design', 'study'])

  // Determinism; the study sits in the drawn theme and design; the reels and rules say so.
  for (let seed = 0; seed < 60; seed++) {
    const a = draw({ randomizer: 'evidence', seed, now: NOW })
    assert.deepEqual(a, draw({ randomizer: 'evidence', seed, now: NOW }))
    const s = a.subject as EvidenceSubject
    const p = a.picks as EvidencePicks
    assert.equal(s.study.n, p.study)
    assert.equal(s.study.theme, p.theme)
    assert.equal(s.study.design, p.design)
    assert.equal(a.primary, s.study.id)
    assert.equal(a.combo, `${s.study.id}|${p.lens}`)
    assert.equal(s.record, null, 'the record is read after the draw')
    assert.deepEqual(s.related.map((x) => x.n), s.study.related)
    assert.ok(a.reels.study!.sub!.startsWith(`#${p.study} · `))
    assert.ok(a.rules.some((r) => r.tag === 'evidence') && a.rules.some((r) => r.tag === 'design'))
    for (const r of a.rules) assert.ok(!hasEmDash(r.text), r.text)
  }

  // Every theme comes up, the big ones more often but not in proportion.
  {
    const counts = new Map<string, number>()
    for (let seed = 0; seed < 1400; seed++) {
      const t = (draw({ randomizer: 'evidence', seed, now: NOW }).picks as EvidencePicks).theme
      counts.set(t, (counts.get(t) ?? 0) + 1)
    }
    assert.equal(counts.size, 7)
    assert.ok(counts.get('mental-health')! > counts.get('benefits')!)
    assert.ok(counts.get('mental-health')! / counts.get('benefits')! < 25 / 3, 'square-root weighting, not proportional')
  }

  // Locks keep the study, or keep the draw inside the theme.
  const first = draw({ randomizer: 'evidence', seed: 4, now: NOW })
  const fp = first.picks as EvidencePicks
  for (let seed = 5; seed < 30; seed++) {
    assert.equal((draw({ randomizer: 'evidence', seed, now: NOW, prev: first, locks: ['study'] }).picks as EvidencePicks).study, fp.study)
    assert.equal((draw({ randomizer: 'evidence', seed, now: NOW, prev: first, locks: ['theme'] }).picks as EvidencePicks).theme, fp.theme)
    const d = draw({ randomizer: 'evidence', seed, now: NOW, prev: first, locks: ['design'] }).picks as EvidencePicks
    assert.deepEqual([d.theme, d.design], [fp.theme, fp.design])
  }

  // The same theme twice in a row is re-drawn once.
  let redrawn = false
  for (let seed = 0; seed < 80 && !redrawn; seed++) {
    const fresh = draw({ randomizer: 'evidence', seed, now: NOW })
    const again = draw({ randomizer: 'evidence', seed, now: NOW, history: [entry(fresh, 1)] })
    redrawn = again.rules.some((r) => r.tag === 'balance' && /twice in a row/.test(r.text))
  }
  assert.ok(redrawn, 'the same-theme rule fires')

  // Sequence mode follows the debate to a linked study; without links or a previous spin it draws fresh; a lock wins.
  {
    const at = (n: number, d = 1) => {
      const x = evidenceByNumber(n)!
      return entry(draw({ randomizer: 'evidence', seed: 2, now: NOW, prev: { picks: { theme: x.theme, design: x.design, study: n, lens: 'Since then' } }, locks: ['study'] }), d)
    }
    for (let seed = 0; seed < 30; seed++) {
      const next = draw({ randomizer: 'evidence', seed, now: NOW, history: [at(2)], sequence: true })
      assert.ok(evidenceByNumber(2)!.related.includes((next.picks as EvidencePicks).study), 'a study linked to #2')
      assert.equal((next.subject as EvidenceSubject).from, 2)
    }
    // #3 is #2's only unblocked link once the others were spun recently.
    const others = evidenceByNumber(2)!.related.filter((n) => n !== 3)
    const r = draw({ randomizer: 'evidence', seed: 3, now: NOW, history: [...others.map((n) => at(n, 3)), at(2)], sequence: true })
    assert.equal((r.picks as EvidencePicks).study, 3)
    const none = draw({ randomizer: 'evidence', seed: 9, now: NOW, sequence: true })
    assert.ok(none.rules.some((x) => x.tag === 'sequence' && /previous spin/.test(x.text)))
    const prev = draw({ randomizer: 'evidence', seed: 9, now: NOW, history: [at(2)] })
    const locked = draw({ randomizer: 'evidence', seed: 9, now: NOW, history: [at(2)], sequence: true, prev, locks: ['study'] })
    assert.equal((locked.picks as EvidencePicks).study, (prev.picks as EvidencePicks).study)
  }

  // 90-day block re-draws the lens; flags fire their rules.
  {
    const x = evidenceByNumber(14)!
    const picks = { theme: x.theme, design: x.design, study: 14, lens: 'Since then' }
    const ran = entry(draw({ randomizer: 'evidence', seed: 1, now: NOW, prev: { picks }, locks: ['study', 'lens'] }), 40)
    for (let seed = 0; seed < 20; seed++) {
      const r = draw({ randomizer: 'evidence', seed, now: NOW, history: [ran], prev: { picks }, locks: ['study'] })
      if (r.rules.some((q) => q.tag === '90 days')) assert.notEqual((r.picks as EvidencePicks).lens, 'Since then', 'the lens is re-drawn')
      else assert.notEqual((r.picks as EvidencePicks).lens, 'Since then', 'only a fresh lens is drawn without the rule')
    }
    const suicide = draw({ randomizer: 'evidence', seed: 1, now: NOW, prev: { picks }, locks: ['study'] })
    assert.ok(suicide.rules.some((q) => q.tag === 'safe messaging'))
    const corr = draw({ randomizer: 'evidence', seed: 1, now: NOW, prev: { picks: { ...picks, study: 23 } }, locks: ['study'] }).rules
    assert.ok(corr.some((q) => q.tag === 'not peer-reviewed') && corr.some((q) => q.tag === 'contested'))
    const obs = draw({ randomizer: 'evidence', seed: 1, now: NOW, prev: { picks: { ...picks, study: 2 } }, locks: ['study'] }).rules.find((q) => q.tag === 'design')!
    assert.match(obs.text, /never "causes"/)
    const exp = draw({ randomizer: 'evidence', seed: 1, now: NOW, prev: { picks: { ...picks, study: 18 } }, locks: ['study'] }).rules.find((q) => q.tag === 'design')!
    assert.match(exp.text, /may say "caused"/)
  }

  // The record: OpenAlex's shape mapped, a mismatched title noted, a study without a DOI skipped, a failure recorded.
  {
    const o: OpenAlexWork = {
      id: 'https://openalex.org/W2911168426',
      doi: 'https://doi.org/10.1038/s41562-018-0506-1',
      title: 'The association between adolescent well-being and digital technology use',
      publication_year: 2019,
      cited_by_count: 1502,
      fwci: 377.26312,
      citation_normalized_percentile: { is_in_top_1_percent: true },
      open_access: { is_oa: false, oa_status: 'closed', oa_url: null },
      is_retracted: false,
      type: 'article',
      primary_location: { source: { display_name: 'Nature Human Behaviour' } },
      counts_by_year: [
        { year: 2020, cited_by_count: 210 },
        { year: 2019, cited_by_count: 97 },
      ],
    }
    const rec = recordFromOpenAlex(o, '2026-11-02T00:00:00Z', null)
    assert.equal(rec.doi, '10.1038/s41562-018-0506-1')
    assert.equal(rec.fwci, 377.26)
    assert.deepEqual(rec.countsByYear.map((c) => c.year), [2019, 2020])
    assert.equal(rec.venue, 'Nature Human Behaviour')
    assert.ok(titleOverlap('The association between adolescent well-being and digital technology use', rec.title!) > 0.9)
    assert.ok(titleOverlap('Fake news on Twitter during the 2016 election', rec.title!) < 0.5)

    const ok = (body: unknown, status = 200) => async () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
    const env = { openalexKey: null, email: null }
    pending.push(
      (async () => {
        const seen: string[] = []
        const fake = (async (url: string) => {
          seen.push(String(url))
          return ok(o)()
        }) as typeof fetch
        const got = await loadEvidenceRecord(evidenceByNumber(2)!, { fetch: fake, env, now: new Date('2026-11-02T00:00:00Z') })
        assert.equal(got.citedBy, 1502)
        assert.equal(got.sources.openalex, 'ok')
        assert.equal(got.sources.unpaywall, 'skipped')
        assert.ok(seen[0]!.includes(`/works/${evidenceByNumber(2)!.openalex}`), 'looks up by the resolved OpenAlex id')

        const wrong = await loadEvidenceRecord({ ...evidenceByNumber(35)!, openalex: null }, { fetch: (async () => ok(o)()) as typeof fetch, env })
        assert.ok(wrong.sources.notes.some((n) => /check the DOI/.test(n)))

        const noDoi = await loadEvidenceRecord(evidenceByNumber(26)!, { fetch: (async () => { throw new Error('no call') }) as typeof fetch, env })
        assert.equal(noDoi.sources.openalex, 'skipped')
        assert.ok(noDoi.sources.notes.length > 0)

        const broken = await loadEvidenceRecord(evidenceByNumber(2)!, { fetch: (async () => ok({}, 503)()) as typeof fetch, env })
        assert.equal(broken.sources.openalex, 'failed')
        assert.equal(broken.citedBy, null)
      })(),
    )

    const drawn = draw({ randomizer: 'evidence', seed: 3, now: NOW })
    const sub = { ...(drawn.subject as EvidenceSubject), record: rec }
    assert.ok(evidenceCreditLine(sub).includes('OpenAlex'))
    assert.ok(evidenceCreditLine({ ...sub, record: null }).startsWith('Credit: "Study: '))
  }
}

// The Frontier Desk: the dataset, the pool mapping, the draw (pure, one pass over a pool) and the record (no network).
const FR_AREAS = ['reason', 'arch', 'infer', 'multi', 'align', 'evalb']
const frRow = (i: number, area: string, ageDays: number, extra: Record<string, unknown> = {}) => ({
  arxiv_id: `2610.${String(10000 + i)}`,
  title: `Paper ${i} on ${area}`,
  abstract: 'We show a thing.',
  authors: 'Novak, Adeyemi, Sørensen',
  affiliations: 'Example Lab',
  kind: i % 3 === 0 ? 'lab' : 'academic',
  category: 'cs.LG',
  area,
  bench: i % 2 ? 'GPQA' : null,
  baseline: i % 2 ? 60 : null,
  result: i % 2 ? 64.5 : null,
  unit: i % 2 ? 'pts' : null,
  compute_bucket: i % 4,
  scale: '7B-class',
  weights_released: i % 5 === 0,
  code_released: i % 2 === 0,
  why: 'It moves the frontier a little.',
  tags: [`t${i % 7}`, area],
  importance: (i % 5) + 1,
  published_at: daysAgo(ageDays),
  ...extra,
})
// Every area gets papers in every window, and "reason" is the busy one.
const FR_ROWS = [
  ...FR_AREAS.flatMap((a, k) => [frRow(k * 10 + 1, a, 2), frRow(k * 10 + 2, a, 12), frRow(k * 10 + 3, a, 90)]),
  ...Array.from({ length: 20 }, (_, j) => frRow(100 + j, 'reason', 1 + j * 9)),
  frRow(200, 'align', 40, { area: 'not-an-area' }),
  { arxiv_id: '2610.99999', title: '', published_at: daysAgo(3) },
]
const FR_EDITIONS = [
  { edition_date: '2026-10-04', paper_ids: ['2610.10001', '2610.10011'] },
  { edition_date: '2026-10-03', paper_ids: ['2610.10001'] },
]
const FR_POOL = frontierPoolFromRows(FR_ROWS, FR_EDITIONS, { asOf: NOW.toISOString(), windowDays: 365 })
{
  assert.deepEqual(FRONTIER.areas.map((a) => a.id), FR_AREAS, 'the areas match dc_papers.area')
  assert.equal(FRONTIER.lenses.length, Object.keys(FRONTIER_LENS_METRICS).length)
  for (const l of FRONTIER.lenses) assert.ok(FRONTIER_LENS_METRICS[l.name], `metrics for ${l.name}`)
  assert.equal(reelPool('frontier', 'area').length, 6)
  assert.deepEqual(reelPool('frontier', 'paper', ['A']), ['A'])
  assert.deepEqual(normalizeLocks('frontier', ['paper']), ['area', 'window', 'paper'])
  assert.equal(frontierWindowOf({ publishedAt: daysAgo(2) }, NOW.getTime()).id, 'week')
  assert.equal(frontierWindowOf({ publishedAt: daysAgo(7) }, NOW.getTime()).id, 'month')
  assert.equal(frontierWindowOf({ publishedAt: daysAgo(31) }, NOW.getTime()).id, 'archive')

  // The pool: rows without a title dropped, newest first, featured editions attached and sorted.
  assert.equal(FR_POOL.papers.length, FR_ROWS.length - 1)
  assert.ok(FR_POOL.papers.every((p, i, a) => i === 0 || a[i - 1]!.publishedAt >= p.publishedAt))
  assert.deepEqual(FR_POOL.papers.find((p) => p.arxivId === '2610.10001')!.editions, ['2026-10-03', '2026-10-04'])
  assert.equal(FR_POOL.papers.find((p) => p.arxivId === '2610.10002')!.baseline, null)
  assert.equal(FR_POOL.editionsRead, 2)

  assert.throws(() => draw({ randomizer: 'frontier', seed: 1, now: NOW }), /ingest-dc-papers/)
  assert.throws(() => draw({ randomizer: 'frontier', seed: 1, now: NOW, frontierPool: { ...FR_POOL, papers: [] } }), /none were found/)

  const spinFr = (input: Omit<Parameters<typeof draw>[0], 'randomizer' | 'frontierPool'>) => draw({ randomizer: 'frontier', frontierPool: FR_POOL, ...input })

  // Determinism; the paper sits in the drawn area and window; the reels, rules and subject say so.
  for (let seed = 0; seed < 60; seed++) {
    const a = spinFr({ seed, now: NOW })
    assert.deepEqual(a, spinFr({ seed, now: NOW }))
    const s = a.subject as FrontierSubject
    const p = a.picks as FrontierPicks
    assert.equal(s.paper.arxivId, p.paper)
    assert.equal(s.paper.area, p.area)
    assert.notEqual(s.paper.area, 'not-an-area', 'a paper with an unknown area is never drawn')
    assert.equal(frontierWindowOf(s.paper, NOW.getTime()).id, p.window)
    assert.equal(a.primary, p.paper)
    assert.equal(a.combo, `${p.paper}|${p.lens}`)
    assert.equal(s.record, null, 'the record is read after the draw')
    assert.ok(!s.related.some((x) => x.arxivId === p.paper))
    assert.ok(a.reels.paper!.sub!.startsWith(`${p.paper} · `))
    assert.ok(a.rules.some((r) => r.tag === 'preprint') && a.rules.some((r) => r.tag === 'gate'))
    for (const r of a.rules) assert.ok(!hasEmDash(r.text), r.text)
  }

  // Every area comes up; the busy one more often but not in proportion.
  {
    const counts = new Map<string, number>()
    for (let seed = 0; seed < 1200; seed++) {
      const t = (spinFr({ seed, now: NOW }).picks as FrontierPicks).area
      counts.set(t, (counts.get(t) ?? 0) + 1)
    }
    assert.equal(counts.size, 6)
    assert.ok(counts.get('reason')! > counts.get('multi')!)
    assert.ok(counts.get('reason')! / counts.get('multi')! < 23 / 3, 'square-root weighting, not proportional')
  }

  // Locks keep the paper, or keep the draw inside the area and window.
  const first = spinFr({ seed: 4, now: NOW })
  const fp = first.picks as FrontierPicks
  for (let seed = 5; seed < 30; seed++) {
    assert.equal((spinFr({ seed, now: NOW, prev: first, locks: ['paper'] }).picks as FrontierPicks).paper, fp.paper)
    assert.equal((spinFr({ seed, now: NOW, prev: first, locks: ['area'] }).picks as FrontierPicks).area, fp.area)
    const d = spinFr({ seed, now: NOW, prev: first, locks: ['window'] }).picks as FrontierPicks
    assert.deepEqual([d.area, d.window], [fp.area, fp.window])
  }
  // A locked paper that has left the pool is ignored, with a warning.
  const gone = spinFr({ seed: 5, now: NOW, prev: { picks: { ...fp, paper: '1901.00001' } }, locks: ['paper'] })
  assert.ok(gone.rules.some((r) => r.tag === 'lock' && /no longer in the pool/.test(r.text)))

  // A paper is drawn once: in a cell of two, the unspun one; with both spun, the one spun longest ago.
  {
    const multiWeek = FR_POOL.papers.filter((p) => p.area === 'multi' && frontierWindowOf(p, NOW.getTime()).id === 'week').map((p) => p.arxivId)
    assert.equal(multiWeek.length, 1)
    const cell = { picks: { area: 'multi', window: 'week', paper: multiWeek[0]!, lens: 'Hype check' } }
    const spunAt = (paper: string, d: number) => entry(spinFr({ seed: 1, now: NOW, prev: { picks: { ...cell.picks, paper } }, locks: ['paper'] }), d)
    // multi has one paper per window, so "week" holds only that one: once spun, the block lifts back to it.
    const solo = spinFr({ seed: 2, now: NOW, prev: cell, locks: ['window'], history: [spunAt(multiWeek[0]!, 10)] })
    assert.equal((solo.picks as FrontierPicks).paper, multiWeek[0])
    assert.ok(solo.rules.some((r) => r.tag === '90 days' && /lifted/.test(r.text)))
    // reason (This week) has several: a spun one is left out.
    const reasonWeek = FR_POOL.papers.filter((p) => p.area === 'reason' && frontierWindowOf(p, NOW.getTime()).id === 'week').map((p) => p.arxivId)
    assert.ok(reasonWeek.length >= 2)
    const hist = reasonWeek.slice(1).map((id, i) => spunAt(id, 5 + i))
    for (let seed = 0; seed < 20; seed++) {
      const r = spinFr({ seed, now: NOW, prev: { picks: { area: 'reason', window: 'week', paper: reasonWeek[0]!, lens: 'Hype check' } }, locks: ['window'], history: hist })
      assert.equal((r.picks as FrontierPicks).paper, reasonWeek[0])
    }
  }

  // The same area twice in a row is re-drawn once.
  let redrawn = false
  for (let seed = 0; seed < 80 && !redrawn; seed++) {
    const fresh = spinFr({ seed, now: NOW })
    redrawn = spinFr({ seed, now: NOW, history: [entry(fresh, 1)] }).rules.some((r) => r.tag === 'balance' && /twice in a row/.test(r.text))
  }
  assert.ok(redrawn, 'the same-area rule fires')

  // Sequence mode follows the thread to a paper sharing tags or the benchmark; without a previous spin it draws fresh; a lock wins.
  {
    const origin = FR_POOL.papers.find((p) => p.arxivId === '2610.10001')!
    const at = entry(spinFr({ seed: 2, now: NOW, prev: { picks: { area: 'reason', window: 'week', paper: origin.arxivId, lens: 'Hype check' } }, locks: ['paper'] }), 1)
    for (let seed = 0; seed < 30; seed++) {
      const next = spinFr({ seed, now: NOW, history: [at], sequence: true })
      const p = (next.subject as FrontierSubject).paper
      assert.notEqual(p.arxivId, origin.arxivId)
      assert.ok(p.tags.some((t) => origin.tags.includes(t)) || (p.bench && p.bench === origin.bench), 'shares a tag or the benchmark')
      assert.equal((next.subject as FrontierSubject).from, origin.arxivId)
    }
    const none = spinFr({ seed: 9, now: NOW, sequence: true })
    assert.ok(none.rules.some((x) => x.tag === 'sequence' && /previous spin/.test(x.text)))
    const prev = spinFr({ seed: 9, now: NOW, history: [at] })
    const locked = spinFr({ seed: 9, now: NOW, history: [at], sequence: true, prev, locks: ['paper'] })
    assert.equal((locked.picks as FrontierPicks).paper, (prev.picks as FrontierPicks).paper)
  }

  // 90-day (paper, lens) block re-draws the lens; the featured paper fires the edition rule.
  {
    const picks = { area: 'reason', window: 'week', paper: '2610.10001', lens: 'Hype check' }
    const ran = entry(spinFr({ seed: 1, now: NOW, prev: { picks }, locks: ['paper', 'lens'] }), 40)
    for (let seed = 0; seed < 20; seed++) {
      assert.notEqual((spinFr({ seed, now: NOW, history: [ran], prev: { picks }, locks: ['paper'] }).picks as FrontierPicks).lens, 'Hype check')
    }
    const ed = spinFr({ seed: 1, now: NOW, prev: { picks }, locks: ['paper'] })
    assert.ok(ed.rules.some((q) => q.tag === 'edition' && /2026-10-03 and 2026-10-04/.test(q.text)))
    assert.ok(ed.rules.some((q) => q.tag === 'benchmark' && /60 to 64.5 pts on GPQA/.test(q.text)))
    assert.ok(ed.rules.some((q) => q.tag === 'fresh'))
  }

  // arXiv's Atom answer and the record: a revised, published paper; OpenAlex without a record; a failure.
  {
    const atom = `<?xml version="1.0"?><feed><id>http://arxiv.org/api/x</id><entry><id>http://arxiv.org/abs/2610.10001v3</id><updated>2026-10-20T10:00:00Z</updated><title>Paper 1</title><arxiv:comment xmlns:arxiv="http://arxiv.org/schemas/atom">Accepted at NeurIPS 2026 &amp; code released</arxiv:comment><arxiv:journal_ref xmlns:arxiv="http://arxiv.org/schemas/atom">NeurIPS 2026</arxiv:journal_ref><arxiv:doi xmlns:arxiv="http://arxiv.org/schemas/atom">10.1000/xyz</arxiv:doi></entry></feed>`
    const e = arxivEntryFromAtom(atom, '2610.10001')!
    assert.deepEqual(e, { version: 3, updated: '2026-10-20T10:00:00Z', journalRef: 'NeurIPS 2026', doi: '10.1000/xyz', comment: 'Accepted at NeurIPS 2026 & code released' })
    assert.equal(arxivEntryFromAtom(atom, '2610.10002'), null)
    const env = { openalexKey: null, email: null }
    const paper = FR_POOL.papers.find((p) => p.arxivId === '2610.10001')!
    pending.push(
      (async () => {
        const seen: string[] = []
        const fake = (async (url: string) => {
          seen.push(String(url))
          if (String(url).includes('arxiv.org')) return new Response(atom, { status: 200 })
          return new Response(JSON.stringify({ id: 'https://openalex.org/W1', cited_by_count: 12, counts_by_year: [{ year: 2026, cited_by_count: 12 }] }), { status: 200 })
        }) as typeof fetch
        const rec = await loadFrontierRecord(paper, { fetch: fake, env, now: NOW })
        assert.equal(rec.version, 3)
        assert.equal(rec.journalRef, 'NeurIPS 2026')
        assert.equal(rec.citedBy, 12)
        assert.equal(rec.openalexUrl, 'https://openalex.org/W1')
        assert.deepEqual([rec.sources.arxiv, rec.sources.openalex], ['ok', 'ok'])
        assert.ok(seen.some((u) => u.includes('doi%3A10.48550%2Farxiv.2610.10001') || u.includes('doi:10.48550%2Farxiv.2610.10001')), 'OpenAlex by the arXiv DOI')
        assert.ok(rec.sources.notes.some((n) => /v3/.test(n)))

        const missing = await loadFrontierRecord(paper, { fetch: (async (url: string) => (String(url).includes('arxiv.org') ? new Response(atom) : new Response('{}', { status: 404 }))) as typeof fetch, env })
        assert.equal(missing.sources.openalex, 'skipped')
        assert.equal(missing.citedBy, null)

        const broken = await loadFrontierRecord(paper, { fetch: (async () => new Response('x', { status: 503 })) as typeof fetch, env })
        assert.deepEqual([broken.sources.arxiv, broken.sources.openalex], ['failed', 'failed'])
        assert.equal(broken.sources.errors.length, 2)

        const drawn = spinFr({ seed: 3, now: NOW })
        const sub = { ...(drawn.subject as FrontierSubject), record: rec }
        assert.ok(frontierCreditLine(sub).includes('OpenAlex') && frontierCreditLine(sub).includes('https://arxiv.org/abs/'))
        assert.ok(!frontierCreditLine({ ...sub, record: null }).includes('OpenAlex'))
        const brief = assignmentSection(asSpin({ ...drawn, subject: sub }))
        assert.ok(brief.includes('Published since') && brief.includes('Now at v3'))
      })(),
    )
  }
}

// The Curious Desk: the dataset, the pool mapping, the draw (pure, one pass over a pool of approved claims) and the record (no network).
const CU_ERAS = ['antiquity', 'medieval', 'early-modern', 'long-19th', 'world-wars', 'postwar', 'late-20th', 'recent']
const CU_THEMES = ['film-tv', 'science-invention', 'war-peace']
const cuRow = (i: number, era: string, theme: string, grade: string, extra: Partial<CuriousPoolRow> = {}): CuriousPoolRow => ({
  id: `00000000-0000-4000-8000-0000000${String(10000 + i).slice(-5)}`,
  text: `Claim ${i}: in ${era} someone did a ${theme} thing for the first time, reportedly in ${1900 + (i % 100)}.`,
  kind: i % 4 === 0 ? 'anecdote' : i % 4 === 1 ? 'number' : i % 4 === 2 ? 'quote' : 'fact',
  subject: `Subject ${i}`,
  era,
  theme,
  region: i % 2 ? 'europe' : 'south-asia',
  year_from: 1900 + (i % 100),
  grade,
  score: { A: 0.8, B: 0.6, C: 0.45, D: 0.3, E: 0.1 }[grade] ?? 0.5,
  score_features: { notes: [`note for ${i}`] },
  flags: [],
  evidence_quote: `did a ${theme} thing for the first time`,
  approved_at: daysAgo(i % 30),
  document_id: `d${i}`,
  source_id: i % 3 === 0 ? 'loc' : 'gdelt',
  document_title: `Document ${i}`,
  publisher: i % 3 === 0 ? 'Chronicling America' : `outlet${i % 5}.example`,
  canonical_url: `https://outlet${i % 5}.example/story/${i}`,
  published_at: daysAgo(i % 30 + 1),
  n_sources: 1 + (i % 4),
  n_groups: 1 + (i % 3),
  n_primary: i % 3 === 0 ? 1 : 0,
  n_derived: i % 4 === 3 ? 4 : 0,
  n_contradicts: 0,
  entities: [`Entity ${i % 6}`, `Place ${i % 4}`],
  ...extra,
})
const CU_ROWS: CuriousPoolRow[] = [
  ...CU_ERAS.flatMap((e, k) => CU_THEMES.flatMap((t, j) => [cuRow(k * 10 + j * 3 + 1, e, t, 'A'), cuRow(k * 10 + j * 3 + 2, e, t, 'C')])),
  // The late twentieth century is the busy era.
  ...Array.from({ length: 12 }, (_, j) => cuRow(300 + j, 'late-20th', 'film-tv', j % 2 ? 'B' : 'D')),
  // One contradicted claim, one widely repeated single-lineage claim, one undated, one with references.
  cuRow(400, 'postwar', 'war-peace', 'E', { flags: ['contradiction'], n_contradicts: 1 }),
  cuRow(401, 'postwar', 'war-peace', 'D', { n_sources: 5, n_groups: 1, n_derived: 4, is_anonymous: true, is_hearsay: true, flags: ['anonymous-repetition', 'unverified-popular'] }),
  cuRow(402, 'undated', 'film-tv', 'C', { year_from: null, era: null }),
  cuRow(403, 'late-20th', 'film-tv', 'A', { entities: ['Disco Dancer', 'Soviet Union'], archive_url: null }),
  // Dropped: no text, no quote.
  { id: 'x', text: '', kind: 'fact', evidence_quote: '', document_id: 'd', source_id: 'gdelt', canonical_url: 'https://x.example' } as CuriousPoolRow,
]
const CU_REFS = new Map([[cuRow(403, 'late-20th', 'film-tv', 'A').id, ['doi:10.1080/19472498.2022.2101762', 'isbn:9780253220998']]])
const CU_POOL = curiousPoolFromRows(CU_ROWS, CU_REFS, { asOf: NOW.toISOString() })
{
  for (const id of CU_ERAS) assert.ok(CURIOUS.eras.some((e) => e.id === id), `era ${id} (matches curious-pipeline taxonomy.ts)`)
  assert.ok(CURIOUS.eras.some((e) => e.id === 'undated'))
  assert.equal(CURIOUS.themes.length, 12)
  assert.equal(CURIOUS.regions.length, 9)
  assert.equal(CURIOUS.lenses.length, 7)
  assert.equal(CURIOUS.lenses.length, Object.keys(CURIOUS_LENS_METRICS).length)
  for (const l of CURIOUS.lenses) assert.ok(CURIOUS_LENS_METRICS[l.name], `metrics for ${l.name}`)
  for (const g of ['A', 'B', 'C', 'D', 'E'] as const) assert.ok(CURIOUS.grades[g].label && CURIOUS.grades[g].rule)
  assert.equal(curiousEraOf(1984).id, 'late-20th')
  assert.equal(curiousEraOf(-383).id, 'antiquity')
  assert.equal(curiousEraOf(null).id, 'undated')
  assert.equal(reelPool('curious', 'era').length, CURIOUS.eras.length)
  assert.deepEqual(reelPool('curious', 'claim', ['A']), ['A'])
  assert.deepEqual(normalizeLocks('curious', ['claim']), ['era', 'theme', 'claim'])
  assert.ok(randomizersFor('vizmaya-fyi').includes('curious'))

  // The pool: the empty row dropped, undated claims kept under 'undated', references attached, newest approval first.
  assert.equal(CU_POOL.claims.length, CU_ROWS.length - 1)
  assert.equal(CU_POOL.claims.find((c) => c.id.endsWith('10402'))!.era, 'undated')
  assert.deepEqual(CU_POOL.claims.find((c) => c.id.endsWith('10403'))!.refs, ['doi:10.1080/19472498.2022.2101762', 'isbn:9780253220998'])
  assert.ok(CU_POOL.claims.every((c, i, a) => i === 0 || (a[i - 1]!.approvedAt ?? '') >= (c.approvedAt ?? '')))

  assert.throws(() => draw({ randomizer: 'curious', seed: 1, now: NOW }), /seed-fixture/)
  assert.throws(() => draw({ randomizer: 'curious', seed: 1, now: NOW, curiousPool: { asOf: NOW.toISOString(), claims: [] } }), /none were found/)

  const spinCu = (input: Omit<Parameters<typeof draw>[0], 'randomizer' | 'curiousPool'>) => draw({ randomizer: 'curious', curiousPool: CU_POOL, ...input })

  // Determinism; the claim sits in the drawn era and theme; the grade rule fires on every spin; no em dashes.
  for (let seed = 0; seed < 60; seed++) {
    const a = spinCu({ seed, now: NOW })
    assert.deepEqual(a, spinCu({ seed, now: NOW }))
    const s = a.subject as CuriousSubject
    const p = a.picks as CuriousPicks
    assert.equal(s.claim.era, p.era)
    assert.equal(s.claim.theme ?? CURIOUS.themes[0]!.id, p.theme)
    assert.equal(s.era.id, p.era)
    assert.equal(s.theme.id, p.theme)
    assert.equal(a.primary, s.claim.id)
    assert.equal(a.combo, `${s.claim.id}|${s.lens.name}`)
    assert.ok(a.rules.some((r) => r.tag === 'grade'), 'the grade rule fires on every spin')
    assert.equal(a.reels.claim.sub?.startsWith(`Grade ${s.claim.grade}`), true)
    assert.equal(a.meta.era, p.era)
    assert.equal(a.meta.claim, s.claim.id)
    assert.ok(s.pool.texts.length > 0 && s.pool.texts.length <= DRAW_RULES.maxCuriousTexts)
    assert.ok(s.related.length <= DRAW_RULES.maxCuriousRelated)
    assert.equal(s.grade.grade, s.claim.grade)
    for (const r of a.rules) assert.ok(!hasEmDash(r.text), r.text)
    if (s.claim.flags.includes('contradiction')) assert.ok(a.rules.some((r) => r.tag === 'contradiction' && r.kind === 'block'))
    if (s.claim.nGroups <= 1 && s.claim.nSources >= 3) assert.ok(a.rules.some((r) => r.tag === 'lineage'))
    if (s.claim.nPrimary > 0) assert.ok(a.rules.some((r) => r.tag === 'primary' && r.kind === 'good'))
  }

  // Era weighting: the busy late twentieth century is drawn most, but every era comes up (square root, not proportional).
  {
    const counts = new Map<string, number>()
    for (let seed = 1000; seed < 2200; seed++) {
      const e = (spinCu({ seed, now: NOW }).picks as CuriousPicks).era
      counts.set(e, (counts.get(e) ?? 0) + 1)
    }
    const late = counts.get('late-20th') ?? 0
    for (const e of CU_ERAS) assert.ok((counts.get(e) ?? 0) > 20, `${e} drawn: ${counts.get(e)}`)
    assert.ok(late > (counts.get('medieval') ?? 0), 'the busy era is drawn more')
    assert.ok(late < 1200 * 0.4, `the busy era does not crowd out the rest: ${late}`)
    assert.ok((counts.get('undated') ?? 0) > 0, 'undated claims are drawn too')
  }

  // Grade weighting inside a cell: A claims are drawn far more often than D ones.
  {
    const counts = { A: 0, B: 0, C: 0, D: 0, E: 0 } as Record<string, number>
    for (let seed = 3000; seed < 4200; seed++) {
      const r = spinCu({ seed, now: NOW, locks: ['theme'], prev: { picks: { era: 'late-20th', theme: 'film-tv', claim: 'x', lens: 'Trace the lineage' } } })
      const s = r.subject as CuriousSubject
      if (s.era.id === 'late-20th' && s.theme.id === 'film-tv' && s.claim.grade) counts[s.claim.grade]++
    }
    assert.ok(counts.A + counts.B > counts.D * 1.5, JSON.stringify(counts))
  }

  // Locks: the claim lock keeps the claim (and implies era and theme); a lens lock keeps the lens.
  {
    const first = spinCu({ seed: 7, now: NOW })
    const locked = spinCu({ seed: 8, now: NOW, prev: first, locks: ['claim'] })
    assert.equal((locked.picks as CuriousPicks).claim, (first.picks as CuriousPicks).claim)
    assert.ok(locked.rules.some((r) => r.tag === 'lock' && /Claim locked/.test(r.text)))
    const lensLocked = spinCu({ seed: 9, now: NOW, prev: first, locks: ['lens'] })
    assert.equal((lensLocked.picks as CuriousPicks).lens, (first.picks as CuriousPicks).lens)
    const gone = spinCu({ seed: 10, now: NOW, prev: { picks: { ...(first.picks as CuriousPicks), claim: '00000000-0000-4000-8000-000000099999' } }, locks: ['claim'] })
    assert.ok(gone.rules.some((r) => r.tag === 'lock' && /no longer in the pool/.test(r.text)))
  }

  // The 90-day claim block: a claim spun in the history is left out of its cell; when the cell empties, the oldest comes back.
  {
    const cell = CU_POOL.claims.filter((c) => c.era === 'medieval' && c.theme === 'war-peace')
    assert.equal(cell.length, 2)
    const history = cell.map((c, i) => ({ status: 'spun' as const, primary: c.id, combo: `${c.id}|x`, meta: { era: 'medieval', claim: c.id }, picks: { era: 'medieval', theme: 'war-peace', claim: c.id, lens: 'x' }, createdAt: daysAgo(10 + i) }))
    const r = spinCu({ seed: 11, now: NOW, history, prev: { picks: history[0]!.picks }, locks: ['theme'] })
    assert.ok(r.rules.some((x) => x.tag === '90 days' && /lifted/.test(x.text)))
    assert.equal((r.subject as CuriousSubject).claim.id, cell[1]!.id, 'the one spun longest ago')
    const one = spinCu({ seed: 12, now: NOW, history: history.slice(0, 1), prev: { picks: history[0]!.picks }, locks: ['theme'] })
    assert.equal((one.subject as CuriousSubject).claim.id, cell[1]!.id)
    assert.ok(one.rules.some((x) => x.tag === '90 days' && x.kind === 'block'))
  }

  // The same era twice in a row is re-drawn once.
  {
    let redrawn = 0
    for (let seed = 20; seed < 80; seed++) {
      const a = spinCu({ seed, now: NOW })
      const b = spinCu({ seed: seed + 1000, now: NOW, history: [entry(a, 1)] })
      if (b.rules.some((r) => r.tag === 'balance' && /twice in a row/.test(r.text))) redrawn++
    }
    assert.ok(redrawn > 0, 'the era re-draw fires sometimes')
  }

  // Sequence mode pulls the thread to a claim sharing a name; without a previous spin it draws fresh.
  {
    const first = spinCu({ seed: 30, now: NOW })
    const next = spinCu({ seed: 31, now: NOW, history: [entry(first, 1)], sequence: true })
    const s1 = first.subject as CuriousSubject
    const s2 = next.subject as CuriousSubject
    assert.equal(s2.from, s1.claim.id)
    assert.ok(s2.claim.entities.some((e) => s1.claim.entities.includes(e)), 'shares a name')
    assert.ok(next.rules.some((r) => r.tag === 'sequence' && r.kind === 'good'))
    const fresh = spinCu({ seed: 32, now: NOW, sequence: true })
    assert.equal((fresh.subject as CuriousSubject).from, null)
    assert.ok(fresh.rules.some((r) => r.tag === 'sequence' && /needs a previous spin/.test(r.text)))
    const lockedSeq = spinCu({ seed: 33, now: NOW, history: [entry(first, 1)], prev: first, locks: ['era'], sequence: true })
    assert.ok(lockedSeq.rules.some((r) => r.tag === 'sequence' && /locks win/.test(r.text)))
  }

  // The 90-day combo block re-draws the lens.
  {
    const first = spinCu({ seed: 40, now: NOW })
    const again = spinCu({ seed: 40, now: NOW, history: [entry(first, 5)], prev: first, locks: ['claim'] })
    assert.notEqual((again.picks as CuriousPicks).lens, (first.picks as CuriousPicks).lens)
    assert.ok(again.rules.some((r) => r.tag === '90 days' && /lens was re-drawn/.test(r.text)))
    const all = CURIOUS.lenses.map((l) => ({ ...entry(first, 5), combo: `${first.primary}|${l.name}` }))
    const repeats = spinCu({ seed: 40, now: NOW, history: all, prev: first, locks: ['claim'] })
    assert.ok(repeats.rules.some((r) => r.tag === '90 days' && /It repeats/.test(r.text)))
  }

  // The flag rules on the hand-made claims.
  {
    const contradicted = CU_POOL.claims.find((c) => c.flags.includes('contradiction'))!
    const r = spinCu({ seed: 50, now: NOW, prev: { picks: { era: contradicted.era, theme: contradicted.theme!, claim: contradicted.id, lens: 'x' } }, locks: ['claim'] })
    assert.ok(r.rules.some((x) => x.tag === 'contradiction' && x.kind === 'block'))
    assert.ok(r.rules.some((x) => x.tag === 'grade' && /Grade E/.test(x.text) && x.kind === 'warn'))
    const repeated = CU_POOL.claims.find((c) => c.nSources === 5 && c.nGroups === 1)!
    const r2 = spinCu({ seed: 51, now: NOW, prev: { picks: { era: repeated.era, theme: repeated.theme!, claim: repeated.id, lens: 'x' } }, locks: ['claim'] })
    assert.ok(r2.rules.some((x) => x.tag === 'lineage' && /collapse to one lineage/.test(x.text)))
    assert.ok(r2.rules.some((x) => x.tag === 'attribution'))
    assert.ok(r2.rules.some((x) => x.tag === 'grade' && /Widely repeated is not verified/.test(x.text)))
  }

  // The record on a fake fetch: Crossref by the DOI reference, Books by the ISBN, Wikidata for the entities, Wayback for the document; a 404 is skipped, a 503 fails, nothing throws.
  {
    const claim = CU_POOL.claims.find((c) => c.id.endsWith('10403'))!
    const env = { crossrefMailto: 'x@example.org', googleBooksKey: null }
    pending.push(
      (async () => {
        const seen: string[] = []
        const fake = (async (url: string) => {
          const u = String(url)
          seen.push(u)
          if (u.startsWith('https://api.crossref.org/works/')) return new Response(JSON.stringify({ message: { DOI: '10.1080/19472498.2022.2101762', title: ['Disco flamboyance'], 'container-title': ['South Asian History and Culture'], issued: { 'date-parts': [[2022, 7, 22]] }, type: 'journal-article', 'is-referenced-by-count': 4, URL: 'https://doi.org/10.1080/19472498.2022.2101762' } }), { status: 200 })
          if (u.startsWith('https://www.googleapis.com/books')) return new Response(JSON.stringify({ items: [{ volumeInfo: { title: 'Indian Films in Soviet Cinemas', publisher: 'Indiana University Press', publishedDate: '2008-12-02', canonicalVolumeLink: 'https://books.google.com/books?id=abc' } }] }), { status: 200 })
          if (u.includes('wbsearchentities')) return new Response(JSON.stringify({ search: [{ id: 'Q1226594', label: 'Disco Dancer', description: '1982 film' }] }), { status: 200 })
          if (u.includes('wbgetentities')) return new Response(JSON.stringify({ entities: { Q1226594: { claims: { P577: [{ mainsnak: { datavalue: { value: { time: '+1982-12-10T00:00:00Z' } } } }] } } } }), { status: 200 })
          if (u.startsWith('https://archive.org/wayback')) return new Response(JSON.stringify({ archived_snapshots: { closest: { available: true, url: 'http://web.archive.org/web/2026/https://outlet3.example/story/403' } } }), { status: 200 })
          return new Response('x', { status: 404 })
        }) as typeof fetch
        const rec = await loadCuriousRecord(claim, { fetch: fake, env, now: NOW })
        assert.equal(rec.crossref?.doi, '10.1080/19472498.2022.2101762')
        assert.equal(rec.crossref?.citedBy, 4)
        assert.equal(rec.book?.title, 'Indian Films in Soviet Cinemas')
        assert.equal(rec.wikidata[0]?.qid, 'Q1226594')
        assert.equal(rec.wikidata[0]?.year, 1982)
        assert.equal(rec.archiveUrl, 'https://web.archive.org/web/2026/https://outlet3.example/story/403')
        assert.deepEqual([rec.sources.crossref, rec.sources.books, rec.sources.wikidata, rec.sources.wayback], ['ok', 'ok', 'ok', 'ok'])
        assert.ok(seen.some((u) => u.includes('mailto=x%40example.org')), 'the polite pool')

        const missing = await loadCuriousRecord(claim, { fetch: (async () => new Response('{}', { status: 404 })) as typeof fetch, env, now: NOW })
        assert.deepEqual([missing.sources.crossref, missing.sources.books, missing.sources.wayback], ['skipped', 'skipped', 'skipped'])
        assert.ok(missing.sources.notes.length >= 3)

        const broken = await loadCuriousRecord(claim, { fetch: (async () => new Response('x', { status: 503 })) as typeof fetch, env, now: NOW })
        assert.deepEqual([broken.sources.crossref, broken.sources.books, broken.sources.wikidata, broken.sources.wayback], ['failed', 'failed', 'failed', 'failed'])
        assert.equal(broken.sources.errors.length, 4)

        // A claim with no references and no entities reads nothing but the archive.
        const bare = await loadCuriousRecord({ ...claim, refs: [], entities: [], document: { ...claim.document, archiveUrl: 'https://web.archive.org/web/1/x' } }, { fetch: fake, env, now: NOW })
        assert.deepEqual([bare.sources.crossref, bare.sources.books, bare.sources.wikidata, bare.sources.wayback], ['skipped', 'skipped', 'skipped', 'ok'])

        const drawn = spinCu({ seed: 3, now: NOW, prev: { picks: { era: claim.era, theme: claim.theme!, claim: claim.id, lens: 'x' } }, locks: ['claim'] })
        const sub = { ...(drawn.subject as CuriousSubject), record: rec }
        assert.ok(curiousCreditLine(sub).includes('Crossref') && curiousCreditLine(sub).includes('archived:'))
        assert.ok(!curiousCreditLine({ ...sub, record: null }).includes('Crossref'))
        const brief = assignmentSection(asSpin({ ...drawn, subject: sub }))
        assert.ok(brief.includes('Cited work (Crossref') && brief.includes('Grade A') && brief.includes('Count lineages, not articles'))
        assert.ok(!hasEmDash(brief))
      })(),
    )
  }
}

// Ledger: the committed catalogue, then the draw (pure, one pass).
{
  const L = LEDGER
  const liveAt = (now: Date) => L.cases.filter((c) => ledgerEraOf(c, now.getTime()).max_days !== undefined)
  assert.equal(L.cases.length, 240)
  assert.equal(new Set(L.cases.map((c) => c.id)).size, L.cases.length, 'case ids are unique')
  assert.equal(new Set(L.cases.map((c) => c.name)).size, L.cases.length, 'case names are unique (the reel shows them)')
  for (const c of L.cases) {
    assert.ok(L.regions.some((r) => r.id === c.region), `${c.id}: region`)
    assert.ok(L.typologies.some((t) => t.id === c.typology), `${c.id}: typology`)
    assert.ok(L.sectors.some((x) => x.id === c.sector), `${c.id}: sector`)
    assert.ok(L.outcomes.some((o) => o.id === c.outcome), `${c.id}: outcome`)
    assert.ok(L.routes.some((r) => r.id === c.caught), `${c.id}: detection route`)
    assert.ok(c.band >= -1 && c.band < L.bands.length, `${c.id}: band`)
    assert.ok(c.heat >= 0 && c.heat <= 100, `${c.id}: heat`)
    if (c.date) assert.match(c.date, /^\d{4}-\d{2}-\d{2}$/, `${c.id}: date`)
    if (c.date) assert.ok(c.date_label, `${c.id}: a dated case has a label`)
    for (const l of c.sources ?? []) assert.match(l.url, /^https:\/\//, `${c.id}: lead url`)
    assert.ok(!hasEmDash(`${c.name}${c.note ?? ''}`), `${c.id}: em dash`)
  }
  for (const t of L.typologies) {
    assert.ok(L.families.some((f) => f.id === t.family), `${t.id}: family`)
    assert.ok(L.cases.some((c) => c.typology === t.id), `${t.id}: at least one case`)
  }
  for (const x of L.sectors) assert.ok(L.cases.some((c) => c.sector === x.id), `${x.id}: at least one case`)
  for (const f of L.families) assert.ok(f.analyst && f.checks && f.charts.length && f.sources, f.id)
  for (const l of L.lenses) assert.ok(l.description && l.short && l.focus, l.id)
  assert.equal(reelPool('ledger', 'case').length, 240)
  assert.deepEqual(normalizeLocks('ledger', ['case']), ['era', 'sector', 'typology', 'case'])
  assert.deepEqual(normalizeLocks('ledger', ['typology', 'lens']), ['typology', 'lens'])

  // A case's era follows the date: Breaking for 30 days, Developing for a year, then its year's era.
  const dated = { year: 2026, date: '2026-09-20' }
  assert.equal(ledgerEraOf(dated, Date.parse('2026-10-05T00:00:00Z')).id, 'breaking')
  assert.equal(ledgerEraOf(dated, Date.parse('2026-12-05T00:00:00Z')).id, 'developing')
  assert.equal(ledgerEraOf(dated, Date.parse('2027-12-05T00:00:00Z')).id, 'modern')
  assert.deepEqual([2016, 2015, 2008, 2007, 1990, 1989, 1920].map((year) => ledgerEraOf({ year }, NOW.getTime()).id), ['modern', 'postcrisis', 'postcrisis', 'boom', 'boom', 'classic', 'classic'])
  assert.equal(ledgerLegalStatus({ outcome: 'CONV', caught: 'LEAK' }), 'Leaked')
  assert.deepEqual(['CONV', 'PEN', 'SETT', 'ONG', 'FUG', 'UNRES', 'ACQ'].map((outcome) => ledgerLegalStatus({ outcome, caught: 'REG' })), ['Proven', 'Proven', 'Settled', 'Alleged', 'Alleged', 'Unresolved', 'Not proven'])
  assert.equal(ledgerBand({ band: -1 }), 'Not yet sized')
  assert.ok(liveAt(NOW).length > 0, 'the catalogue has live cases at the test date')

  // Determinism; the reels are the case's own; the rules every spin carries.
  for (let seed = 0; seed < 80; seed++) {
    const a = draw({ randomizer: 'ledger', seed, now: NOW })
    assert.deepEqual(a, draw({ randomizer: 'ledger', seed, now: NOW }))
    const s = a.subject as LedgerSubject
    const p = a.picks as LedgerPicks
    assert.equal(s.case.id, p.case)
    assert.deepEqual([p.sector, p.typology], [s.case.sector, s.case.typology])
    assert.equal(p.era, ledgerEraOf(s.case, NOW.getTime()).id)
    assert.equal(s.family.id, s.typology.family)
    assert.equal(s.legalStatus, ledgerLegalStatus(s.case))
    assert.equal(s.live, s.era.max_days !== undefined)
    assert.equal(a.primary, s.case.id)
    assert.equal(a.combo, `${s.case.id}|${p.lens}`)
    assert.deepEqual(a.meta, { region: s.case.region, family: s.family.id, era: s.era.id, heat: s.case.heat })
    assert.deepEqual(Object.keys(a.reels), ['era', 'sector', 'typology', 'case', 'lens'])
    for (const tag of ['weight', 'legal', 'seed', 'red flags']) assert.ok(a.rules.some((r) => r.tag === tag), `seed ${seed}: ${tag} rule`)
    for (const r of a.rules) assert.ok(!hasEmDash(r.text), r.text)
  }

  // The balance: every region comes up, and the largest region does not dominate the way its case count would.
  {
    const regions = new Map<string, number>()
    let live = 0
    let heat = 0
    const N = 2000
    for (let seed = 0; seed < N; seed++) {
      const a = draw({ randomizer: 'ledger', seed, now: NOW })
      regions.set(a.meta.region!, (regions.get(a.meta.region!) ?? 0) + 1)
      if ((a.subject as LedgerSubject).live) live++
      if (a.rules.some((r) => r.tag === 'weight' && /Heat-weighted/.test(r.text))) heat++
    }
    assert.equal(regions.size, L.regions.length)
    const share = (id: string) => L.cases.filter((c) => c.region === id).length / L.cases.length
    assert.ok(regions.get('NA')! / N < share('NA'), 'North America is drawn less often than its share of the catalogue')
    assert.ok(regions.get('OC')! / N > share('OC'), 'Oceania more often than its share')
    assert.ok(live / N > DRAW_RULES.ledgerLiveShare, 'the live window is forced on 30% of spins, on top of its natural share')
    assert.ok(Math.abs(heat / N - DRAW_RULES.heatShare) < 0.05, 'about 60% of spins are heat-weighted')
  }

  // Locks: a locked case stays and carries its reels; a locked era, sector or typology narrows the cases.
  const first = draw({ randomizer: 'ledger', seed: 4, now: NOW })
  const fp = first.picks as LedgerPicks
  for (let seed = 5; seed < 40; seed++) {
    const kept = draw({ randomizer: 'ledger', seed, now: NOW, prev: first, locks: ['case'] })
    assert.equal((kept.picks as LedgerPicks).case, fp.case)
    assert.ok(!kept.rules.some((r) => r.tag === 'weight'), 'a locked case is not drawn')
    assert.equal((draw({ randomizer: 'ledger', seed, now: NOW, prev: first, locks: ['era'] }).picks as LedgerPicks).era, fp.era)
    assert.equal((draw({ randomizer: 'ledger', seed, now: NOW, prev: first, locks: ['sector'] }).picks as LedgerPicks).sector, fp.sector)
    assert.equal((draw({ randomizer: 'ledger', seed, now: NOW, prev: first, locks: ['typology'] }).picks as LedgerPicks).typology, fp.typology)
    const both = draw({ randomizer: 'ledger', seed, now: NOW, prev: first, locks: ['sector', 'typology', 'lens'] }).picks as LedgerPicks
    assert.deepEqual([both.sector, both.typology, both.lens], [fp.sector, fp.typology, fp.lens])
  }
  // A lock no case can meet today is ignored with a warning (a live case has aged out of Breaking).
  {
    const breaking = L.cases.find((c) => ledgerEraOf(c, NOW.getTime()).id === 'breaking')!
    const prev = { picks: { era: 'breaking', sector: breaking.sector, typology: breaking.typology, case: breaking.id, lens: L.lenses[0]!.name } }
    const later = draw({ randomizer: 'ledger', seed: 3, now: new Date('2029-01-01T00:00:00Z'), prev, locks: ['era'] })
    assert.ok(later.rules.some((r) => r.tag === 'lock' && r.kind === 'warn' && /era lock is ignored/.test(r.text)))
    assert.notEqual((later.picks as LedgerPicks).era, 'breaking')
    const gone = draw({ randomizer: 'ledger', seed: 3, now: NOW, prev: { picks: { ...prev.picks, case: 'no-such-case' } }, locks: ['case'] })
    assert.ok(gone.rules.some((r) => r.tag === 'lock' && /no longer in the catalogue/.test(r.text)))
  }

  // 30 days: a case just spun is left out; rejected spins do not count.
  {
    const only = L.cases.filter((c) => c.typology === fp.typology)
    const spun = only.slice(0, -1).map((c, i) => entry(draw({ randomizer: 'ledger', seed: 1, now: NOW, prev: { picks: { ...fp, case: c.id } }, locks: ['case'] }), i + 1))
    for (let seed = 0; seed < 20; seed++) {
      const r = draw({ randomizer: 'ledger', seed, now: NOW, history: spun, prev: first, locks: ['typology'] })
      if (only.length > 1) assert.equal((r.picks as LedgerPicks).case, only[only.length - 1]!.id, 'the one case of the typology not spun in 30 days')
    }
    const rejected = spun.map((e) => ({ ...e, status: 'rejected' as const }))
    const seen = new Set<string>()
    for (let seed = 0; seed < 60; seed++) seen.add((draw({ randomizer: 'ledger', seed, now: NOW, history: rejected, prev: first, locks: ['typology'] }).picks as LedgerPicks).case)
    if (only.length > 2) assert.ok(seen.size > 1, 'rejected spins leave the pool whole')
  }

  // The same region twice in a row is re-drawn once.
  {
    let redrawn = false
    for (let seed = 0; seed < 80 && !redrawn; seed++) {
      const fresh = draw({ randomizer: 'ledger', seed, now: NOW })
      redrawn = draw({ randomizer: 'ledger', seed, now: NOW, history: [{ ...entry(fresh, 40), primary: 'another-case', combo: 'another-case|x' }] }).rules.some((r) => r.tag === 'balance' && /twice in a row/.test(r.text))
    }
    assert.ok(redrawn, 'the same-region rule fires')
  }

  // 90 days: the lens is re-drawn for a case and lens that ran; locked, it repeats with a warning.
  {
    const ran = entry(draw({ randomizer: 'ledger', seed: 1, now: NOW, prev: first, locks: ['case', 'lens'] }), 40)
    for (let seed = 0; seed < 30; seed++) {
      assert.notEqual((draw({ randomizer: 'ledger', seed, now: NOW, history: [ran], prev: first, locks: ['case'] }).picks as LedgerPicks).lens, fp.lens)
    }
    const repeat = draw({ randomizer: 'ledger', seed: 2, now: NOW, history: [ran], prev: first, locks: ['case', 'lens'] })
    assert.ok(repeat.rules.some((r) => r.tag === '90 days' && r.kind === 'warn' && /It repeats/.test(r.text)))
  }

  // The legal rule and the live rule say what the page may say; the stub and the brief carry the seed leads as leads.
  {
    const at = (id: string, now = NOW) => {
      const c = L.cases.find((x) => x.id === id)!
      return draw({ randomizer: 'ledger', seed: 7, now, prev: { picks: { era: '', sector: c.sector, typology: c.typology, case: c.id, lens: 'Impact' } }, locks: ['case', 'lens'] })
    }
    const kind = (status: string) => at(L.cases.find((c) => ledgerLegalStatus(c) === status)!.id).rules.find((r) => r.tag === 'legal')!
    assert.equal(kind('Proven').kind, 'info')
    assert.equal(kind('Settled').kind, 'info')
    assert.match(kind('Alleged').text, /write "alleged"/)
    assert.equal(kind('Alleged').kind, 'warn')
    assert.match(kind('Leaked').text, /leaked documents/)
    const liveCase = liveAt(NOW).find((c) => c.sources?.length && c.note)!
    const live = at(liveCase.id)
    assert.ok(live.rules.some((r) => r.tag === 'live' && r.kind === 'warn'))
    const aged = at(liveCase.id, new Date('2029-01-01T00:00:00Z'))
    assert.ok(!(aged.subject as LedgerSubject).live)
    assert.ok(aged.rules.some((r) => r.tag === 'live' && r.kind === 'info' && /outside the live window/.test(r.text)))
    const spin = asSpin(live)
    const stub = researchStub(spin)
    for (const h of ['## Seed fields (provisional', '## Seed note (unverified)', '## Seed leads (search results, not yet verified)', '## 1. Timeline', '## 3. Money trail', '## 4. Missed signals ledger', '## 8. Detection logic', '## 9. Counter-narrative', '## Lens read: Impact', '## Executive read', '## Pattern file', '## Curiosity list', '## Legal note']) {
      assert.ok(stub.includes(h), `stub: ${h}`)
    }
    assert.ok(stub.includes(liveCase.sources![0]!.url))
    assert.ok(researchFileName(spin).endsWith(`_ledger_${liveCase.id}.md`))
    const brief = assignmentSection(spin)
    assert.ok(brief.includes('Seed leads (search results the case was found in, not yet verified):') && brief.includes(liveCase.sources![0]!.url))
    assert.ok(brief.includes(`inside the ${(live.subject as LedgerSubject).era.sub}`), 'a live case asks for developments inside its window')
    assert.ok(assignmentSection(asSpin(aged)).includes('the most recent development in the last 12 months'))
    for (const h of ['### Do this first', '### How to work the case', '### What the readers check', '### Beat rules', '### In the research file']) assert.ok(brief.includes(h), `brief: ${h}`)
    assert.ok(brief.includes((live.subject as LedgerSubject).family.checks))
    assert.ok(formatSection(spin).startsWith('## Format: autopsy brief with charts'))
    assert.ok(deliverablesSection(spin, 'https://vizmaya.fyi').includes('A human approves the hero insight for Ledger spins'))
    assert.ok(Object.keys(LEDGER_LEGAL_MEANING).includes((live.subject as LedgerSubject).legalStatus))
  }
}

// Stub and brief sections.
const OCW_POOL = poolFor(planOcw({ randomizer: 'ocw', seed: 21, now: NOW }))
const LM_PLAN = planLandmark({ randomizer: 'landmark', seed: 21, now: NOW }, lmAwardsFor(planLandmark({ randomizer: 'landmark', seed: 21, now: NOW })))
const LM_POOL = lmPoolFor(LM_PLAN, lmAwardsFor(LM_PLAN))
for (const randomizer of ['desk', 'atlas', 'epics', 'ledger', 'ocw', 'landmark', 'hundred', 'evidence', 'frontier', 'curious', 'footshorts', 'viznba'] as const) {
  const spin = asSpin(draw({ randomizer, seed: 21, now: NOW, news: NEWS, nbaNews: NBA, ocwPool: OCW_POOL, landmarkPool: LM_POOL, frontierPool: FR_POOL, curiousPool: CU_POOL }))
  const stub = researchStub(spin)
  assert.ok(stub.includes('## Claims log'))
  assert.ok(stub.includes('## HERO INSIGHT'))
  assert.equal(extractHeroInsight(stub), null, 'the placeholder is not an insight')
  assert.ok(researchFileName(spin).startsWith(`2026-10-05_${randomizer}_`))
  const sections = [assignmentSection(spin), deliverablesSection(spin, 'https://vizmaya.fyi'), formatSection(spin), researchAppendix(spin), stub]
  for (const s of sections) assert.ok(!hasEmDash(s), `${randomizer}: em dash in a generated section`)
  assert.ok(assignmentSection(spin).includes(spin.id))
  const filled = stub.replace(/_One sentence[^\n]*_/, 'The port moved, the faith stayed.')
  assert.equal(extractHeroInsight(filled), 'The port moved, the faith stayed.')
  const approved = asSpin(spin, { status: 'approved', heroInsight: 'The port moved, the faith stayed.', researchMd: filled })
  assert.ok(assignmentSection(approved).includes('> The port moved, the faith stayed.'))
  assert.ok(researchAppendix(approved).startsWith('# Research file'))
}
assert.equal(extractHeroInsight('# R\n\n## HERO INSIGHT\n\n**Bold claim.**\n\nSupporting claims:\n1. a'), 'Bold claim.')
assert.equal(extractHeroInsight('# R\n\n## Notes'), null)

Promise.all(pending).then(
  () => console.log('randomizer: ok'),
  (e) => {
    console.error(e)
    process.exit(1)
  },
)
