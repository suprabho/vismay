/** Checks for /counted's text measures and metrics.
 *  (run: npx tsx lib/counted/compute.test.ts, from apps/vizmaya-fyi) */
import assert from 'node:assert/strict'
import { COUNTRIES } from './countries'
import { computeDeskStats, formatYear } from './compute'
import { countWords, htmlToText, markdownToText, measureTitle } from './text'
import type { CountedStory } from './types'

// --- text ---

const html = `<!doctype html><html><head><title>T</title><style>p{color:red}</style></head>
<body><h1>Jio IPO debt</h1><script>var x = "not words here"</script>
<p>Debt was 0.36x on the front page &amp; 1.73x in the notes.</p><svg><text>axis</text></svg>
<figure><figcaption>Source: DRHP&nbsp;p.&#52;</figcaption></figure></body></html>`
const text = htmlToText(html)
assert.ok(!text.includes('not words'), 'scripts are dropped')
assert.ok(!text.includes('axis'), 'svg text is dropped')
assert.ok(text.includes('& 1.73x'), 'entities decode')
assert.ok(text.includes('p.4'), 'numeric entities decode')
assert.equal(countWords(text), 17)
assert.equal(countWords('— 12 · words, here'), 3, 'a lone dash or dot is not a word')

assert.equal(markdownToText('---\ntitle: x\n---\n## Head\nSee [the map](http://x) ![img](y)').trim(), 'Head\nSee the map')

assert.deepEqual(measureTitle('Jio IPO debt: 0.36x on the front page, 1.73x in the notes'), {
  words: 12,
  colon: true,
  number: true,
  question: false,
  sentences: false,
})
assert.equal(measureTitle('A sacred city. A different ballot.').sentences, true)
assert.equal(measureTitle('Does timing really decide which startups win?').question, true)
assert.equal(measureTitle('The Quiet Inflation').words, 3)

assert.equal(formatYear(-35400), '35,400 BCE')
assert.equal(formatYear(0), '1 BCE')
assert.equal(formatYear(1288), '1288')

// --- countries ---

assert.equal(COUNTRIES.filter((c) => c.unMember).length, 193, '193 UN members')
assert.equal(COUNTRIES.length, 197, 'plus Palestine, Vatican City, Taiwan, Kosovo')

// --- metrics ---

let n = 0
function story(over: Partial<CountedStory>): CountedStory {
  n++
  return {
    slug: `s${n}`,
    kind: 'html',
    title: `Story ${n}`,
    description: null,
    href: `/s/s${n}`,
    publishedAt: '2026-10-05T00:00:00.000Z',
    format: 'scroll',
    category: null,
    words: 1000,
    sourceVersion: 'v',
    spinId: null,
    strand: 'desk',
    lens: 'concealment',
    industry: 'capmkts',
    countries: [],
    primaryCountry: null,
    startYear: 2026,
    shape: null,
    subjects: [],
    classifiedBy: 'model:test',
    classifiedAt: '2026-12-01T00:00:00.000Z',
    classifyError: null,
    ...over,
  }
}

const rows: CountedStory[] = [
  story({ kind: 'engine', title: 'The Quiet Inflation', publishedAt: '2026-03-01T00:00:00Z', format: 'engine', words: 2000, lens: 'market', countries: ['KR'], startYear: 2024 }),
  story({ kind: 'engine', title: 'A Leaky Future', publishedAt: '2026-05-13T00:00:00Z', format: 'engine', words: 1000, countries: ['IN'], subjects: ['Strait of Hormuz'] }),
  story({ title: 'Jio IPO debt: 0.36x on the front page, 1.73x in the notes', publishedAt: '2026-10-05T00:00:00Z', countries: ['IN', 'US'], shape: 'sources-disagree', subjects: ['IPOs'] }),
  story({ title: 'Hormuz and the family offices', publishedAt: '2026-10-06T00:00:00Z', countries: ['US', 'AE'], shape: 'who-decides', subjects: ['Strait of Hormuz', 'IPOs'] }),
  story({ strand: 'atlas', lens: null, industry: null, title: 'Kanesh: letters home', publishedAt: '2026-10-12T00:00:00Z', countries: ['TR'], startYear: -1900, subjects: [] }),
  // Not classified yet: counted in totals, not in classified figures.
  story({ title: 'New today', publishedAt: '2026-12-09T00:00:00Z', classifiedAt: null, strand: null, lens: null, industry: null, countries: ['FR'], startYear: null }),
]

const stats = computeDeskStats(rows, new Date('2026-12-10T12:00:00Z'))
assert.equal(stats.total, 6)
assert.equal(stats.engine, 2)
assert.equal(stats.agents, 4)
assert.equal(stats.classified, 5)
assert.equal(stats.latest?.title, 'New today')
assert.equal(stats.firstAgentDate?.slice(0, 10), '2026-10-05')
assert.equal(stats.last7, 1)
assert.equal(stats.last30, 1)
assert.deepEqual(stats.words, { engine: 1500, agents: 1000 })

// Map: only classified stories count; FR (unclassified) is not covered yet.
assert.equal(stats.countries.covered, 5)
assert.equal(stats.countries.us, 2)
assert.equal(stats.countries.india, 2)
assert.equal(stats.countries.neither, 2, 'KR and TR stories touch neither')
assert.equal(stats.countries.counts.FR, undefined)
assert.equal(stats.countries.regions.find((r) => r.region === 'Asia')!.covered, 4)

// Lenses: desk stories only, split by era.
const concealment = stats.lenses.rows.find((r) => r.id === 'concealment')!
assert.deepEqual([concealment.engine, concealment.agents], [1, 2])
assert.equal(stats.lenses.deskTotal, 4)
assert.equal(stats.lenses.leader?.id, 'concealment')

assert.equal(stats.shapes.total, 2)
assert.deepEqual(stats.shapes.disagree.map((s) => s.slug), ['s3'])

// Titles.
assert.equal(stats.titles.avgEngine, 3)
assert.equal(stats.titles.colonAgents, 2, 'Jio and Kanesh carry a colon')
assert.equal(stats.titles.withNumber, 1)

// Ruler.
assert.equal(stats.ruler.oldest?.startYear, -1900)
assert.equal(stats.ruler.buckets[0].count, 3, 'three start this year')
assert.equal(stats.ruler.buckets[5].count, 1, 'one before year zero')
assert.equal(stats.ruler.median, 2026)

// Threads: a subject in two stories or more, oldest story first.
assert.deepEqual(
  stats.threads.map((t) => [t.name, t.count]),
  [
    ['IPOs', 2],
    ['Strait of Hormuz', 2],
  ],
)
assert.deepEqual(stats.threads[1].stories.map((s) => s.slug), ['s2', 's4'])

// Strands and industries.
assert.deepEqual(stats.strands.rows.map((r) => [r.id, r.engine, r.agents]), [
  ['desk', 2, 2],
  ['atlas', 0, 1],
])
assert.equal(stats.industries.written, 1)
assert.equal(stats.industries.unwritten.length, stats.industries.total - 1)

// Pace: weekly buckets from March to December, and the busiest fortnight.
assert.equal(stats.pace.weeks[0].start, '2026-02-23', 'weeks start on Monday')
assert.equal(stats.pace.weeks.reduce((s, w) => s + w.engine + w.agents, 0), 6)
assert.deepEqual(stats.pace.busiest14, { count: 3, from: '2026-10-05T00:00:00.000Z' })

// Empty corpus: nothing throws.
const empty = computeDeskStats([], new Date('2026-12-10T00:00:00Z'))
assert.equal(empty.total, 0)
assert.equal(empty.pace.busiest14, null)
assert.equal(empty.ruler.median, null)

console.log('counted: all checks passed')
