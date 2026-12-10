/** Checks for /counted's story network.
 *  (run: npx tsx lib/counted/network.test.ts, from apps/vizmaya-fyi) */
import assert from 'node:assert/strict'
import { buildNetwork, layoutNetwork } from './network'
import type { CountedStory } from './types'

const story = (slug: string, over: Partial<CountedStory> = {}): CountedStory => ({
  slug,
  kind: 'html',
  title: slug,
  description: null,
  href: `/s/${slug}`,
  publishedAt: '2026-10-01T00:00:00Z',
  format: 'scroll',
  category: null,
  words: 1000,
  sourceVersion: 'v',
  spinId: null,
  strand: 'desk',
  lens: null,
  industry: null,
  countries: [],
  primaryCountry: null,
  startYear: null,
  shape: null,
  subjects: [],
  classifiedBy: 'test',
  classifiedAt: '2026-10-02T00:00:00Z',
  classifyError: null,
  ...over,
})

const labels = { industries: new Map([['energy', 'Energy']]), strands: new Map([['atlas', 'Atlas'], ['desk', 'Desk']]) }
const stories = [
  story('a', { industry: 'energy', countries: ['US', 'IN'], subjects: ['Strait of Hormuz', 'China', 'Solo'] }),
  story('b', { industry: 'energy', countries: ['US'], subjects: ['Strait of Hormuz'] }),
  story('c', { strand: 'atlas', countries: ['IN', 'ZZ'] }),
  story('d', { strand: 'other' }), // nothing to tie it to
  story('e', { classifiedAt: null, countries: ['US'] }), // not counted yet
]
const g = buildNetwork(stories, labels)
const byId = new Map(g.nodes.map((n) => [n.id, n]))

assert.equal(g.stories, 3, 'unclassified and unshared stories are left off')
assert.equal(byId.get('topic:Energy')?.degree, 2, 'desk stories take their industry')
assert.ok(!byId.has('topic:Atlas'), 'a topic only one story has is a dead end, left off')
assert.equal(byId.get('story:c')?.degree, 1, 'its story keeps its shared ties')
assert.equal(byId.get('country:US')?.degree, 2)
assert.equal(byId.get('country:IN')?.label, 'India')
assert.ok(!byId.has('country:ZZ'), 'unknown country codes are dropped')
assert.equal(byId.get('name:strait of hormuz')?.degree, 2, 'shared subjects become names')
assert.ok(!byId.has('name:solo'), 'a subject in one story only is not a name')
assert.ok(!byId.has('name:china'), 'a country under another spelling is not a name')
assert.equal(byId.get('story:a')?.degree, 4)
assert.equal(g.links.length, 4 + 3 + 1)
assert.deepEqual(g.counts, { topic: 1, country: 2, name: 1 })
assert.equal(g.unshared, 1, 'd shares nothing')

// Other stories take their strand as the topic.
const strands = buildNetwork([story('x', { strand: 'atlas' }), story('y', { strand: 'atlas' })], labels)
assert.equal(strands.nodes.find((n) => n.id === 'topic:Atlas')?.degree, 2)

// Layout: deterministic, inside the sheet, labels never overlapping.
const one = layoutNetwork(g, 400, 300)
const two = layoutNetwork(g, 400, 300)
assert.deepEqual(one, two, 'the same data draws the same picture')
assert.ok(one.links.every((l) => l.s && l.t), 'links name their ends for the browser')
for (const n of one.nodes) assert.ok(n.x >= 0 && n.x <= 400 && n.y >= 0 && n.y <= 300, `${n.id} is on the sheet`)
assert.equal(one.links.length, g.links.length)
assert.equal(layoutNetwork(g, 760, 560).labels.length, 0, 'hubs under five stories go unlabelled')
const many = buildNetwork(
  Array.from({ length: 12 }, (_, i) => story(`s${i}`, { industry: 'energy', countries: i % 2 ? ['US'] : ['US', 'IN'] })),
  labels,
)
const lab = layoutNetwork(many, 760, 560).labels
assert.deepEqual(lab.map((l) => l.node.id).slice(0, 2).sort(), ['country:US', 'topic:Energy'], 'the biggest hubs are named first')

console.log('network checks passed')
