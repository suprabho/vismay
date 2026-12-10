import type { CountryRegion } from '@/lib/counted/countries'
import type { WorldGeometry } from '@/lib/counted/geo'
import { MAP_HEIGHT, MAP_WIDTH } from '@/lib/counted/geo'
import { formatYear } from '@/lib/counted/compute'
import ChartFrame from './ChartFrame'

/**
 * /counted's charts: server markup, made interactive by ChartFrame's
 * tooltips. Marks carry the series colours; every text stays in the text
 * inks. Colours are the page's CSS variables (app/counted/page.tsx).
 */

const fmt = (n: number) => n.toLocaleString('en-US')

/** A position along a dot plot, kept 8px inside each end so edge dots aren't cut in half. */
const inset = (t: number) => `calc(8px + (100% - 16px) * ${t})`

export interface Series {
  label: string
  color: string
}

export const ERA_SERIES: Series[] = [
  { label: 'Engine era', color: 'var(--engine)' },
  { label: 'Agent era', color: 'var(--agents)' },
]

export function Legend({ series }: { series: Series[] }) {
  return (
    <ul className="mb-4 flex flex-wrap gap-x-5 gap-y-1 text-[11px] uppercase tracking-[0.12em] text-[var(--muted)]">
      {series.map((s) => (
        <li key={s.label} className="flex items-center gap-2">
          <span aria-hidden className="inline-block h-[10px] w-[10px] rounded-[2px]" style={{ background: s.color }} />
          {s.label}
        </li>
      ))}
    </ul>
  )
}

export interface BarRow {
  id: string
  label: string
  /** One value per series. */
  values: number[]
  tip?: string
  href?: string
}

/** Horizontal bars, one row per category, stacked when there are two series. */
export function HBars({
  rows,
  series = [{ label: '', color: 'var(--teal)' }],
  max,
  labelWidth = 'w-[38%] sm:w-56',
}: {
  rows: BarRow[]
  series?: Series[]
  max?: number
  labelWidth?: string
}) {
  const top = max ?? Math.max(1, ...rows.map((r) => r.values.reduce((a, b) => a + b, 0)))
  return (
    <ChartFrame>
      {series.length > 1 && <Legend series={series} />}
      <ul className="space-y-[6px]">
        {rows.map((r) => {
          const total = r.values.reduce((a, b) => a + b, 0)
          const tip =
            r.tip ??
            [r.label, series.length > 1 ? r.values.map((v, i) => `${series[i].label}: ${fmt(v)}`).join('\n') : null, series.length > 1 ? `Total: ${fmt(total)}` : `${fmt(total)}`]
              .filter(Boolean)
              .join('\n')
          const lastNonZero = r.values.reduce((last, v, i) => (v > 0 ? i : last), -1)
          return (
            <li key={r.id} className="flex items-center gap-3 text-[12.5px]" data-tip={tip} tabIndex={0} aria-label={tip.replace(/\n/g, ', ')}>
              <span className={`${labelWidth} shrink-0 truncate text-[var(--ink)]`} title={r.label}>
                {r.href ? (
                  <a href={r.href} className="underline decoration-[var(--line-strong)] underline-offset-[3px] hover:text-[var(--teal)]">
                    {r.label}
                  </a>
                ) : (
                  r.label
                )}
              </span>
              <span className="flex h-[22px] min-w-0 flex-1 items-center">
                <span className="flex h-[14px] items-stretch gap-[2px]" style={{ width: `calc((100% - 44px) * ${total / top})` }}>
                  {r.values.map((v, i) =>
                    v > 0 ? (
                      <span
                        key={i}
                        className={i === lastNonZero ? 'rounded-r-[4px]' : ''}
                        style={{ flexGrow: v, flexBasis: 0, background: series[i].color, minWidth: 2 }}
                      />
                    ) : null,
                  )}
                </span>
                <span className="ml-2 shrink-0 font-[family-name:var(--font-jetbrains-mono)] text-[12px] tabular-nums text-[var(--ink)]">
                  {fmt(total)}
                </span>
              </span>
            </li>
          )
        })}
      </ul>
    </ChartFrame>
  )
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** A month label at the first week of each month, unless too close to the last label or to the end. */
function monthTicks(weeks: { start: string }[]): { start: string; label: string | null; quarter: boolean }[] {
  let lastAt = -Infinity
  return weeks.map((w, i) => {
    const m = new Date(`${w.start}T00:00:00Z`).getUTCMonth()
    const prev = i ? new Date(`${weeks[i - 1].start}T00:00:00Z`).getUTCMonth() : -1
    if (m === prev || i - lastAt < 3 || i > weeks.length - 3) return { start: w.start, label: null, quarter: false }
    lastAt = i
    return { start: w.start, label: MONTHS[m], quarter: m % 3 === 0 }
  })
}

function niceStep(max: number): number {
  const raw = max / 4
  const pow = 10 ** Math.floor(Math.log10(Math.max(1, raw)))
  for (const m of [1, 2, 5, 10]) if (raw <= m * pow) return m * pow
  return 10 * pow
}

/** Stories a week, engine era under agent era, one column per week. */
export function PaceColumns({
  weeks,
  breakWeek,
}: {
  weeks: { start: string; engine: number; agents: number }[]
  /** The week the first agent-written story was published (YYYY-MM-DD of its Monday). */
  breakWeek: string | null
}) {
  const max = Math.max(1, ...weeks.map((w) => w.engine + w.agents))
  const step = niceStep(max)
  const top = Math.ceil(max / step) * step
  const ticks = Array.from({ length: top / step + 1 }, (_, i) => i * step)
  return (
    <ChartFrame>
      <Legend series={ERA_SERIES} />
      <div className="relative flex">
        <div className="relative mr-2 w-7 shrink-0 font-[family-name:var(--font-jetbrains-mono)] text-[10px] tabular-nums text-[var(--muted)]">
          {ticks.map((t) => (
            <span key={t} className="absolute right-0 translate-y-1/2" style={{ bottom: `${(t / top) * 100}%` }}>
              {t}
            </span>
          ))}
        </div>
        <div className="relative h-[220px] flex-1">
          {ticks.map((t) => (
            <span
              key={t}
              aria-hidden
              className={`absolute inset-x-0 h-px ${t === 0 ? 'bg-[var(--axis)]' : 'bg-[var(--grid)]'}`}
              style={{ bottom: `${(t / top) * 100}%` }}
            />
          ))}
          <div className="absolute inset-0 flex items-end">
            {weeks.map((w) => {
              const d = new Date(`${w.start}T00:00:00Z`)
              const label = `Week of ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`
              const tip = `${label}\nEngine era: ${w.engine}\nAgent era: ${w.agents}`
              const total = w.engine + w.agents
              return (
                <div key={w.start} className="relative flex h-full flex-1 items-end justify-center" data-tip={tip}>
                  {w.start === breakWeek && (
                    <span aria-hidden className="absolute bottom-0 left-0 top-0 border-l border-dashed border-[var(--ink)] opacity-40" />
                  )}
                  <div className="flex w-[70%] max-w-[16px] flex-col-reverse gap-[2px]" style={{ height: `${(total / top) * 100}%` }}>
                    {w.engine > 0 && (
                      <span className={w.agents ? '' : 'rounded-t-[4px]'} style={{ flexGrow: w.engine, flexBasis: 0, background: 'var(--engine)' }} />
                    )}
                    {w.agents > 0 && <span className="rounded-t-[4px]" style={{ flexGrow: w.agents, flexBasis: 0, background: 'var(--agents)' }} />}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </div>
      <div className="ml-9 flex font-[family-name:var(--font-jetbrains-mono)] text-[10px] uppercase tracking-[0.08em] text-[var(--muted)]">
        {monthTicks(weeks).map((t) => (
          <span key={t.start} className="relative h-4 flex-1">
            {t.label && (
              <span className={`absolute left-0 top-1 whitespace-nowrap ${t.quarter ? '' : 'hidden sm:inline'}`}>{t.label}</span>
            )}
          </span>
        ))}
      </div>
    </ChartFrame>
  )
}

/** Sequential steps for the map: how many stories cover a country. */
export const MAP_STEPS = [
  { min: 1, label: '1', color: '#cfe5e0' },
  { min: 2, label: '2–3', color: '#93c8be' },
  { min: 4, label: '4–9', color: '#4fa497' },
  { min: 10, label: '10–24', color: '#16796d' },
  { min: 25, label: '25+', color: '#0a4b44' },
]

function stepColor(n: number): string {
  if (!n) return 'var(--map-zero)'
  let c = MAP_STEPS[0].color
  for (const s of MAP_STEPS) if (n >= s.min) c = s.color
  return c
}

export function WorldMap({ geometry, counts }: { geometry: WorldGeometry; counts: Record<string, number> }) {
  const tip = (name: string, iso2: string | null) => {
    const n = iso2 ? (counts[iso2] ?? 0) : 0
    return `${name}\n${n ? `${n} ${n === 1 ? 'story' : 'stories'}` : 'No story yet'}`
  }
  return (
    <ChartFrame>
      <svg viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`} className="block h-auto w-full" role="img" aria-label="Map of countries the stories cover, shaded by number of stories">
        {geometry.shapes.map((s, i) => (
          <path
            key={`${s.iso2 ?? s.name}-${i}`}
            d={s.d}
            fill={stepColor(s.iso2 ? (counts[s.iso2] ?? 0) : 0)}
            stroke="var(--cream)"
            strokeWidth={0.6}
            data-tip={tip(s.name, s.iso2)}
          />
        ))}
        {geometry.dots.map((d) => {
          const n = counts[d.iso2] ?? 0
          return (
            <g key={d.iso2} data-tip={tip(d.name, d.iso2)}>
              <circle cx={d.x} cy={d.y} r={9} fill="transparent" />
              <circle cx={d.x} cy={d.y} r={n ? 4 : 2.5} fill={stepColor(n)} stroke="var(--cream)" strokeWidth={1.5} />
            </g>
          )
        })}
      </svg>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] uppercase tracking-[0.12em] text-[var(--muted)]">
        <span>Stories</span>
        <span className="flex items-center gap-[6px]">
          <span aria-hidden className="inline-block h-[10px] w-[16px] rounded-[2px]" style={{ background: 'var(--map-zero)' }} />
          None
        </span>
        {MAP_STEPS.map((s) => (
          <span key={s.label} className="flex items-center gap-[6px]">
            <span aria-hidden className="inline-block h-[10px] w-[16px] rounded-[2px]" style={{ background: s.color }} />
            {s.label}
          </span>
        ))}
      </div>
    </ChartFrame>
  )
}

/** Covered out of total, one meter per region. */
export function RegionMeters({ regions }: { regions: { region: CountryRegion; covered: number; total: number }[] }) {
  return (
    <ChartFrame>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-5">
        {regions.map((r) => {
          const tip = `${r.region}\n${r.covered} of ${r.total} countries covered (${Math.round((r.covered / r.total) * 100)}%)`
          return (
            <li key={r.region} data-tip={tip} tabIndex={0} aria-label={tip.replace('\n', ': ')}>
              <div className="flex items-baseline justify-between">
                <span className="text-[11px] uppercase tracking-[0.14em] text-[var(--muted)]">{r.region}</span>
                <span className="font-[family-name:var(--font-jetbrains-mono)] text-[12px] tabular-nums">
                  <strong className="font-semibold">{r.covered}</strong>
                  <span className="text-[var(--muted)]">/{r.total}</span>
                </span>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#d7e9e5]">
                <div className="h-full rounded-full bg-[var(--teal)]" style={{ width: `${(r.covered / r.total) * 100}%` }} />
              </div>
            </li>
          )
        })}
      </ul>
    </ChartFrame>
  )
}

/** Words in each title, story by story in date order, with each era's average. */
export function TitleDots({
  points,
  avgEngine,
  avgAgents,
}: {
  points: { slug: string; title: string; href: string; words: number; kind: 'html' | 'engine'; date: string }[]
  avgEngine: number
  avgAgents: number
}) {
  const top = Math.max(12, ...points.map((p) => p.words)) + 2
  const ticks = [0, 5, 10, 15, 20, 25].filter((t) => t <= top)
  const n = Math.max(1, points.length - 1)
  const firstAgent = points.findIndex((p) => p.kind === 'html')
  return (
    <ChartFrame>
      <Legend series={ERA_SERIES} />
      <div className="relative flex">
        <div className="relative mr-2 w-7 shrink-0 font-[family-name:var(--font-jetbrains-mono)] text-[10px] tabular-nums text-[var(--muted)]">
          {ticks.map((t) => (
            <span key={t} className="absolute right-0 translate-y-1/2" style={{ bottom: `${(t / top) * 100}%` }}>
              {t}
            </span>
          ))}
        </div>
        <div className="relative h-[220px] flex-1">
          {ticks.map((t) => (
            <span key={t} aria-hidden className={`absolute inset-x-0 h-px ${t ? 'bg-[var(--grid)]' : 'bg-[var(--axis)]'}`} style={{ bottom: `${(t / top) * 100}%` }} />
          ))}
          {/* Era averages, drawn across each era's stretch. */}
          {firstAgent > 0 && (
            <span
              aria-hidden
              className="absolute h-[2px] bg-[var(--engine)] opacity-60"
              style={{ left: inset(0), width: `calc((100% - 16px) * ${firstAgent / n})`, bottom: `${(avgEngine / top) * 100}%` }}
            />
          )}
          {firstAgent >= 0 && (
            <span
              aria-hidden
              className="absolute h-[2px] bg-[var(--agents)] opacity-60"
              style={{ left: inset(firstAgent / n), right: 8, bottom: `${(avgAgents / top) * 100}%` }}
            />
          )}
          {points.map((p, i) => {
            const tip = `${p.title}\n${p.words} words · ${p.date.slice(0, 10)}`
            return (
              <a
                key={p.slug}
                href={p.href}
                data-tip={tip}
                aria-label={tip.replace('\n', ', ')}
                className="absolute flex h-4 w-4 -translate-x-1/2 translate-y-1/2 items-center justify-center"
                style={{ left: inset(i / n), bottom: `${(p.words / top) * 100}%` }}
              >
                <span
                  className="block h-[8px] w-[8px] rounded-full ring-2 ring-[var(--cream)]"
                  style={{ background: p.kind === 'engine' ? 'var(--engine)' : 'var(--agents)' }}
                />
              </a>
            )
          })}
        </div>
      </div>
      <p className="ml-9 mt-2 text-[11px] text-[var(--muted)]">
        Oldest story on the left, newest on the right. Lines: each era&apos;s average, {avgEngine} and {avgAgents} words.
      </p>
    </ChartFrame>
  )
}

/** A log ruler of how far back each story's argument starts. */
export function Ruler({
  points,
  currentYear,
}: {
  points: { slug: string; title: string; href: string; startYear: number; yearsBack: number }[]
  currentYear: number
}) {
  const maxBack = Math.max(10_000, ...points.map((p) => p.yearsBack))
  const span = Math.log10(maxBack) + 0.15
  const x = (back: number) => Math.log10(back) / span
  const ROW = 11
  const sorted = [...points].sort((a, b) => a.yearsBack - b.yearsBack)
  // Stack dots that would overlap: a dot takes the lowest free row near its x.
  // "Near" is a share of the width, so phones (a narrower ruler) stack sooner.
  const stack = (near: number) => {
    const placed: { x: number; row: number }[] = []
    return sorted.map((p) => {
      const px = x(p.yearsBack)
      let row = 0
      while (placed.some((q) => q.row === row && Math.abs(q.x - px) < near)) row++
      placed.push({ x: px, row })
      return { ...p, px, row }
    })
  }
  const grid = [1, 10, 100, 1000, 10_000, 100_000].filter((g) => g <= maxBack * 1.2)
  const plot = (rows: ReturnType<typeof stack>, className: string) => (
    <div className={`relative ${className}`} style={{ height: Math.max(120, (Math.max(0, ...rows.map((r) => r.row)) + 2) * ROW) }}>
      {grid.map((g) => (
        <span key={g} aria-hidden className="absolute bottom-0 top-0 w-px bg-[var(--grid)]" style={{ left: inset(x(g)) }} />
      ))}
      <span aria-hidden className="absolute inset-x-0 bottom-0 h-px bg-[var(--axis)]" />
      {rows.map((p) => {
        const tip = `${p.title}\nStarts ${formatYear(p.startYear)}${p.yearsBack > 1 ? `, ${fmt(p.yearsBack - 1)} years before ${currentYear}` : ''}`
        return (
          <a
            key={p.slug}
            href={p.href}
            data-tip={tip}
            aria-label={tip.replace('\n', ', ')}
            className="absolute flex h-[14px] w-[14px] -translate-x-1/2 items-center justify-center"
            style={{ left: inset(p.px), bottom: p.row * ROW }}
          >
            <span className="block h-[8px] w-[8px] rounded-full bg-[var(--teal)] ring-2 ring-[var(--cream)]" />
          </a>
        )
      })}
    </div>
  )
  return (
    <ChartFrame>
      {plot(stack(0.011), 'hidden sm:block')}
      {plot(stack(0.03), 'sm:hidden')}
      <div className="relative mt-2 h-4 font-[family-name:var(--font-jetbrains-mono)] text-[10px] uppercase tracking-[0.08em] text-[var(--muted)]">
        {grid.map((g, i) => (
          <span key={g} className={`absolute whitespace-nowrap ${i ? '-translate-x-1/2' : ''}`} style={{ left: i ? inset(x(g)) : 0 }}>
            {g === 1 ? 'Now' : fmt(g)}
            {g > 1 && <span className="hidden sm:inline"> years</span>}
          </span>
        ))}
      </div>
      <p className="mt-1 text-[11px] text-[var(--muted)] sm:hidden">Years before today</p>
    </ChartFrame>
  )
}
