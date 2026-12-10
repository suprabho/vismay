import { COUNTRIES, COUNTRY_BY_ISO2, REGIONS, type CountryRegion } from './countries'
import { INDIA, INDUSTRIES, LENSES, SHAPES, STRANDS, US } from './taxonomy'
import { measureTitle } from './text'
import type { CountedStory } from './types'

/**
 * Everything /counted draws, computed from counted_stories. Pure (no I/O):
 * the page calls it on the server, the tests call it on fixtures.
 */

export interface StoryRef {
  slug: string
  title: string
  href: string
  date: string
  kind: 'html' | 'engine'
}

export interface DeskStats {
  asOf: string
  total: number
  engine: number
  agents: number
  /** Stories with a classification; the classified figures are out of this. */
  classified: number
  latest: StoryRef | null
  firstAgentDate: string | null
  last7: number
  last30: number
  pace: {
    weeks: { start: string; engine: number; agents: number }[]
    /** Most stories in any 14 days, and the window's first day. */
    busiest14: { count: number; from: string } | null
    bestEngineWeek: number
  }
  words: { engine: number; agents: number }
  countries: {
    counts: Record<string, number>
    covered: number
    universe: number
    us: number
    india: number
    neither: number
    regions: { region: CountryRegion; covered: number; total: number }[]
    top: { iso2: string; name: string; count: number }[]
  }
  shapes: { rows: { id: string; label: string; count: number }[]; total: number; disagree: StoryRef[] }
  titles: {
    points: { slug: string; title: string; href: string; words: number; kind: 'html' | 'engine'; date: string }[]
    avgEngine: number
    avgAgents: number
    colonAgents: number
    withNumber: number
    twoSentences: number
    questions: number
  }
  lenses: {
    rows: { id: string; label: string; engine: number; agents: number; total: number }[]
    deskTotal: number
    leader: { id: string; label: string; count: number } | null
  }
  ruler: {
    points: { slug: string; title: string; href: string; startYear: number; yearsBack: number }[]
    buckets: { label: string; count: number }[]
    median: number | null
    oldest: { title: string; href: string; startYear: number } | null
  }
  threads: { name: string; count: number; stories: StoryRef[] }[]
  strands: { rows: { id: string; label: string; engine: number; agents: number; total: number }[] }
  industries: {
    rows: { id: string; label: string; count: number }[]
    written: number
    total: number
    unwritten: { id: string; label: string }[]
  }
  formats: { format: string; count: number }[]
}

const DAY = 86_400_000

function ref(s: CountedStory): StoryRef {
  return { slug: s.slug, title: s.title, href: s.href, date: s.publishedAt, kind: s.kind }
}

function mean(xs: number[]): number {
  return xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : 0
}

/** Monday 00:00 UTC of the week holding `t`. */
function weekStart(t: number): number {
  const d = new Date(t)
  const day = (d.getUTCDay() + 6) % 7
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day)
}

function busiestWindow(times: number[], days: number): { count: number; from: string } | null {
  if (!times.length) return null
  const sorted = [...times].sort((a, b) => a - b)
  let best = { count: 0, from: sorted[0] }
  let lo = 0
  for (let hi = 0; hi < sorted.length; hi++) {
    // Calendar days: a story on day d and one on day d + 13 share a 14-day window.
    const dayHi = Math.floor(sorted[hi] / DAY)
    while (dayHi - Math.floor(sorted[lo] / DAY) >= days) lo++
    if (hi - lo + 1 > best.count) best = { count: hi - lo + 1, from: sorted[lo] }
  }
  return { count: best.count, from: new Date(best.from).toISOString() }
}

function rulerBucket(start: number, year: number): number {
  if (start >= year) return 0
  if (start >= year - 5) return 1
  if (start >= 1990) return 2
  if (start >= 1800) return 3
  if (start >= 1) return 4
  return 5
}

export function computeDeskStats(input: CountedStory[], now: Date = new Date()): DeskStats {
  const stories = [...input].sort((a, b) => a.publishedAt.localeCompare(b.publishedAt) || a.slug.localeCompare(b.slug))
  const nowT = now.getTime()
  const year = now.getUTCFullYear()
  const engine = stories.filter((s) => s.kind === 'engine')
  const agents = stories.filter((s) => s.kind === 'html')
  const classified = stories.filter((s) => s.classifiedAt)
  const times = stories.map((s) => new Date(s.publishedAt).getTime())

  // Pace, week by week, from the first story's week to this one.
  const weeks: DeskStats['pace']['weeks'] = []
  if (stories.length) {
    const index = new Map<number, { engine: number; agents: number }>()
    for (let w = weekStart(times[0]); w <= weekStart(nowT); w += 7 * DAY) index.set(w, { engine: 0, agents: 0 })
    stories.forEach((s, i) => {
      const bucket = index.get(weekStart(times[i]))
      if (!bucket) return // published "in the future" (a scheduled date): left off the weekly chart
      if (s.kind === 'engine') bucket.engine++
      else bucket.agents++
    })
    for (const [w, c] of index) weeks.push({ start: new Date(w).toISOString().slice(0, 10), ...c })
  }

  // The map.
  const counts: Record<string, number> = {}
  for (const s of classified) for (const c of s.countries) if (COUNTRY_BY_ISO2.has(c)) counts[c] = (counts[c] ?? 0) + 1
  const regions = REGIONS.map((region) => {
    const inRegion = COUNTRIES.filter((c) => c.region === region)
    return { region, covered: inRegion.filter((c) => counts[c.iso2]).length, total: inRegion.length }
  })
  const top = Object.entries(counts)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 12)
    .map(([iso2, count]) => ({ iso2, name: COUNTRY_BY_ISO2.get(iso2)!.name, count }))

  // The sentence.
  const shapeRows = SHAPES.map((sh) => ({ id: sh.id, label: sh.label, count: classified.filter((s) => s.shape === sh.id).length }))
  const disagree = classified.filter((s) => s.shape === 'sources-disagree').map(ref).reverse()

  // The title.
  const titlePoints = stories.map((s) => ({
    slug: s.slug,
    title: s.title,
    href: s.href,
    words: measureTitle(s.title).words,
    kind: s.kind,
    date: s.publishedAt,
  }))
  const agentTitles = agents.map((s) => measureTitle(s.title))
  const allTitles = stories.map((s) => measureTitle(s.title))

  // The lens: desk stories only.
  const desk = classified.filter((s) => s.strand === 'desk')
  const lensRows = LENSES.map((l) => {
    const e = desk.filter((s) => s.lens === l.id && s.kind === 'engine').length
    const a = desk.filter((s) => s.lens === l.id && s.kind === 'html').length
    return { id: l.id, label: l.label, engine: e, agents: a, total: e + a }
  }).sort((a, b) => b.total - a.total)
  const deskWithLens = lensRows.reduce((n, r) => n + r.total, 0)

  // The ruler.
  const dated = classified.filter((s) => s.startYear !== null)
  const rulerPoints = dated.map((s) => ({
    slug: s.slug,
    title: s.title,
    href: s.href,
    startYear: s.startYear!,
    yearsBack: Math.max(1, year - s.startYear! + 1),
  }))
  const bucketLabels = ['This year', `${year - 5} to ${year - 1}`, `1990 to ${year - 6}`, '1800 to 1989', '1 to 1799 CE', 'Before year zero']
  const bucketCounts = bucketLabels.map(() => 0)
  for (const p of rulerPoints) bucketCounts[rulerBucket(p.startYear, year)]++
  const startYears = rulerPoints.map((p) => p.startYear).sort((a, b) => a - b)
  const oldest = dated.reduce<CountedStory | null>((o, s) => (!o || s.startYear! < o.startYear! ? s : o), null)

  // The threads: subjects in two stories or more.
  const bySubject = new Map<string, CountedStory[]>()
  for (const s of classified) for (const sub of s.subjects) bySubject.set(sub, [...(bySubject.get(sub) ?? []), s])
  const threads = [...bySubject.entries()]
    .filter(([, list]) => list.length >= 2)
    .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))
    .slice(0, 12)
    .map(([name, list]) => ({ name, count: list.length, stories: list.map(ref) }))

  // The strands.
  const strandRows = STRANDS.map((st) => {
    const e = classified.filter((s) => s.strand === st.id && s.kind === 'engine').length
    const a = classified.filter((s) => s.strand === st.id && s.kind === 'html').length
    return { id: st.id, label: st.label, engine: e, agents: a, total: e + a }
  })
    .filter((r) => r.total > 0)
    .sort((a, b) => b.total - a.total)

  // The gaps: desk industries.
  const industryRows = INDUSTRIES.map((i) => ({ id: i.id, label: i.label, count: desk.filter((s) => s.industry === i.id).length })).sort(
    (a, b) => b.count - a.count || a.label.localeCompare(b.label),
  )
  const formatCounts = new Map<string, number>()
  for (const s of stories) formatCounts.set(s.format, (formatCounts.get(s.format) ?? 0) + 1)

  const withCountries = classified
  return {
    asOf: now.toISOString(),
    total: stories.length,
    engine: engine.length,
    agents: agents.length,
    classified: classified.length,
    latest: stories.length ? ref(stories[stories.length - 1]) : null,
    firstAgentDate: agents[0]?.publishedAt ?? null,
    last7: times.filter((t) => t > nowT - 7 * DAY && t <= nowT).length,
    last30: times.filter((t) => t > nowT - 30 * DAY && t <= nowT).length,
    pace: {
      weeks,
      busiest14: busiestWindow(times, 14),
      bestEngineWeek: Math.max(0, ...weeks.map((w) => w.engine)),
    },
    words: { engine: mean(engine.map((s) => s.words)), agents: mean(agents.map((s) => s.words)) },
    countries: {
      counts,
      covered: Object.keys(counts).length,
      universe: COUNTRIES.length,
      us: counts[US] ?? 0,
      india: counts[INDIA] ?? 0,
      neither: withCountries.filter((s) => !s.countries.includes(US) && !s.countries.includes(INDIA)).length,
      regions,
      top,
    },
    shapes: { rows: shapeRows, total: shapeRows.reduce((n, r) => n + r.count, 0), disagree },
    titles: {
      points: titlePoints,
      avgEngine: mean(engine.map((s) => measureTitle(s.title).words)),
      avgAgents: mean(agents.map((s) => measureTitle(s.title).words)),
      colonAgents: agentTitles.filter((t) => t.colon).length,
      withNumber: allTitles.filter((t) => t.number).length,
      twoSentences: allTitles.filter((t) => t.sentences).length,
      questions: allTitles.filter((t) => t.question).length,
    },
    lenses: {
      rows: lensRows,
      deskTotal: deskWithLens,
      leader: lensRows[0]?.total ? { id: lensRows[0].id, label: lensRows[0].label, count: lensRows[0].total } : null,
    },
    ruler: {
      points: rulerPoints,
      buckets: bucketLabels.map((label, i) => ({ label, count: bucketCounts[i] })),
      median: startYears.length ? startYears[Math.floor((startYears.length - 1) / 2)] : null,
      oldest: oldest ? { title: oldest.title, href: oldest.href, startYear: oldest.startYear! } : null,
    },
    threads,
    strands: { rows: strandRows },
    industries: {
      rows: industryRows,
      written: industryRows.filter((r) => r.count > 0).length,
      total: INDUSTRIES.length,
      unwritten: industryRows.filter((r) => r.count === 0).map(({ id, label }) => ({ id, label })),
    },
    formats: [...formatCounts.entries()].map(([format, count]) => ({ format, count })).sort((a, b) => b.count - a.count),
  }
}

/** "35,400 BCE", "1288", "2026". Start years are stored as the classifier writes them: -500 is 500 BCE. */
export function formatYear(y: number): string {
  return y < 1 ? `${Math.max(1, Math.abs(y)).toLocaleString('en-US')} BCE` : String(y)
}
