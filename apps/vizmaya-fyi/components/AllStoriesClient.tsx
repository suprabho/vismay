'use client'

import { useEffect, useMemo, useRef, useState, type ComponentType, type CSSProperties } from 'react'
import Link from 'next/link'
import {
  Article,
  ArrowRight,
  ArrowUpRight,
  Atom,
  Bank,
  BookOpen,
  Cards,
  CastleTurret,
  ClockCounterClockwise,
  Cpu,
  Crown,
  DiceFive,
  Images,
  ListChecks,
  MagnifyingGlass,
  Mountains,
  Presentation,
  Question,
  Rows,
  SealQuestion,
  Shapes,
  SquaresFour,
  Stack,
  Users,
  type IconProps,
} from '@phosphor-icons/react'
import SiteBar, { type SiteBarLink } from '@/components/home/SiteBar'

export interface ArchiveStory {
  slug: string
  title: string
  subtitle: string
  date: string
  byline: string
  /** Set for HTML stories (/s/<slug>), which aren't a Next route: plain <a>. */
  href?: string
  /** An HTML story's format when it isn't a scrolling page ("Book", "Board", "Deck"). */
  format?: string
  /** The story's category id (@vismay/html-stories/categories), for the filter. */
  category?: string
  /** A cover image; viz-engine stories without one fall back to their OG card. */
  thumbnail?: string
}

export interface ArchiveCategory {
  id: string
  label: string
  count: number
}

export type ArchiveView = 'list' | 'grid'

type Icon = ComponentType<IconProps>

/** A scrolling page is listed as a "Read". */
const READ = 'Read'

/** Each desk's colour on the dark ground, and its icon. */
const DESKS: Record<string, { color: string; tint: string; Icon: Icon }> = {
  economy: { color: '#2DD4BF', tint: '#10302E', Icon: Bank },
  'ai-tech': { color: '#9AA8FF', tint: '#1C2240', Icon: Cpu },
  history: { color: '#E8BC45', tint: '#2E2510', Icon: CastleTurret },
  society: { color: '#E08FD0', tint: '#2E1A2B', Icon: Users },
  politics: { color: '#F07A52', tint: '#33190F', Icon: Crown },
  science: { color: '#B5D16A', tint: '#232A12', Icon: Atom },
}
const UNFILED = { color: '#5A6A70', tint: '#1A202B', Icon: Question }
const desk = (id?: string) => (id && DESKS[id]) || UNFILED

const FORMAT_ICONS: Record<string, Icon> = {
  [READ]: Article,
  Deck: Presentation,
  Board: Cards,
  Book: BookOpen,
  Collage: Images,
  Quiz: ListChecks,
  'Trail game': DiceFive,
  'Card duel': Cards,
  'Mystery card': SealQuestion,
  Recap: ClockCounterClockwise,
  Diorama: Mountains,
}
const FORMAT_ORDER = [READ, 'Deck', 'Board', 'Book', 'Collage', 'Quiz', 'Trail game', 'Card duel', 'Mystery card', 'Recap', 'Diorama']
function FormatIcon({ of, ...props }: Omit<IconProps, 'format'> & { of: string | null }) {
  const I = of ? (FORMAT_ICONS[of] ?? Article) : Shapes
  return <I weight="duotone" aria-hidden="true" {...props} />
}

/** Archive pages show this many stories, then "Load older stories" adds as many again. */
const PAGE = 48
/** The latest edition: the newest story and the three after it. */
const LEAD = 4

/** Lowercase, accents stripped, so "cafe" finds "Café". */
function fold(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
}

/** Every word of the query must appear somewhere in the story's text. */
function matches(haystack: string, terms: string[]): boolean {
  return terms.every((t) => haystack.includes(t))
}

// UTC throughout, so the server's render and the browser's agree on the day.
const dayKey = (date: string) => new Date(date).toISOString().slice(0, 10)
const formatDate = (date: string) =>
  new Date(date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
const formatShort = (date: string) =>
  new Date(date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
/** "Dec 8" this year, "Dec 8, 2025" before it. */
const formatGroup = (date: string) =>
  new Date(date).getUTCFullYear() === new Date().getUTCFullYear() ? formatShort(date) : formatDate(date)

const mono = 'font-[family-name:var(--font-jetbrains-mono)]'
const serif = 'font-[family-name:var(--font-fraunces)]'
const sans = 'font-[family-name:var(--font-inter)]'

interface Entry {
  story: ArchiveStory
  /** Its number in the whole archive, kept while filtering. */
  n: string
  format: string
  text: string
}

/** A story's link: HTML stories are plain pages, viz-engine ones Next routes. */
function StoryLink({ story, className, children }: { story: ArchiveStory; className?: string; children: React.ReactNode }) {
  if (story.href)
    return (
      <a href={story.href} className={className}>
        {children}
      </a>
    )
  return (
    <Link href={`/story/${story.slug}`} className={className}>
      {children}
    </Link>
  )
}

function thumbFor(s: ArchiveStory): string | undefined {
  return s.thumbnail ?? (s.href ? undefined : `/story/${s.slug}/opengraph-image`)
}

/** The cover, or a tile in the desk's colours when there is none. */
function Thumb({ story, className = '' }: { story: ArchiveStory; className?: string }) {
  const src = thumbFor(story)
  const d = desk(story.category)
  if (src)
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt=""
        loading="lazy"
        decoding="async"
        className={`block aspect-[40/21] object-cover bg-[#1A202B] border border-[#1A202B] ${className}`}
      />
    )
  return (
    <div
      aria-hidden="true"
      className={`grid aspect-[40/21] place-items-center border border-[#1A202B] ${className}`}
      style={{ background: d.tint, color: d.color }}
    >
      <d.Icon size={32} weight="duotone" />
    </div>
  )
}

function DeskLabel({ story, labels, size = 14 }: { story: ArchiveStory; labels: Map<string, string>; size?: number }) {
  const d = desk(story.category)
  return (
    <span className="inline-flex items-center gap-1.5" style={{ color: d.color }}>
      <d.Icon size={size} weight="duotone" aria-hidden="true" />
      {(story.category && labels.get(story.category)) || 'Unfiled'}
    </span>
  )
}

/** The home page's bar, on this page's ground. */
const BAR_LINKS: SiteBarLink[] = [
  { href: '/stories', label: 'Stories', current: true },
  { href: '/games', label: 'Games' },
  { href: '/ai-daily/doom-v-boom', label: 'Doom v Boom' },
  { href: '/#sections', label: 'Subjects' },
  { href: '/#epics', label: 'Epics' },
  { href: '/about', label: 'About' },
]
const BAR_STYLE = { '--bg': '#0A0E14' } as CSSProperties

export default function AllStoriesClient({
  stories,
  categories = [],
  initialCategory = null,
  initialFormat = null,
  initialQuery = '',
  initialView = 'list',
  fontVars = '',
}: {
  /** The whole archive, newest first. */
  stories: ArchiveStory[]
  categories?: ArchiveCategory[]
  initialCategory?: string | null
  initialFormat?: string | null
  initialQuery?: string
  initialView?: ArchiveView
  /** The home page's type variables, which the shared bar reads. */
  fontVars?: string
}) {
  const [query, setQueryState] = useState(initialQuery)
  const [category, setCategoryState] = useState<string | null>(initialCategory)
  const [format, setFormatState] = useState<string | null>(initialFormat)
  const [view, setViewState] = useState<ArchiveView>(initialView)
  const [limit, setLimit] = useState(PAGE)
  // A new filter starts from the first page again.
  const fresh =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v)
      setLimit(PAGE)
    }
  const setQuery = fresh(setQueryState)
  const setCategory = fresh(setCategoryState)
  const setFormat = fresh(setFormatState)
  const setView = fresh(setViewState)
  const inputRef = useRef<HTMLInputElement>(null)

  const labels = useMemo(() => new Map(categories.map((c) => [c.id, c.label])), [categories])
  const shownCategory = categories.find((c) => c.id === category)

  const entries: Entry[] = useMemo(
    () =>
      stories.map((s, i) => {
        const f = s.format ?? READ
        return {
          story: s,
          n: String(i + 1).padStart(2, '0'),
          format: f,
          text: fold(
            [s.title, s.subtitle, s.byline, f, s.category && labels.get(s.category), formatDate(s.date)]
              .filter(Boolean)
              .join(' \n ')
          ),
        }
      }),
    [stories, labels]
  )

  const formats = useMemo(() => {
    const present = new Set(entries.map((e) => e.format))
    return [...FORMAT_ORDER.filter((f) => present.has(f)), ...[...present].filter((f) => !FORMAT_ORDER.includes(f))]
  }, [entries])

  // Keep the filters in the address bar without a navigation, so a view can be shared.
  useEffect(() => {
    const url = new URL(window.location.href)
    const set = (k: string, v: string | null | undefined) => (v ? url.searchParams.set(k, v) : url.searchParams.delete(k))
    set('q', query.trim())
    set('category', category)
    set('format', format)
    set('view', view === 'grid' ? 'grid' : null)
    if (url.href !== window.location.href) window.history.replaceState(window.history.state, '', url)
  }, [query, category, format, view])

  // "/" focuses the search, Escape clears it.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return
      e.preventDefault()
      inputRef.current?.focus()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const terms = fold(query).split(/\s+/).filter(Boolean)
  const filtering = terms.length > 0 || category !== null || format !== null
  const results = entries.filter(
    (e) =>
      (!category || e.story.category === category) &&
      (!format || e.format === format) &&
      (!terms.length || matches(e.text, terms))
  )

  const showLead = !filtering && view === 'list' && entries.length > LEAD
  const lead = showLead ? entries.slice(0, LEAD) : []
  const rest = showLead ? results.slice(LEAD) : results
  const page = rest.slice(0, limit)
  const shown = page.length + lead.length

  const groups: { key: string; label: string; items: Entry[] }[] = []
  for (const e of page) {
    const key = dayKey(e.story.date)
    let g = groups[groups.length - 1]
    if (!g || g.key !== key) {
      g = { key, label: formatGroup(e.story.date), items: [] }
      groups.push(g)
    }
    g.items.push(e)
  }

  const total = shownCategory ? shownCategory.count : stories.length
  const unfiled = stories.length - categories.reduce((n, c) => n + c.count, 0)
  const deskBar = [
    ...categories.map((c) => ({ id: c.id, label: c.label, count: c.count, ...desk(c.id) })),
    ...(unfiled > 0 ? [{ id: 'unfiled', label: 'Unfiled', count: unfiled, ...UNFILED }] : []),
  ]
  const newest = stories[0]
  const leadDay = lead[0] && dayKey(lead[0].story.date)
  const filedOnLeadDay = leadDay ? entries.filter((e) => dayKey(e.story.date) === leadDay).length : 0
  const isToday = leadDay === new Date().toISOString().slice(0, 10)

  const reset = () => {
    setQuery('')
    setCategory(null)
    setFormat(null)
  }

  const pill = (on: boolean) =>
    on ? 'bg-[#EBEEF7] text-[#0A0E14] border-[#EBEEF7]' : 'bg-transparent text-[#EBEEF7] border-[#3A4250] hover:border-[#EBEEF7]'

  return (
    <div className={`${fontVars} ${sans} min-h-screen bg-[#0A0E14] pt-14 text-[#EBEEF7] antialiased selection:bg-[#22D3EE] selection:text-[#0A0E14]`}>
      <SiteBar logoHref="/" links={BAR_LINKS} style={BAR_STYLE} />

      <section className="mx-auto flex max-w-[1200px] flex-wrap items-end gap-12 px-6 pb-10 pt-14">
        <div className="min-w-0 flex-[999_1_520px]">
          <p className={`${mono} mb-4 text-xs uppercase tracking-[0.12em] text-[#22D3EE]`}>The archive</p>
          <h1
            className={`${serif} m-0 text-[44px] font-normal leading-[1.02] tracking-[-0.02em] text-[#F6EEDB] sm:text-[64px]`}
          >
            Every piece, <em>in one place.</em>
          </h1>
          <p className="mt-5 max-w-[560px] text-[17px] leading-[1.55] text-[#ABB1BE]">
            Scrollytelling pieces, visual essays and data reports on geopolitics, technology, demographics and the slow
            variables underneath the news.
          </p>
        </div>
        <dl className="m-0 grid flex-[1_1_340px] grid-cols-2 border-t border-[#3A4250]">
          {[
            ['Stories', String(stories.length)],
            ['Desks', String(categories.length)],
            ['Formats', String(formats.length)],
            ['Last filed', newest ? formatShort(newest.date) : '—'],
          ].map(([k, v], i) => (
            <div
              key={k}
              className={`py-4 ${i % 2 ? 'border-l border-[#232A36] pl-4' : 'pr-4'} ${i < 2 ? 'border-b border-[#232A36]' : ''}`}
            >
              <dt className={`${mono} text-[11px] uppercase tracking-[0.1em] text-[#ABB1BE]`}>{k}</dt>
              <dd className={`${serif} mt-1.5 text-[40px] leading-none`}>{v}</dd>
            </div>
          ))}
        </dl>
      </section>

      {deskBar.length > 0 && (
        <section aria-label="Stories by desk" className="mx-auto max-w-[1200px] px-6 pb-10">
          <div className="flex h-3.5 gap-0.5" aria-hidden="true">
            {deskBar.map((d) => (
              <div key={d.id} style={{ flex: `${d.count} 1 0`, background: d.color }} />
            ))}
          </div>
          <div className={`${mono} mt-3 flex flex-wrap gap-x-6 gap-y-2 text-xs text-[#ABB1BE]`}>
            {deskBar.map((d) => (
              <span key={d.id} className="inline-flex items-center gap-2">
                <d.Icon size={16} weight="duotone" style={{ color: d.color }} aria-hidden="true" />
                {d.label} · {d.count}
              </span>
            ))}
          </div>
        </section>
      )}

      {/* Search and view stay under the site bar at every size; formats and
          desks join them on wider screens. Siblings, not one box, so each row
          sticks against the page: the 3.5rem bar plus the search row
          (py-3 + h-11 + two 1px borders). */}
      <div className="sticky top-14 z-20 border-y border-b-[#232A36] border-t-[#3A4250] bg-[#0A0E14]">
        <div className="mx-auto flex max-w-[1200px] items-center gap-3 px-6 py-3">
          <form
            role="search"
            onSubmit={(e) => e.preventDefault()}
            className="flex h-11 min-w-0 flex-1 items-center gap-2.5 border border-[#232A36] bg-[#111826] px-3.5 focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[#22D3EE]"
          >
            <MagnifyingGlass size={18} weight="bold" className="flex-none text-[#ABB1BE]" aria-hidden="true" />
            <input
              ref={inputRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setQuery('')
              }}
              placeholder={shownCategory ? `Search ${shownCategory.label}` : `Search ${stories.length} stories`}
              aria-label="Search stories"
              autoComplete="off"
              spellCheck={false}
              className="h-10 min-w-0 flex-1 border-0 bg-transparent text-sm text-[#EBEEF7] outline-none placeholder:text-[#8B98A5] [&::-webkit-search-cancel-button]:hidden"
            />
            {query ? (
              <button
                type="button"
                onClick={() => {
                  setQuery('')
                  inputRef.current?.focus()
                }}
                className={`${mono} cursor-pointer text-[11px] uppercase tracking-[0.1em] text-[#ABB1BE] hover:text-[#22D3EE]`}
              >
                Clear
              </button>
            ) : (
              <kbd aria-hidden="true" className={`${mono} border border-[#3A4250] px-1.5 text-[11px] text-[#8B98A5]`}>
                /
              </kbd>
            )}
          </form>
          <div role="group" aria-label="View" className="flex flex-none border border-[#232A36]">
            {(
              [
                ['list', 'List view', Rows],
                ['grid', 'Grid view', SquaresFour],
              ] as const
            ).map(([v, label, VIcon]) => (
              <button
                key={v}
                type="button"
                aria-label={label}
                aria-pressed={view === v}
                onClick={() => setView(v)}
                className={`grid h-[42px] w-11 cursor-pointer place-items-center ${
                  view === v ? 'bg-[#EBEEF7] text-[#0A0E14]' : 'bg-[#111826] text-[#EBEEF7] hover:text-[#22D3EE]'
                }`}
              >
                <VIcon size={18} weight="bold" aria-hidden="true" />
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="z-10 border-b border-[#232A36] bg-[#0A0E14] md:sticky md:top-[calc(7.75rem+2px)]">
        <div className="mx-auto flex max-w-[1200px] flex-col gap-3 px-6 py-3 md:flex-row md:items-center md:gap-5">
          {formats.length > 1 && (
            <div role="group" aria-label="Format" className="hide-scrollbar -mx-6 flex flex-none gap-1 overflow-x-auto px-6 md:mx-0 md:px-0">
              {[null, ...formats].map((f) => {
                return (
                  <button
                    key={f ?? 'all'}
                    type="button"
                    aria-pressed={format === f}
                    onClick={() => setFormat(f)}
                    className={`${mono} inline-flex h-9 flex-none cursor-pointer items-center gap-1.5 whitespace-nowrap border px-3 md:h-10 text-xs tracking-[0.04em] ${pill(format === f)}`}
                  >
                    <FormatIcon of={f} size={16} />
                    {f ?? 'All'}
                  </button>
                )
              })}
            </div>
          )}

          {categories.length > 0 && (
            <div
              role="group"
              aria-label="Desk"
              className="hide-scrollbar -mx-6 flex min-w-0 flex-1 gap-2 overflow-x-auto px-6 md:mx-0 md:px-0"
            >
              {[{ id: null, label: 'All desks', count: stories.length }, ...categories].map((c) => {
                const DIcon = c.id ? desk(c.id).Icon : Stack
                const on = category === c.id
                return (
                  <button
                    key={c.id ?? 'all'}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setCategory(c.id)}
                    className={`inline-flex h-9 flex-none cursor-pointer items-center gap-2 whitespace-nowrap rounded-full border px-3.5 text-[13px] font-medium ${pill(on)}`}
                  >
                    <DIcon size={16} weight="duotone" aria-hidden="true" style={on || !c.id ? undefined : { color: desk(c.id).color }} />
                    {c.label} <span className={`${mono} text-[11px] opacity-70`}>{c.count}</span>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      </div>

      <main className="mx-auto max-w-[1200px] px-6 pb-16 pt-10">
        {showLead && (
          <section aria-labelledby="latest" className="mb-14">
            <div className="mb-6 flex items-baseline justify-between gap-4 border-b border-[#3A4250] pb-2.5">
              <h2 id="latest" className={`${mono} m-0 text-xs font-medium uppercase tracking-[0.12em]`}>
                Latest edition · {formatDate(lead[0].story.date)}
              </h2>
              <span className={`${mono} text-xs text-[#ABB1BE]`}>
                {filedOnLeadDay} {filedOnLeadDay === 1 ? 'story' : 'stories'} filed {isToday ? 'today' : 'that day'}
              </span>
            </div>
            <div className="flex flex-wrap gap-8">
              <StoryLink story={lead[0].story} className="group flex min-w-0 flex-[999_1_520px] flex-col gap-[18px] text-[#EBEEF7]">
                <LeadCover entry={lead[0]} labels={labels} />
                <div>
                  <h3
                    className={`${serif} m-0 text-[28px] font-normal italic leading-[1.12] tracking-[-0.01em] decoration-1 underline-offset-4 group-hover:underline sm:text-[34px]`}
                  >
                    {lead[0].story.title}
                  </h3>
                  {lead[0].story.subtitle && (
                    <p className="mt-3 max-w-[620px] text-base leading-[1.55] text-[#ABB1BE]">{lead[0].story.subtitle}</p>
                  )}
                </div>
              </StoryLink>
              <div className="flex flex-[1_1_320px] flex-col">
                {lead.slice(1).map((e) => {
                  return (
                    <StoryLink
                      key={e.story.href ?? e.story.slug}
                      story={e.story}
                      className="group flex gap-4 border-b border-[#232A36] py-[18px] text-[#EBEEF7]"
                    >
                      <Thumb story={e.story} className="w-[152px] flex-none" />
                      <div className="min-w-0">
                        <div
                          className={`${mono} flex items-center gap-1.5 text-[11px] uppercase tracking-[0.08em]`}
                          style={{ color: desk(e.story.category).color }}
                        >
                          <FormatIcon of={e.format} size={14} />#{e.n} · {e.format}
                        </div>
                        <h3
                          className={`${serif} mt-1.5 text-xl font-normal leading-[1.2] decoration-1 underline-offset-4 group-hover:underline`}
                        >
                          {e.story.title}
                        </h3>
                      </div>
                    </StoryLink>
                  )
                })}
              </div>
            </div>
          </section>
        )}

        <div className="flex items-baseline justify-between gap-4 border-b border-[#3A4250] pb-2.5">
          <h2 className={`${mono} m-0 text-xs font-medium uppercase tracking-[0.12em]`}>
            {filtering ? 'Results' : showLead ? 'Earlier' : 'All stories'}
            {shownCategory ? ` · ${shownCategory.label}` : ''}
            {terms.length ? ` · “${query.trim()}”` : ''}
          </h2>
          <span className={`${mono} text-xs text-[#ABB1BE]`}>
            Showing {shown} of {filtering ? results.length : total}
          </span>
        </div>

        {results.length === 0 && (
          <div className="py-[72px] text-center">
            <p className={`${serif} m-0 text-[28px] italic`}>Nothing filed under that yet.</p>
            <button
              type="button"
              onClick={reset}
              className={`${mono} mt-4 h-11 cursor-pointer border border-[#3A4250] bg-transparent px-[18px] text-xs uppercase tracking-[0.08em] text-[#EBEEF7] hover:border-[#22D3EE] hover:text-[#22D3EE]`}
            >
              Clear filters
            </button>
          </div>
        )}

        {view === 'list' &&
          groups.map((g) => (
            <section key={g.key} className="flex flex-wrap gap-x-8 border-b border-[#232A36]">
              <h3
                className={`${mono} m-0 flex-[0_0_140px] pt-6 text-xs font-medium uppercase tracking-[0.08em] text-[#ABB1BE]`}
              >
                {g.label}
              </h3>
              <div className="min-w-0 flex-[999_1_560px]">
                {g.items.map((e, i) => {
                  return (
                    <StoryLink
                      key={e.story.href ?? e.story.slug}
                      story={e.story}
                      className={`group flex items-start gap-5 py-[22px] text-[#EBEEF7] ${i ? 'border-t border-[#1A202B]' : ''}`}
                    >
                      <Thumb story={e.story} className="hidden w-[200px] flex-none sm:block" />
                      <div className="min-w-0 flex-1">
                        <div className={`${mono} flex flex-wrap gap-x-3.5 gap-y-1.5 text-[11px] uppercase tracking-[0.08em]`}>
                          <DeskLabel story={e.story} labels={labels} />
                          <span className="inline-flex items-center gap-1.5 text-[#ABB1BE]">
                            #{e.n} · <FormatIcon of={e.format} size={13} />
                            {e.format}
                          </span>
                        </div>
                        <h4
                          className={`${serif} mt-1.5 text-2xl font-normal leading-[1.2] tracking-[-0.005em] decoration-1 underline-offset-4 group-hover:underline`}
                        >
                          {e.story.title}
                        </h4>
                        {e.story.subtitle && (
                          <p className="mt-1.5 max-w-[640px] text-[15px] leading-normal text-[#ABB1BE]">{e.story.subtitle}</p>
                        )}
                        {e.story.byline && (
                          <p className={`${mono} mt-2 text-[11px] uppercase tracking-[0.08em] text-[#8B98A5]`}>
                            {e.story.byline}
                          </p>
                        )}
                      </div>
                      <span
                        className={`${mono} hidden flex-none items-center gap-1.5 pt-1 text-xs text-[#22D3EE] transition-transform group-hover:translate-x-1 md:inline-flex`}
                      >
                        Open <ArrowUpRight size={14} weight="bold" aria-hidden="true" />
                      </span>
                    </StoryLink>
                  )
                })}
              </div>
            </section>
          ))}

        {view === 'grid' && page.length > 0 && (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-x-6 gap-y-8 pt-7">
            {page.map((e) => {
              return (
                <StoryLink key={e.story.href ?? e.story.slug} story={e.story} className="group flex flex-col gap-3 text-[#EBEEF7]">
                  <div className="relative">
                    <Thumb story={e.story} className="w-full" />
                    <span
                      className={`${mono} absolute left-2.5 top-2.5 inline-flex items-center gap-1.5 bg-[#0A0E14] px-2 py-[5px] text-[11px] uppercase tracking-[0.06em] text-[#EBEEF7]`}
                    >
                      <FormatIcon of={e.format} size={13} />#{e.n} · {e.format}
                    </span>
                  </div>
                  <div className={`${mono} text-[11px] uppercase tracking-[0.08em]`}>
                    <DeskLabel story={e.story} labels={labels} />
                    <span style={{ color: desk(e.story.category).color }}> · {formatShort(e.story.date)}</span>
                  </div>
                  <h4
                    className={`${serif} m-0 text-[21px] font-normal leading-[1.2] decoration-1 underline-offset-4 group-hover:underline`}
                  >
                    {e.story.title}
                  </h4>
                </StoryLink>
              )
            })}
          </div>
        )}

        {rest.length > limit && (
          <div className="flex justify-center pt-12">
            <button
              type="button"
              onClick={() => setLimit((l) => l + PAGE)}
              className={`${mono} inline-flex h-12 cursor-pointer items-center gap-2.5 border border-[#3A4250] bg-transparent px-7 text-xs uppercase tracking-[0.1em] text-[#EBEEF7] hover:border-[#22D3EE] hover:text-[#22D3EE]`}
            >
              Load older stories <ArrowRight size={14} weight="bold" aria-hidden="true" />
            </button>
          </div>
        )}
      </main>

      <footer className="border-t border-[#232A36] bg-[#0A0E14]">
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-end justify-between gap-8 px-6 py-14">
          <div className="flex-[1_1_360px]">
            <p className={`${serif} m-0 text-4xl italic leading-[1.1]`}>One story a day, in your inbox.</p>
            <a
              href="https://theasymmetryletter.substack.com"
              target="_blank"
              rel="noreferrer"
              className={`${mono} mt-5 inline-flex items-center gap-2.5 bg-[#22D3EE] px-5 py-3.5 text-xs uppercase tracking-[0.1em] text-[#0A0E14] hover:bg-[#EBEEF7]`}
            >
              Subscribe on Substack <ArrowRight size={14} weight="bold" aria-hidden="true" />
            </a>
          </div>
          <div className={`${mono} flex flex-wrap gap-6 text-xs uppercase tracking-[0.08em]`}>
            <span className="text-[#EBEEF7]/70">Vizmaya Labs</span>
            <a href="https://theasymmetryletter.substack.com" target="_blank" rel="noreferrer" className="hover:text-[#22D3EE]">
              Newsletter
            </a>
            <a href="https://linkedin.com/company/vizmaya-labs" target="_blank" rel="noreferrer" className="hover:text-[#22D3EE]">
              LinkedIn
            </a>
            <a href="https://instagram.com/vizzmaya" target="_blank" rel="noreferrer" className="hover:text-[#22D3EE]">
              Instagram
            </a>
          </div>
        </div>
      </footer>
    </div>
  )
}

/** The latest story's cover, large, with its number, desk and format over it. */
function LeadCover({ entry, labels }: { entry: Entry; labels: Map<string, string> }) {
  const s = entry.story
  const d = desk(s.category)
  const src = thumbFor(s)
  return (
    <div className="flex flex-col gap-3">
      <div
        className={`${mono} flex justify-between text-xs uppercase tracking-[0.08em]`}
        style={{ color: d.color }}
      >
        <span className="inline-flex items-center gap-1.5">
          <d.Icon size={14} weight="duotone" aria-hidden="true" />#{entry.n} ·{' '}
          {(s.category && labels.get(s.category)) || 'Unfiled'}
        </span>
        <span className="inline-flex items-center gap-1.5 text-[#ABB1BE]">
          <FormatIcon of={entry.format} size={14} />
          {entry.format}
        </span>
      </div>
      <div
        className="relative aspect-video overflow-hidden rounded-lg border border-[#232A36]"
        style={{ background: src ? '#111826' : d.tint }}
      >
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt="" className="absolute inset-0 h-full w-full object-cover" />
        ) : (
          <d.Icon
            size={160}
            weight="duotone"
            aria-hidden="true"
            className="absolute bottom-8 right-8"
            style={{ color: d.color }}
          />
        )}
      </div>
    </div>
  )
}
