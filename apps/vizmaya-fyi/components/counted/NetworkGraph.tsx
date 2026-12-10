import type { CSSProperties } from 'react'
import type { NetLayout, NetKind, PlacedNode } from '@/lib/counted/network'
import ChartFrame from './ChartFrame'

/**
 * The story's opening network, on the same indigo sheet: stories as small
 * pale dots, tied to their topic, countries and shared names. Server markup;
 * ChartFrame gives each dot its tooltip. Two layouts, wide and narrow, so the
 * labels stay legible on phones.
 */

const SHEET = {
  '--net-paper': '#332E6B',
  '--net-thread': 'rgba(236,233,255,0.28)',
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

const KEY: { kind: NetKind; label: string }[] = [
  { kind: 'story', label: 'story' },
  { kind: 'topic', label: 'topic' },
  { kind: 'country', label: 'country' },
  { kind: 'name', label: 'name' },
]

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`

function tip(n: PlacedNode): string {
  if (n.kind === 'story') return `${n.label}\n${n.date ?? ''}`
  return `${n.label}\n${n.kind === 'name' ? 'Name' : n.kind === 'topic' ? 'Topic' : 'Country'} · ${plural(n.degree, 'story', 'stories')}`
}

function Sheet({ layout, alt, className }: { layout: NetLayout; alt: string; className: string }) {
  return (
    <svg viewBox={`0 0 ${layout.width} ${layout.height}`} className={`block h-auto w-full ${className}`} role="img" aria-label={alt}>
      <g aria-hidden>
        {layout.links.map((l, i) => (
          <line key={i} x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} stroke="var(--net-thread)" strokeWidth={0.8} />
        ))}
      </g>
      {layout.nodes.map((n) => {
        const dot = (
          <circle
            cx={n.x}
            cy={n.y}
            r={n.r}
            fill={COLOR[n.kind]}
            fillOpacity={n.kind === 'story' ? 0.85 : 1}
            stroke="var(--net-paper)"
            strokeWidth={n.kind === 'story' ? 0 : 0.8}
          />
        )
        // A story dot is tiny: a transparent ring around it makes it hoverable and clickable.
        const hit = <circle cx={n.x} cy={n.y} r={Math.max(n.r, 5)} fill="transparent" />
        return n.href ? (
          <a key={n.id} href={n.href} data-tip={tip(n)} aria-label={tip(n).replace('\n', ', ')}>
            {hit}
            {dot}
          </a>
        ) : (
          <g key={n.id} data-tip={tip(n)}>
            {hit}
            {dot}
          </g>
        )
      })}
      <g aria-hidden className="pointer-events-none font-[family-name:var(--font-jetbrains-mono)]">
        {layout.labels.map((l) => (
          <text
            key={l.node.id}
            x={l.x}
            y={l.y}
            textAnchor={l.anchor}
            fontSize={l.size}
            fontWeight={700}
            fill={COLOR[l.node.kind]}
            stroke="var(--net-paper)"
            strokeWidth={3}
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

export function NetworkGraph({
  wide,
  narrow,
  stories,
  counts,
}: {
  wide: NetLayout
  narrow: NetLayout
  stories: number
  counts: { topic: number; country: number; name: number }
}) {
  const hubs = [...wide.nodes]
    .filter((n) => n.kind !== 'story')
    .sort((a, b) => b.degree - a.degree)
    .slice(0, 3)
    .map((n) => `${n.label} (${plural(n.degree, 'story', 'stories')})`)
    .join(', ')
  const alt = `A network of ${stories} stories linked to ${counts.topic} topics, ${counts.country} countries and ${counts.name} shared names.${hubs ? ` The largest nodes: ${hubs}.` : ''}`
  return (
    <div style={SHEET} className="rounded-[4px] bg-[var(--net-paper)] p-3 text-[#ECE9FF] shadow-[0_18px_40px_-24px_rgba(12,12,16,0.6)] sm:p-6">
      <ChartFrame>
        <Sheet layout={wide} alt={alt} className="hidden sm:block" />
        <Sheet layout={narrow} alt={alt} className="sm:hidden" />
      </ChartFrame>
      <div className="mt-3 px-1 font-[family-name:var(--font-jetbrains-mono)] text-[12px] tracking-[0.04em] sm:mt-4 sm:text-[13px]">
        <p>
          {plural(stories, 'story', 'stories')}, tied to what they cover and whom they name
        </p>
        <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
          {KEY.map((k) => (
            <li key={k.kind} className="flex items-center gap-[6px]">
              <span aria-hidden className="inline-block h-[10px] w-[10px] rounded-full" style={{ background: COLOR[k.kind] }} />
              {k.label}
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
