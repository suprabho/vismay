'use client'

import { useMemo, useState } from 'react'
import { MagnifyingGlassIcon } from '@phosphor-icons/react'

export interface StoryRow {
  slug: string
  title: string
  href: string
  date: string
  era: 'Engine' | 'Agent'
  strand: string
  lens: string
  countries: string
  start: string
  words: number
}

const PAGE = 25

/** Every story with what the desk counted for it: the table view of every chart above. */
export default function StoriesTable({ rows }: { rows: StoryRow[] }) {
  const [query, setQuery] = useState('')
  const [all, setAll] = useState(false)
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return rows
    return rows.filter((r) => [r.title, r.strand, r.lens, r.countries, r.start, r.era].some((v) => v.toLowerCase().includes(q)))
  }, [rows, query])
  const shown = all || query ? filtered : filtered.slice(0, PAGE)

  return (
    <div>
      <label className="mb-4 flex max-w-sm items-center gap-2 border-b border-[var(--line-strong)] pb-2">
        <MagnifyingGlassIcon size={16} className="text-[var(--muted)]" aria-hidden />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search titles, strands, countries"
          className="w-full bg-transparent text-[14px] text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
          aria-label="Search the stories"
        />
      </label>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] border-collapse text-left text-[13px]">
          <thead>
            <tr className="border-b border-[var(--axis)] font-[family-name:var(--font-jetbrains-mono)] text-[10.5px] uppercase tracking-[0.12em] text-[var(--muted)]">
              <th className="py-2 pr-3 font-normal">Date</th>
              <th className="py-2 pr-3 font-normal">Story</th>
              <th className="py-2 pr-3 font-normal">Era</th>
              <th className="py-2 pr-3 font-normal">Strand</th>
              <th className="py-2 pr-3 font-normal">Lens</th>
              <th className="py-2 pr-3 font-normal">Countries</th>
              <th className="py-2 pr-3 font-normal">Starts</th>
              <th className="py-2 text-right font-normal">Words</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.slug} className="border-b border-[var(--grid)] align-top">
                <td className="whitespace-nowrap py-2 pr-3 font-[family-name:var(--font-jetbrains-mono)] text-[11.5px] tabular-nums text-[var(--muted)]">
                  {r.date}
                </td>
                <td className="py-2 pr-3">
                  <a href={r.href} className="text-[var(--ink)] underline decoration-[var(--line-strong)] underline-offset-[3px] hover:text-[var(--teal)]">
                    {r.title}
                  </a>
                </td>
                <td className="whitespace-nowrap py-2 pr-3">
                  <span className="inline-flex items-center gap-[6px]">
                    <span
                      aria-hidden
                      className="inline-block h-2 w-2 rounded-full"
                      style={{ background: r.era === 'Engine' ? 'var(--engine)' : 'var(--agents)' }}
                    />
                    {r.era}
                  </span>
                </td>
                <td className="whitespace-nowrap py-2 pr-3">{r.strand}</td>
                <td className="whitespace-nowrap py-2 pr-3">{r.lens}</td>
                <td className="py-2 pr-3 text-[var(--muted)]">{r.countries}</td>
                <td className="whitespace-nowrap py-2 pr-3 font-[family-name:var(--font-jetbrains-mono)] text-[11.5px] tabular-nums">{r.start}</td>
                <td className="py-2 text-right font-[family-name:var(--font-jetbrains-mono)] text-[11.5px] tabular-nums">
                  {r.words.toLocaleString('en-US')}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-4 flex items-center justify-between text-[12px] text-[var(--muted)]">
        <span>
          {shown.length} of {filtered.length} {filtered.length === 1 ? 'story' : 'stories'}
          {query && ` matching "${query}"`}
        </span>
        {!query && filtered.length > PAGE && (
          <button
            type="button"
            onClick={() => setAll((v) => !v)}
            className="font-[family-name:var(--font-jetbrains-mono)] text-[11px] uppercase tracking-[0.12em] text-[var(--ink)] underline underline-offset-4"
          >
            {all ? 'Show fewer' : `Show all ${filtered.length}`}
          </button>
        )}
      </div>
    </div>
  )
}
