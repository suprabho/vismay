import { forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type SimulationNodeDatum } from 'd3-force'
import { COUNTRY_BY_ISO2 } from './countries'
import type { CountedStory } from './types'

/**
 * The story's opening network, rebuilt from counted_stories: every classified
 * story tied to its topic, the countries it is about and the subjects it
 * shares with other stories. Laid out once on the server, deterministically
 * (seeded start, simulation run to rest), the way the 27 October story did.
 * Pure: no I/O.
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
}

/** Labels for the topic a story is filed under: its industry for desk stories, its strand otherwise. */
export interface TopicLabels {
  industries: Map<string, string>
  strands: Map<string, string>
}

/**
 * Stories, linked to topics, countries and names. A subject becomes a name
 * node only when two or more stories share it (single mentions would bury the
 * graph in leaves as the desk grows), and never when it is one of the
 * story's countries under another spelling.
 */
export function buildNetwork(input: CountedStory[], labels: TopicLabels, minNameStories = 2): NetGraph {
  const stories = input.filter((s) => s.classifiedAt)
  const countryNames = new Set([...COUNTRY_BY_ISO2.values()].map((c) => c.name.toLowerCase()))
  const subjectCount = new Map<string, number>()
  const subjectsOf = (s: CountedStory) => [...new Set(s.subjects.map((x) => x.trim()).filter((x) => x && !countryNames.has(x.toLowerCase())))]
  for (const s of stories) for (const sub of subjectsOf(s)) subjectCount.set(sub, (subjectCount.get(sub) ?? 0) + 1)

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
    const topic = s.industry ? labels.industries.get(s.industry) : s.strand && s.strand !== 'other' ? labels.strands.get(s.strand) : undefined
    const pending: [string, NetKind, string][] = []
    if (topic) pending.push([`topic:${topic}`, 'topic', topic])
    for (const iso of new Set(s.countries)) {
      const c = COUNTRY_BY_ISO2.get(iso)
      if (c) pending.push([`country:${iso}`, 'country', c.name])
    }
    for (const sub of subjectsOf(s)) if ((subjectCount.get(sub) ?? 0) >= minNameStories) pending.push([`name:${sub.toLowerCase()}`, 'name', sub])
    if (!pending.length) continue // nothing to tie it to: left off rather than floating loose
    nodes.set(story.id, story)
    for (const [id, kind, label] of pending) tie(story, id, kind, label)
  }

  const list = [...nodes.values()]
  const count = (k: NetKind) => list.filter((n) => n.kind === k).length
  return { nodes: list, links, stories: count('story'), counts: { topic: count('topic'), country: count('country'), name: count('name') } }
}

export interface PlacedNode extends NetNode {
  x: number
  y: number
  r: number
}

export interface PlacedLabel {
  node: PlacedNode
  x: number
  y: number
  anchor: 'start' | 'end' | 'middle'
  size: number
}

export interface NetLayout {
  width: number
  height: number
  nodes: PlacedNode[]
  links: { x1: number; y1: number; x2: number; y2: number }[]
  /** Hubs worth a label, biggest first, placed so no two collide. */
  labels: PlacedLabel[]
}

/** Width of a mono label: JetBrains Mono's advance is 0.6em. */
const labelWidth = (text: string, size: number) => text.length * size * 0.6

/**
 * Labels the biggest hubs first, each at the first of right, left, above or
 * below its dot where it overlaps no earlier label, no other hub and stays on
 * the sheet; a hub with no free spot goes unlabelled (its tooltip still names it).
 */
function placeLabels(candidates: PlacedNode[], hubs: PlacedNode[], width: number, height: number, max: number): PlacedLabel[] {
  const big = candidates[0]?.degree ?? 0
  const boxes: { x0: number; y0: number; x1: number; y1: number }[] = []
  const out: PlacedLabel[] = []
  const hits = (b: { x0: number; y0: number; x1: number; y1: number }) =>
    b.x0 < 2 ||
    b.y0 < 2 ||
    b.x1 > width - 2 ||
    b.y1 > height - 2 ||
    boxes.some((o) => b.x0 < o.x1 && b.x1 > o.x0 && b.y0 < o.y1 && b.y1 > o.y0)
  for (const n of hubs) boxes.push({ x0: n.x - n.r, y0: n.y - n.r, x1: n.x + n.r, y1: n.y + n.r })
  for (const n of candidates) {
    if (out.length >= max) break
    const size = n.degree >= Math.max(20, big * 0.5) ? 13 : 10.5
    const w = labelWidth(n.label, size)
    const gap = n.r + 3
    const spots: Omit<PlacedLabel, 'node' | 'size'>[] = [
      { x: n.x + gap, y: n.y + size * 0.35, anchor: 'start' },
      { x: n.x - gap, y: n.y + size * 0.35, anchor: 'end' },
      { x: n.x, y: n.y - gap - 2, anchor: 'middle' },
      { x: n.x, y: n.y + gap + size * 0.8, anchor: 'middle' },
      { x: n.x + gap * 0.7, y: n.y - gap * 0.7, anchor: 'start' },
      { x: n.x + gap * 0.7, y: n.y + gap * 0.7 + size * 0.7, anchor: 'start' },
      { x: n.x - gap * 0.7, y: n.y - gap * 0.7, anchor: 'end' },
      { x: n.x - gap * 0.7, y: n.y + gap * 0.7 + size * 0.7, anchor: 'end' },
    ]
    // The two biggest hubs are always named: if every spot is taken, the first spot on the sheet wins.
    const must = out.length < 2
    for (const spot of spots) {
      const x0 = spot.anchor === 'start' ? spot.x : spot.anchor === 'end' ? spot.x - w : spot.x - w / 2
      const box = { x0: x0 - 1, y0: spot.y - size * 0.8, x1: x0 + w + 1, y1: spot.y + size * 0.25 }
      // The label's own dot is not in its way.
      const own = boxes.findIndex((b) => b.x0 === n.x - n.r && b.y0 === n.y - n.r && b.x1 === n.x + n.r)
      const saved = own >= 0 ? boxes.splice(own, 1)[0] : null
      const clash = hits(box)
      if (saved) boxes.splice(own, 0, saved)
      if (clash) continue
      boxes.push(box)
      out.push({ node: n, size, ...spot })
      break
    }
    if (must && out[out.length - 1]?.node !== n) {
      const spot = n.x + gap + w < width - 2 ? spots[0] : spots[1]
      const x0 = spot.anchor === 'start' ? spot.x : spot.x - w
      boxes.push({ x0, y0: spot.y - size * 0.8, x1: x0 + w, y1: spot.y + size * 0.25 })
      out.push({ node: n, size, ...spot })
    }
  }
  return out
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
    .force('link', forceLink<SimNode, (typeof simLinks)[number]>(simLinks).distance(narrow ? 16 : 24).strength(0.6))
    .force('charge', forceManyBody<SimNode>().strength((n) => (n.kind === 'story' ? -14 : -30 - n.degree * 3)))
    .force('collide', forceCollide<SimNode>((n) => r(n) + 1.5))
    .force('x', forceX<SimNode>().strength(0.09))
    .force('y', forceY<SimNode>().strength(0.12))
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
  const labels = placeLabels(candidates, hubs, width, height, opts.maxLabels ?? (narrow ? 5 : 12))
  return {
    width,
    height,
    nodes: out,
    links: graph.links.map((l) => {
      const a = placed.get(l.s)!
      const b = placed.get(l.t)!
      return { x1: a.x, y1: a.y, x2: b.x, y2: b.y }
    }),
    labels,
  }
}
