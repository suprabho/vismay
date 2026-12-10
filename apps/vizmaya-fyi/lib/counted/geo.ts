import { geoEqualEarth, geoPath } from 'd3-geo'
import { feature } from 'topojson-client'
import type { GeometryCollection, Topology } from 'topojson-specification'
import world from 'world-atlas/countries-110m.json'
import { COUNTRIES } from './countries'

/**
 * The world map /counted draws, as SVG path strings computed on the server
 * (Equal Earth, Natural Earth 1:110m via world-atlas), so the page ships no
 * map code. Countries the 1:110m map has no shape for (Singapore, Malta,
 * Palau, the small island states, Kosovo) are drawn as dots at their
 * representative point. Server only.
 */

export const MAP_WIDTH = 960
export const MAP_HEIGHT = 468

export interface MapShape {
  iso2: string | null
  name: string
  d: string
}

export interface MapDot {
  iso2: string
  name: string
  x: number
  y: number
}

export interface WorldGeometry {
  shapes: MapShape[]
  dots: MapDot[]
}

let cached: WorldGeometry | null = null

export function worldGeometry(): WorldGeometry {
  if (cached) return cached
  const topo = world as unknown as Topology<{ countries: GeometryCollection<{ name: string }> }>
  const land = feature(topo, topo.objects.countries)
  // Antarctica is left off: no story covers it and it takes a fifth of the frame.
  const features = land.features.filter((f) => f.properties?.name !== 'Antarctica')
  const projection = geoEqualEarth().fitExtent(
    [
      [4, 4],
      [MAP_WIDTH - 4, MAP_HEIGHT - 4],
    ],
    { type: 'FeatureCollection', features },
  )
  const path = geoPath(projection)
  const byNumeric = new Map(COUNTRIES.filter((c) => c.numeric).map((c) => [c.numeric, c]))
  const shapes: MapShape[] = []
  const drawn = new Set<string>()
  for (const f of features) {
    const d = path(f)
    if (!d) continue
    const ref = f.id !== undefined ? byNumeric.get(String(f.id).padStart(3, '0')) : undefined
    // Kosovo has no id in world-atlas; match it by name.
    const iso2 = ref?.iso2 ?? (f.properties?.name === 'Kosovo' ? 'XK' : null)
    if (iso2) drawn.add(iso2)
    shapes.push({ iso2, name: ref?.name ?? f.properties?.name ?? '', d: d.replace(/(\.\d)\d+/g, '$1') })
  }
  const dots: MapDot[] = []
  for (const c of COUNTRIES) {
    if (drawn.has(c.iso2)) continue
    const p = projection([c.lng, c.lat])
    if (p) dots.push({ iso2: c.iso2, name: c.name, x: Math.round(p[0] * 10) / 10, y: Math.round(p[1] * 10) / 10 })
  }
  cached = { shapes, dots }
  return cached
}
