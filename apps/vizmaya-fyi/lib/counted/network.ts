import { forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type SimulationNodeDatum } from 'd3-force'
import { COUNTRY_BY_ISO2 } from './countries'
import type { CountedStory } from './types'
import { placeLabels, type PlacedLabel, type PlacedNode } from './netLabels'

export type { PlacedLabel, PlacedNode } from './netLabels'

/**
 * The story's opening network, rebuilt from counted_stories: every classified
 * story tied to its topic, the countries it is about and the subjects it
 * shares with other stories. Laid out once on the server, deterministically
 * (seeded start, simulation run to rest), the way the 27 October story did.
 * Only what connects is drawn: a topic, country or name tied to a single
 * story is a dead end, so it is left off (its story keeps its other ties),
 * and a story left with no tie goes too. Pure: no I/O.
 */

export type NetKind = 'story' | 'topic' | 'country' | 'name'

export interface NetNode {
  id: string
  kind: NetKind
  label: string
  /** Stories tied to the node; for a story, its own ties. */
  degree: number
  href?: string
  date?: string
}

export interface NetLink {
  s: string
  t: string
}

export interface NetGraph {
  nodes: NetNode[]
  links: NetLink[]
  stories: number
  counts: Record<Exclude<NetKind, 'story'>, number>
  /** Classified stories left off because nothing they touch is shared. */
  unshared: number
}

/** Labels for the topic a story is filed under: its industry for desk stories, its strand otherwise. */
export interface TopicLabels {
  industries: Map<string, string>
  strands: Map<string, string>
}

/**
 * Stories, linked to topics, countries and names. A topic, country or name
 * is drawn only when `minStories` stories share it; a subject is never a
 * name when it is a country under another spelling.
 */
export function buildNetwork(input: CountedStory[], labels: TopicLabels, minStories = 2): NetGraph {
  const stories = input.filter((s) => s.classifiedAt)
  const countryNames = new Set([...COUNTRY_BY_ISO2.values()].map((c) => c.name.toLowerCase()))
  const subjectsOf = (s: CountedStory) => [...new Set(s.subjects.map((x) => x.trim()).filter((x) => x && !countryNames.has(x.toLowerCase())))]
  const topicOf = (s: CountedStory) =>
    s.industry ? labels.industries.get(s.industry) : s.strand && s.strand !== 'other' ? labels.strands.get(s.strand) : undefined
  const tiesOf = (s: CountedStory): [string, NetKind, string][] => {
    const out: [string, NetKind, string][] = []
    const topic = topicOf(s)
    if (topic) out.push([`topic:${topic}`, 'topic', topic])
    for (const iso of new Set(s.countries)) {
      const c = COUNTRY_BY_ISO2.get(iso)
      if (c) out.push([`country:${iso}`, 'country', c.name])
    }
    for (const sub of subjectsOf(s)) out.push([`name:${sub.toLowerCase()}`, 'name', sub])
    return out
  }
  const shared = new Map<string, number>()
  for (const s of stories) for (const [id] of tiesOf(s)) shared.set(id, (shared.get(id) ?? 0) + 1)

  const nodes = new Map<string, NetNode>()
  const links: NetLink[] = []
  const tie = (story: NetNode, id: string, kind: NetKind, label: string) => {
    let n = nodes.get(id)
    if (!n) nodes.set(id, (n = { id, kind, label, degree: 0 }))
    n.degree++
    story.degree++
    links.push({ s: story.id, t: id })
  }

  for (const s of [...stories].sort((a, b) => a.publishedAt.localeCompare(b.publishedAt) || a.slug.localeCompare(b.slug))) {
    const story: NetNode = { id: `story:${s.slug}`, kind: 'story', label: s.title, degree: 0, href: s.href, date: s.publishedAt.slice(0, 10) }
    const pending = tiesOf(s).filter(([id]) => (shared.get(id) ?? 0) >= minStories)
    if (!pending.length) continue // nothing shared to tie it to: left off rather than floating loose
    nodes.set(story.id, story)
    for (const [id, kind, label] of pending) tie(story, id, kind, label)
  }

  const list = [...nodes.values()]
  const count = (k: NetKind) => list.filter((n) => n.kind === k).length
  return {
    nodes: list,
    links,
    stories: count('story'),
    counts: { topic: count('topic'), country: count('country'), name: count('name') },
    unshared: stories.length - count('story'),
  }
}

export interface NetLayout {
  width: number
  height: number
  nodes: PlacedNode[]
  links: { s: string; t: string; x1: number; y1: number; x2: number; y2: number }[]
  /** Hubs worth a label, biggest first, placed so no two collide. */
  labels: PlacedLabel[]
}

/** Node radius: stories small and equal, the rest growing with the square root of their stories. */
export function radius(n: Pick<NetNode, 'kind' | 'degree'>, narrow: boolean): number {
  const base = narrow ? 2.2 : 3
  return n.kind === 'story' ? base : base + Math.sqrt(n.degree) * (narrow ? 1.4 : 1.9)
}

type SimNode = NetNode & SimulationNodeDatum

/** The story's force layout, run to rest and fitted to a width × height sheet. */
export function layoutNetwork(graph: NetGraph, width: number, height: number, opts: { narrow?: boolean; maxLabels?: number } = {}): NetLayout {
  const narrow = opts.narrow ?? width < 520
  // Seeded start positions, so the same data always draws the same picture.
  let seed = 7
  const rnd = () => {
    seed = (seed * 16807) % 2147483647
    return (seed - 1) / 2147483646
  }
  const nodes: SimNode[] = graph.nodes.map((n) => ({ ...n, x: (rnd() - 0.5) * width * 0.6, y: (rnd() - 0.5) * height * 0.6 }))
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const simLinks = graph.links.map((l) => ({ source: byId.get(l.s)!, target: byId.get(l.t)! }))
  const r = (n: NetNode) => radius(n, narrow)

  const sim = forceSimulation<SimNode>(nodes)
    .force('link', forceLink<SimNode, (typeof simLinks)[number]>(simLinks).distance(narrow ? 20 : 34).strength(0.5))
    .force('charge', forceManyBody<SimNode>().strength((n) => (n.kind === 'story' ? -26 : -50 - n.degree * 4)))
    .force('collide', forceCollide<SimNode>((n) => r(n) + (n.kind === 'story' ? 3 : 5)))
    .force('x', forceX<SimNode>().strength(0.07))
    .force('y', forceY<SimNode>().strength(0.1))
    .stop()
  for (let i = 0; i < 300; i++) sim.tick()

  // Fit the finished layout to the sheet, centred.
  const pad = narrow ? 12 : 18
  const xs = nodes.map((n) => n.x!)
  const ys = nodes.map((n) => n.y!)
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const k = Math.min((width - 2 * pad) / Math.max(1, x1 - x0), (height - 2 * pad) / Math.max(1, y1 - y0))
  const ox = (width - (x1 - x0) * k) / 2
  const oy = (height - (y1 - y0) * k) / 2
  const round = (v: number) => Math.round(v * 10) / 10
  const placed = new Map<string, PlacedNode>()
  for (const n of nodes) {
    const node: PlacedNode = { id: n.id, kind: n.kind, label: n.label, degree: n.degree, x: round(ox + (n.x! - x0) * k), y: round(oy + (n.y! - y0) * k), r: round(r(n)) }
    if (n.href) node.href = n.href
    if (n.date) node.date = n.date
    placed.set(n.id, node)
  }
  const out = [...placed.values()]
  // Stories drawn first, so hubs sit on top of the thread.
  out.sort((a, b) => (a.kind === 'story' ? 0 : 1) - (b.kind === 'story' ? 0 : 1) || a.degree - b.degree)
  const minDeg = narrow ? 8 : 5
  const candidates = out
    .filter((n) => n.kind !== 'story' && n.degree >= minDeg)
    .sort((a, b) => b.degree - a.degree || a.label.localeCompare(b.label))
  const hubs = out.filter((n) => n.kind !== 'story' && n.r >= 5)
  const labels = placeLabels(candidates, hubs, width, height, opts.maxLabels ?? (narrow ? 3 : 7))
  return {
    width,
    height,
    nodes: out,
    links: graph.links.map((l) => {
      const a = placed.get(l.s)!
      const b = placed.get(l.t)!
      return { s: l.s, t: l.t, x1: a.x, y1: a.y, x2: b.x, y2: b.y }
    }),
    labels,
  }
}
