'use client'

import { useMemo, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { ArrowUpRightIcon, XIcon } from '@phosphor-icons/react'
import { placeLabels, type PlacedLabel, type PlacedNode } from '@/lib/counted/netLabels'
import type { NetKind, NetLayout } from '@/lib/counted/network'

/**
 * The story's opening network, made explorable: hover (or focus) a dot to
 * light up what it touches, click to pin it, and the panel lists its stories
 * and the hubs that travel with it. Legend chips hide a kind. Positions come
 * from the server (lib/counted/network.ts); this only draws and reacts.
 */

const SHEET = {
  '--net-paper': '#332E6B',
  '--net-panel': '#2A2659',
  '--net-ink': '#ECE9FF',
  '--net-muted': 'rgba(236,233,255,0.62)',
  '--net-thread': 'rgba(236,233,255,1)',
  '--net-story': '#ECE9FF',
  '--net-topic': '#F2A654',
  '--net-country': '#8FD9C6',
  '--net-name': '#E8A3B1',
} as CSSProperties

const COLOR: Record<NetKind, string> = {
  story: 'var(--net-story)',
  topic: 'var(--net-topic)',
  country: 'var(--net-country)',
  name: 'var(--net-name)',
}

const KIND_LABEL: Record<NetKind, string> = { story: 'Story', topic: 'Topic', country: 'Country', name: 'Name' }
const TOGGLES: NetKind[] = ['topic', 'country', 'name']
const MONO = 'font-[family-name:var(--font-jetbrains-mono)]'

const fmt = (n: number) => n.toLocaleString('en-US')
const plural = (n: number, one: string, many = `${one}s`) => `${fmt(n)} ${n === 1 ? one : many}`
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s)

type Graph = {
  byId: Map<string, PlacedNode>
  adj: Map<string, Set<string>>
}

function useGraph(layout: NetLayout): Graph {
  return useMemo(() => {
    const byId = new Map(layout.nodes.map((n) => [n.id, n]))
    const adj = new Map<string, Set<string>>()
    for (const l of layout.links) {
      if (!adj.has(l.s)) adj.set(l.s, new Set())
      if (!adj.has(l.t)) adj.set(l.t, new Set())
      adj.get(l.s)!.add(l.t)
      adj.get(l.t)!.add(l.s)
    }
    return { byId, adj }
  }, [layout])
}

/** Hubs that share stories with `id`, most shared first. */
function companions(id: string, g: Graph, hidden: Set<NetKind>): { node: PlacedNode; shared: number }[] {
  const counts = new Map<string, number>()
  for (const story of g.adj.get(id) ?? []) {
    for (const other of g.adj.get(story) ?? []) {
      if (other === id) continue
      const n = g.byId.get(other)
      if (!n || hidden.has(n.kind)) continue
      counts.set(other, (counts.get(other) ?? 0) + 1)
    }
  }
  return [...counts.entries()]
    .map(([o, shared]) => ({ node: g.byId.get(o)!, shared }))
    .sort((a, b) => b.shared - a.shared || b.node.degree - a.node.degree || a.node.label.localeCompare(b.node.label))
}

function Sheet({
  layout,
  className,
  alt,
  active,
  hidden,
  onHover,
  onPick,
}: {
  layout: NetLayout
  className: string
  alt: string
  active: string | null
  hidden: Set<NetKind>
  onHover: (id: string | null) => void
  onPick: (id: string | null) => void
}) {
  const g = useGraph(layout)

  // Rings out from the active dot: 0 itself, 1 what it touches, 2 one step further.
  const ring = useMemo(() => {
    const m = new Map<string, number>()
    if (!active || !g.byId.has(active)) return m
    m.set(active, 0)
    for (const a of g.adj.get(active) ?? []) {
      m.set(a, 1)
      for (const b of g.adj.get(a) ?? []) if (!m.has(b)) m.set(b, 2)
    }
    return m
  }, [active, g])

  const visible = (n: PlacedNode) => !hidden.has(n.kind)

  const labels: PlacedLabel[] = useMemo(() => {
    const hubs = layout.nodes.filter((n) => n.kind !== 'story' && n.r >= 5 && !hidden.has(n.kind))
    if (!active || !g.byId.has(active)) return layout.labels.filter((l) => !hidden.has(l.node.kind))
    const a = g.byId.get(active)!
    const head = { ...a, label: a.kind === 'story' ? clip(a.label, 44) : a.label }
    // A story names its hubs; a hub names the hubs its stories share most.
    const near =
      a.kind === 'story'
        ? [...(g.adj.get(active) ?? [])].map((id) => g.byId.get(id)!).filter(visible).sort((x, y) => y.degree - x.degree)
        : companions(active, g, hidden).slice(0, 6).map((c) => c.node)
    return placeLabels([head, ...near], hubs, layout.width, layout.height, 8, {
      must: 1,
      sizeOf: (n) => (n.id === active ? 13 : 10.5),
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, g, hidden, layout])

  const level = (id: string) => (active ? (ring.get(id) ?? 3) : -1)
  const nodeOpacity = (id: string) => [1, 1, 0.5, 0.1][level(id)] ?? 1
  const linkStyle = (s: string, t: string) => {
    if (!active) return { opacity: 0.16, width: 0.7 }
    if (s === active || t === active) return { opacity: 0.75, width: 1.1 }
    const ls = level(s)
    const lt = level(t)
    if (ls <= 2 && lt <= 2 && Math.min(ls, lt) === 1) return { opacity: 0.22, width: 0.7 }
    return { opacity: 0.03, width: 0.6 }
  }

  return (
    <svg
      viewBox={`0 0 ${layout.width} ${layout.height}`}
      className={`block h-auto w-full touch-manipulation select-none ${className}`}
      role="group"
      aria-label={alt}
      onClick={(e) => {
        if (e.target === e.currentTarget) onPick(null)
      }}
      onPointerLeave={() => onHover(null)}
    >
      <rect width={layout.width} height={layout.height} fill="transparent" onClick={() => onPick(null)} />
      <g aria-hidden className="pointer-events-none">
        {layout.links.map((l, i) => {
          const a = g.byId.get(l.s)!
          const b = g.byId.get(l.t)!
          if (!visible(a) || !visible(b)) return null
          const st = linkStyle(l.s, l.t)
          return (
            <line
              key={i}
              x1={l.x1}
              y1={l.y1}
              x2={l.x2}
              y2={l.y2}
              stroke="var(--net-thread)"
              strokeOpacity={st.opacity}
              strokeWidth={st.width}
              className="motion-safe:transition-[stroke-opacity] motion-safe:duration-200"
            />
          )
        })}
      </g>
      {layout.nodes.map((n) => {
        if (!visible(n)) return null
        const isHub = n.kind !== 'story'
        const on = n.id === active
        return (
          <g
            key={n.id}
            role="button"
            tabIndex={isHub ? 0 : -1}
            aria-label={isHub ? `${n.label}, ${KIND_LABEL[n.kind].toLowerCase()}, ${plural(n.degree, 'story', 'stories')}` : n.label}
            aria-pressed={on}
            className="cursor-pointer outline-none motion-safe:transition-opacity motion-safe:duration-200 [&:focus-visible>circle:last-child]:stroke-[var(--net-ink)] [&:focus-visible>circle:last-child]:[stroke-width:2]"
            style={{ opacity: nodeOpacity(n.id) }}
            onPointerEnter={() => onHover(n.id)}
            onFocus={() => onHover(n.id)}
            onBlur={() => onHover(null)}
            onClick={(e) => {
              e.stopPropagation()
              onPick(n.id)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                onPick(n.id)
              }
            }}
          >
            {/* A story dot is tiny: a transparent ring makes it easy to hit. */}
            <circle cx={n.x} cy={n.y} r={Math.max(n.r + 2, 6)} fill="transparent" />
            {on && <circle cx={n.x} cy={n.y} r={n.r + 4} fill="none" stroke={COLOR[n.kind]} strokeOpacity={0.5} strokeWidth={1.5} />}
            <circle
              cx={n.x}
              cy={n.y}
              r={n.r}
              fill={COLOR[n.kind]}
              fillOpacity={n.kind === 'story' ? 0.9 : 1}
              stroke="var(--net-paper)"
              strokeWidth={isHub ? 1 : 0}
            />
          </g>
        )
      })}
      <g aria-hidden className={`pointer-events-none ${MONO}`}>
        {labels.map((l) => (
          <text
            key={l.node.id}
            x={l.x}
            y={l.y}
            textAnchor={l.anchor}
            fontSize={l.size}
            fontWeight={700}
            fill={COLOR[l.node.kind]}
            stroke="var(--net-paper)"
            strokeWidth={3.5}
            strokeLinejoin="round"
            paintOrder="stroke"
          >
            {l.node.label}
          </text>
        ))}
      </g>
    </svg>
  )
}

function HubButton({ node, note, onPick }: { node: PlacedNode; note: string; onPick: (id: string) => void }) {
  return (
    <button
      type="button"
      onClick={() => onPick(node.id)}
      className="flex w-full items-center gap-2 rounded-[3px] px-2 py-[5px] text-left hover:bg-white/10 focus-visible:bg-white/10 focus-visible:outline-none"
    >
      <span aria-hidden className="h-[9px] w-[9px] shrink-0 rounded-full" style={{ background: COLOR[node.kind] }} />
      <span className="min-w-0 flex-1 truncate">{node.label}</span>
      <span className={`${MONO} shrink-0 text-[11px] tabular-nums text-[var(--net-muted)]`}>{note}</span>
    </button>
  )
}

function Panel({
  layout,
  active,
  pinned,
  hidden,
  onPick,
}: {
  layout: NetLayout
  active: string | null
  pinned: boolean
  hidden: Set<NetKind>
  onPick: (id: string | null) => void
}) {
  const g = useGraph(layout)
  const node = active ? g.byId.get(active) : undefined

  if (!node) {
    const top = layout.nodes
      .filter((n) => n.kind !== 'story' && !hidden.has(n.kind))
      .sort((a, b) => b.degree - a.degree || a.label.localeCompare(b.label))
      .slice(0, 8)
    return (
      <div>
        <p className={`${MONO} text-[10.5px] uppercase tracking-[0.14em] text-[var(--net-muted)]`}>Explore</p>
        <p className="mt-2 text-[13.5px] leading-[1.55] text-[var(--net-muted)]">
          Hover a dot to see what it touches; click it to pin. Or start from the busiest crossings:
        </p>
        <div className="mt-3 -mx-2">
          {top.map((n) => (
            <HubButton key={n.id} node={n} note={fmt(n.degree)} onPick={onPick} />
          ))}
        </div>
      </div>
    )
  }

  const ties = [...(g.adj.get(node.id) ?? [])].map((id) => g.byId.get(id)!).filter((n) => !hidden.has(n.kind))
  const header = (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className={`${MONO} flex items-center gap-2 text-[10.5px] uppercase tracking-[0.14em] text-[var(--net-muted)]`}>
          <span aria-hidden className="h-[8px] w-[8px] rounded-full" style={{ background: COLOR[node.kind] }} />
          {KIND_LABEL[node.kind]}
          {!pinned && <span className="normal-case tracking-normal">· click to pin</span>}
        </p>
        <h3 className="mt-2 font-[family-name:var(--font-fraunces)] text-[21px] leading-[1.2] text-[var(--net-ink)]">{node.label}</h3>
      </div>
      {pinned && (
        <button
          type="button"
          onClick={() => onPick(null)}
          aria-label="Clear selection"
          className="-mr-1 shrink-0 rounded-full p-1 text-[var(--net-muted)] hover:bg-white/10 hover:text-[var(--net-ink)]"
        >
          <XIcon size={16} weight="bold" />
        </button>
      )}
    </div>
  )

  if (node.kind === 'story') {
    return (
      <div>
        {header}
        {node.date && <p className={`${MONO} mt-1 text-[11.5px] text-[var(--net-muted)]`}>{node.date}</p>}
        <p className={`${MONO} mt-5 text-[10.5px] uppercase tracking-[0.14em] text-[var(--net-muted)]`}>Tied to</p>
        <div className="mt-2 -mx-2">
          {ties
            .sort((a, b) => b.degree - a.degree)
            .map((n) => (
              <HubButton key={n.id} node={n} note={plural(n.degree, 'story', 'stories')} onPick={onPick} />
            ))}
        </div>
        {node.href && (
          <a
            href={node.href}
            className={`${MONO} mt-5 inline-flex items-center gap-1 text-[11.5px] uppercase tracking-[0.12em] text-[var(--net-ink)] underline underline-offset-4`}
          >
            Read the story <ArrowUpRightIcon size={13} aria-hidden />
          </a>
        )}
      </div>
    )
  }

  const stories = ties.filter((n) => n.kind === 'story').sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))
  const alongside = companions(node.id, g, hidden).slice(0, 6)
  return (
    <div>
      {header}
      <p className={`${MONO} mt-1 text-[11.5px] text-[var(--net-muted)]`}>{plural(node.degree, 'story', 'stories')}</p>
      <ul className="mt-4 max-h-[260px] space-y-[6px] overflow-y-auto pr-1 text-[13.5px] leading-[1.4]">
        {stories.map((s) => (
          <li key={s.id} className="flex gap-2">
            <span aria-hidden className="mt-[7px] h-[5px] w-[5px] shrink-0 rounded-full bg-[var(--net-story)]" />
            <a href={s.href} className="underline decoration-white/25 underline-offset-[3px] hover:decoration-white">
              {s.label}
            </a>
          </li>
        ))}
      </ul>
      {alongside.length > 0 && (
        <>
          <p className={`${MONO} mt-5 text-[10.5px] uppercase tracking-[0.14em] text-[var(--net-muted)]`}>Often alongside</p>
          <div className="mt-2 -mx-2">
            {alongside.map((c) => (
              <HubButton key={c.node.id} node={c.node} note={`${fmt(c.shared)} shared`} onPick={onPick} />
            ))}
          </div>
        </>
      )}
    </div>
  )
}

export function NetworkGraph({
  wide,
  narrow,
  stories,
  counts,
  unshared,
}: {
  wide: NetLayout
  narrow: NetLayout
  stories: number
  counts: { topic: number; country: number; name: number }
  unshared: number
}) {
  const [hover, setHover] = useState<string | null>(null)
  const [pinned, setPinned] = useState<string | null>(null)
  const [hidden, setHidden] = useState<Set<NetKind>>(new Set())
  const active = pinned ?? hover

  const pick = (id: string | null) => {
    setPinned((cur) => (id && cur === id ? null : id))
    setHover(null)
  }
  const toggle = (k: NetKind) => {
    setHidden((cur) => {
      const next = new Set(cur)
      if (next.has(k)) next.delete(k)
      else next.add(k)
      return next
    })
    setPinned((cur) => (cur && cur.startsWith(`${k}:`) ? null : cur))
  }
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') pick(null)
  }

  const alt = `A network of ${stories} stories tied to ${counts.topic} topics, ${counts.country} countries and ${counts.name} names that two or more stories share. Use Tab to move between the larger dots; Enter pins one and lists its stories beside the chart.`

  return (
    <div style={SHEET} onKeyDown={onKey} className="rounded-[4px] bg-[var(--net-paper)] p-3 text-[var(--net-ink)] shadow-[0_18px_40px_-24px_rgba(12,12,16,0.6)] sm:p-6">
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_290px] lg:gap-6">
        <div>
          <Sheet layout={wide} className="hidden sm:block" alt={alt} active={active} hidden={hidden} onHover={setHover} onPick={pick} />
          <Sheet layout={narrow} className="sm:hidden" alt={alt} active={active} hidden={hidden} onHover={setHover} onPick={pick} />
        </div>
        <aside aria-live="polite" className="rounded-[3px] bg-[var(--net-panel)] p-4 text-[13.5px] lg:min-h-[320px]">
          <Panel layout={wide} active={active} pinned={!!pinned} hidden={hidden} onPick={pick} />
        </aside>
      </div>
      <div className={`${MONO} mt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-1 text-[12px] tracking-[0.03em]`}>
        <p>
          {plural(stories, 'story', 'stories')}, tied to what they cover and whom they name
          {unshared > 0 && <span className="text-[var(--net-muted)]"> · {fmt(unshared)} share nothing yet and sit out</span>}
        </p>
        <ul className="flex flex-wrap gap-2" aria-label="Show or hide a kind of dot">
          <li className="flex items-center gap-[6px] px-2 py-1">
            <span aria-hidden className="h-[9px] w-[9px] rounded-full" style={{ background: COLOR.story }} />
            story
          </li>
          {TOGGLES.map((k) => {
            const on = !hidden.has(k)
            return (
              <li key={k}>
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(k)}
                  className={`flex items-center gap-[6px] rounded-full border px-2 py-1 transition-colors ${on ? 'border-white/25 hover:border-white/50' : 'border-white/10 text-[var(--net-muted)] line-through decoration-white/40'}`}
                >
                  <span aria-hidden className="h-[9px] w-[9px] rounded-full" style={{ background: on ? COLOR[k] : 'transparent', boxShadow: on ? undefined : `inset 0 0 0 1.5px ${COLOR[k]}` }} />
                  {KIND_LABEL[k].toLowerCase()} <span className="text-[var(--net-muted)]">{fmt(counts[k as 'topic' | 'country' | 'name'])}</span>
                </button>
              </li>
            )
          })}
        </ul>
      </div>
    </div>
  )
}
