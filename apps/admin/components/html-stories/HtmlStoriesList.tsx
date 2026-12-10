'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { ArrowSquareOut, MagnifyingGlass, X } from '@phosphor-icons/react'
import { HTML_STORY_FORMAT_META, type HtmlStoryFormat } from '@vismay/html-stories/formats'
import type { HtmlStoryStatus } from '@vismay/html-stories/meta'

/** The fields the list shows and searches; kept small since it crosses to the client. */
export interface HtmlStoryListItem {
  slug: string
  title: string
  description: string | null
  status: HtmlStoryStatus
  source: string | null
  format: HtmlStoryFormat
  category: string | null
  updatedAt: string
}

type StatusFilter = 'all' | HtmlStoryStatus

const STATUS_FILTERS: { id: StatusFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'published', label: 'Published' },
  { id: 'draft', label: 'Draft' },
  { id: 'archived', label: 'Archived' },
]

/** Lowercase, accents stripped, so "cafe" finds "Café". */
function fold(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
}

/**
 * The HTML stories list with a search over title, slug, description, source,
 * status, format and category (every word must match), and a status filter.
 * The query lives in ?q= so a filtered list can be linked.
 */
export function HtmlStoriesList({
  stories,
  basePath,
  siteUrl,
}: {
  stories: HtmlStoryListItem[]
  basePath: string
  siteUrl: string
}) {
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<StatusFilter>('all')
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const q = params.get('q')
    if (q) setQuery(q)
    const st = params.get('status')
    if (st && STATUS_FILTERS.some((f) => f.id === st)) setStatus(st as StatusFilter)
  }, [])

  useEffect(() => {
    const url = new URL(window.location.href)
    const q = query.trim()
    if (q) url.searchParams.set('q', q)
    else url.searchParams.delete('q')
    if (status !== 'all') url.searchParams.set('status', status)
    else url.searchParams.delete('status')
    if (url.href !== window.location.href) window.history.replaceState(window.history.state, '', url)
  }, [query, status])

  // "/" focuses the search unless you're already typing somewhere.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return
      e.preventDefault()
      inputRef.current?.focus()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const indexed = useMemo(
    () =>
      stories.map((s) => ({
        story: s,
        text: fold(
          [s.title, s.slug, s.description, s.source, s.status, HTML_STORY_FORMAT_META[s.format]?.label ?? s.format, s.category]
            .filter(Boolean)
            .join(' \n ')
        ),
      })),
    [stories]
  )

  const counts = useMemo(() => {
    const c: Record<StatusFilter, number> = { all: stories.length, published: 0, draft: 0, archived: 0 }
    for (const s of stories) c[s.status]++
    return c
  }, [stories])

  const terms = fold(query).split(/\s+/).filter(Boolean)
  const results = indexed.filter(
    (r) => (status === 'all' || r.story.status === status) && terms.every((t) => r.text.includes(t))
  )
  const filtering = terms.length > 0 || status !== 'all'

  if (stories.length === 0) return null

  return (
    <>
      <div className="px-4 py-3 border-b border-white/5 flex flex-wrap items-center gap-3">
        <label className="relative flex-1 min-w-[220px] max-w-md">
          <MagnifyingGlass
            size={15}
            className="absolute left-2.5 top-1/2 -translate-y-1/2 text-neutral-500 pointer-events-none"
            aria-hidden
          />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setQuery('')
            }}
            placeholder="Search title, slug, source…"
            aria-label="Search HTML stories"
            autoComplete="off"
            spellCheck={false}
            className="w-full bg-neutral-900 border border-white/10 rounded-lg pl-8 pr-14 py-1.5 text-sm text-neutral-100 placeholder:text-neutral-500 outline-none focus:border-white/25 [&::-webkit-search-cancel-button]:hidden"
          />
          {query ? (
            <button
              type="button"
              onClick={() => {
                setQuery('')
                inputRef.current?.focus()
              }}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-white p-0.5"
              aria-label="Clear search"
            >
              <X size={14} />
            </button>
          ) : (
            <kbd className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-neutral-500 border border-white/10 rounded px-1.5 py-px pointer-events-none">
              /
            </kbd>
          )}
        </label>

        <div className="flex items-center gap-1" role="group" aria-label="Filter by status">
          {STATUS_FILTERS.filter((f) => f.id === 'all' || counts[f.id] > 0).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setStatus(f.id)}
              aria-pressed={status === f.id}
              className={`text-xs px-2.5 py-1 rounded-md border transition-colors ${
                status === f.id
                  ? 'bg-white/10 border-white/15 text-white'
                  : 'border-transparent text-neutral-400 hover:text-neutral-200 hover:bg-white/5'
              }`}
            >
              {f.label} <span className="text-neutral-500 tabular-nums">{counts[f.id]}</span>
            </button>
          ))}
        </div>

        {filtering && (
          <span className="text-xs text-neutral-500 tabular-nums ml-auto">
            {results.length} of {stories.length}
          </span>
        )}
      </div>

      {results.length === 0 && (
        <p className="px-4 py-10 text-sm text-neutral-500">
          No stories match{terms.length ? <> &ldquo;{query.trim()}&rdquo;</> : null}
          {status !== 'all' ? ` among ${status} stories` : ''}.{' '}
          <button
            type="button"
            onClick={() => {
              setQuery('')
              setStatus('all')
            }}
            className="underline text-neutral-300 hover:text-white"
          >
            Clear filters
          </button>
        </p>
      )}

      <ul className="divide-y divide-white/5">
        {results.map(({ story: s }) => (
          <li key={s.slug} className="flex items-center gap-3 px-4 hover:bg-white/[0.025] transition-colors">
            <Link href={`${basePath}/${s.slug}`} className="min-w-0 flex-1 flex flex-col py-4">
              <div className="font-medium truncate">
                {s.title}
                {s.status !== 'published' && (
                  <span className="ml-2 text-[10px] uppercase tracking-wider text-amber-400/80">{s.status}</span>
                )}
                {s.format !== 'scroll' && (
                  <span className="ml-2 text-[10px] uppercase tracking-wider text-sky-300/80">
                    {HTML_STORY_FORMAT_META[s.format].label}
                  </span>
                )}
              </div>
              <div className="text-xs text-neutral-500 truncate mt-0.5">
                {s.slug}
                {s.source ? ` · ${s.source}` : ''} · updated {new Date(s.updatedAt).toLocaleString()}
              </div>
            </Link>
            {s.status === 'published' && (
              <a
                href={`${siteUrl}/s/${s.slug}`}
                target="_blank"
                rel="noreferrer"
                className="shrink-0 text-neutral-400 hover:text-white p-2"
                aria-label="Open live story"
              >
                <ArrowSquareOut size={16} />
              </a>
            )}
          </li>
        ))}
      </ul>
    </>
  )
}
