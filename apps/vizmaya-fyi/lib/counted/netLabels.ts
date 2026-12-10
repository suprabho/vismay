import type { NetNode } from './network'

/**
 * Label placement for the /counted network, shared by the server layout and
 * the browser (which re-labels whatever is highlighted). No d3 here, so the
 * client bundle stays small. Pure.
 */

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

/** Width of a mono label: JetBrains Mono's advance is 0.6em. */
export const labelWidth = (text: string, size: number) => text.length * size * 0.6

/**
 * Labels the biggest hubs first, each at the first of right, left, above or
 * below its dot where it overlaps no earlier label, no other hub and stays on
 * the sheet; a hub with no free spot goes unlabelled (its tooltip still names it).
 */
export function placeLabels(
  candidates: PlacedNode[],
  hubs: PlacedNode[],
  width: number,
  height: number,
  max: number,
  opts: { must?: number; sizeOf?: (n: PlacedNode, biggest: number) => number } = {},
): PlacedLabel[] {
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
    const size = opts.sizeOf ? opts.sizeOf(n, big) : n.degree >= Math.max(20, big * 0.5) ? 13 : 10.5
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
    // The first `must` (default two) are always named: if every spot is taken, the first spot on the sheet wins.
    const must = out.length < (opts.must ?? 2)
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

