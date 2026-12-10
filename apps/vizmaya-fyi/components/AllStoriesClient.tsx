'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { MagnifyingGlass } from '@phosphor-icons/react'
import VizmayaLogo from '@/components/VizmayaLogo'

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
}

/** Lowercase, accents stripped, so "cafe" finds "Café". */
function fold(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
}

/** Every word of the query must appear somewhere in the story's text. */
function matches(haystack: string, terms: string[]): boolean {
  return terms.every((t) => haystack.includes(t))
}

const formatDate = (date: string) =>
  new Date(date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })

export interface ArchiveCategory {
  id: string
  label: string
  count: number
}

const css = `
*,*::before,*::after{margin:0;padding:0;box-sizing:border-box}
.vz{
  --teal:#057A6E;--pink:#E84D7A;--blue:#2B4ACF;
  --ink:#0C0C10;--cream:#F4F1EC;--muted:#4A4742;--line:rgba(12,12,16,.1);
  --ff-d:'Fraunces',Georgia,serif;
  --ff-m:'JetBrains Mono',ui-monospace,monospace;
  background:var(--cream);color:var(--ink);font-family:var(--ff-m);-webkit-font-smoothing:antialiased;font-size:15px;line-height:1.75;min-height:100vh;
}
.vz ::selection{background:var(--teal);color:var(--ink)}
.vz a{text-decoration:none;transition:opacity .3s,color .3s}.vz a:hover{opacity:.7}
.vz button{cursor:pointer;transition:opacity .3s}.vz button:hover{opacity:.85}
.vz em{font-style:italic}

.vz .rv{opacity:0;transform:translateY(16px);transition:opacity .7s cubic-bezier(.22,1,.36,1),transform .7s cubic-bezier(.22,1,.36,1)}
.vz .rv.v{opacity:1;transform:translateY(0)}
.vz .rv[data-d="1"]{transition-delay:.08s}.vz .rv[data-d="2"]{transition-delay:.16s}

.vz .nav{position:fixed;top:0;left:0;right:0;z-index:200;display:flex;justify-content:space-between;align-items:center;padding:18px clamp(24px,5vw,56px);background:transparent;transition:background .4s,border-color .4s,backdrop-filter .4s;border-bottom:1px solid transparent}
.vz .nav.scrolled{background:rgba(244,241,236,.94);backdrop-filter:blur(14px);border-bottom:1px solid var(--line)}
.vz .nav-logo{cursor:pointer;display:flex;align-items:center;background:none;border:none;padding:0}
.vz .nav-r{display:flex;gap:28px;align-items:center}
.vz .nav-link{font-family:var(--ff-m);font-size:11px;letter-spacing:1.8px;text-transform:uppercase;color:var(--ink);opacity:.55}
.vz .nav-cta{font-family:var(--ff-m);font-size:10.5px;letter-spacing:1.8px;text-transform:uppercase;color:var(--cream)!important;background:var(--ink);padding:10px 18px;border-radius:2px;opacity:1!important}

.vz .kicker{font-family:var(--ff-m);font-size:10.5px;letter-spacing:2.4px;text-transform:uppercase;color:var(--teal);display:inline-flex;align-items:center;gap:10px}
.vz .kicker::before{content:'';display:inline-block;width:20px;height:1px;background:var(--teal)}
.vz h1,.vz h2{font-family:var(--ff-d);font-weight:500;font-style:normal;letter-spacing:-.015em;color:var(--ink);line-height:1.1;margin:0}

.vz .head{padding:140px clamp(24px,5vw,56px) 60px;border-bottom:1px solid var(--line)}
.vz .head-inner{max-width:1180px;margin:0 auto}
.vz .head h1{font-size:clamp(40px,6vw,76px);line-height:1.04;letter-spacing:-.025em;margin:24px 0 24px;max-width:18ch}
.vz .head h1 em{font-family:var(--ff-d);font-style:italic;font-weight:400}
.vz .head-deck{font-family:var(--ff-m);font-size:13.5px;line-height:1.85;color:var(--muted);max-width:58ch}
.vz .head-meta{margin-top:36px;font-family:var(--ff-m);font-size:11px;letter-spacing:1.8px;text-transform:uppercase;color:var(--muted);opacity:.7}


.vz .filters{display:flex;flex-wrap:wrap;gap:8px;margin-top:28px}
.vz .filter{font-family:var(--ff-m);font-size:11px;letter-spacing:1.4px;text-transform:uppercase;color:var(--ink);border:1px solid var(--line);border-radius:999px;padding:7px 14px;display:inline-flex;gap:8px;align-items:center}
.vz .filter:hover{opacity:1;border-color:var(--teal)}
.vz .filter .n{color:var(--muted);opacity:.7}
.vz .filter.on{background:var(--ink);color:var(--cream);border-color:var(--ink)}
.vz .filter.on .n{color:var(--cream)}

.vz .search{margin-top:28px;display:flex;align-items:center;gap:12px;max-width:560px;border-bottom:1px solid var(--ink);padding:6px 0}
.vz .search svg{flex:none;opacity:.55}
.vz .search input{flex:1;min-width:0;background:none;border:none;outline:none;font-family:var(--ff-m);font-size:14px;letter-spacing:.2px;color:var(--ink);padding:6px 0}
.vz .search input::placeholder{color:var(--muted);opacity:.6}
.vz .search input::-webkit-search-cancel-button{display:none}
.vz .search .clear{background:none;border:none;font-family:var(--ff-m);font-size:10.5px;letter-spacing:1.8px;text-transform:uppercase;color:var(--muted);padding:4px 0}
.vz .search kbd{font-family:var(--ff-m);font-size:10.5px;color:var(--muted);border:1px solid var(--line);border-radius:3px;padding:1px 6px;opacity:.8}
.vz .empty{padding:64px 0;font-family:var(--ff-m);font-size:13.5px;color:var(--muted)}
.vz .empty button{background:none;border:none;font:inherit;color:var(--teal);text-decoration:underline;text-underline-offset:3px;padding:0}

.vz .list{padding:32px clamp(24px,5vw,56px) 120px}
.vz .list-inner{max-width:1180px;margin:0 auto}
.vz .row{display:grid;grid-template-columns:140px 1fr 120px;gap:clamp(20px,4vw,56px);align-items:baseline;padding:32px 0;border-bottom:1px solid var(--line);color:var(--ink)}
.vz .row:hover{opacity:1}
.vz .row:hover h2{color:var(--teal)}
.vz .row:hover .arrow{opacity:1;transform:translateX(4px)}
.vz .row-num{font-family:var(--ff-m);font-size:10.5px;letter-spacing:2px;color:var(--teal);text-transform:uppercase}
.vz .row-num .date{display:block;color:var(--muted);margin-top:6px;letter-spacing:1.6px}
.vz .row-body h2{font-family:var(--ff-d);font-style:italic;font-weight:400;font-size:clamp(24px,3vw,34px);line-height:1.18;margin:0 0 8px;transition:color .3s}
.vz .row-body p{font-family:var(--ff-m);font-size:13.5px;line-height:1.7;color:var(--muted);max-width:60ch}
.vz .row-body .byline{margin-top:10px;font-family:var(--ff-m);font-size:10.5px;letter-spacing:1.4px;text-transform:uppercase;color:var(--muted);opacity:.7}
.vz .arrow{font-family:var(--ff-m);font-size:11px;letter-spacing:2px;text-transform:uppercase;color:var(--teal);text-align:right;opacity:.55;transition:opacity .3s,transform .3s}

.vz footer{background:var(--ink);padding:32px clamp(24px,5vw,56px);border-top:1px solid rgba(255,255,255,.06);display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:16px}
.vz footer .mark{font-family:var(--ff-d);font-size:14px;font-style:italic;color:rgba(244,241,236,.4)}
.vz footer .links{display:flex;gap:24px}
.vz footer .links a{font-family:var(--ff-m);font-size:10px;letter-spacing:1.8px;text-transform:uppercase;color:rgba(244,241,236,.3)}

@media(max-width:720px){
  .vz .row{grid-template-columns:1fr;gap:14px}
  .vz .arrow{text-align:left;opacity:.7}
  .vz .nav-link{display:none}
}
`

export default function AllStoriesClient({
  stories,
  total = stories.length,
  categories = [],
  category = null,
}: {
  stories: ArchiveStory[]
  /** How many stories the whole archive has (stories may be one category of it). */
  total?: number
  categories?: ArchiveCategory[]
  /** The category shown, or null for all. */
  category?: string | null
}) {
  const shown = categories.find((c) => c.id === category)
  const [query, setQuery] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  // Start from ?q= so a search can be shared or kept across a category switch.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get('q')
    if (q) setQuery(q)
  }, [])

  // Keep ?q= in the address bar without a navigation.
  useEffect(() => {
    const url = new URL(window.location.href)
    const q = query.trim()
    if (q) url.searchParams.set('q', q)
    else url.searchParams.delete('q')
    if (url.href !== window.location.href) window.history.replaceState(window.history.state, '', url)
  }, [query])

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

  const labels = useMemo(() => new Map(categories.map((c) => [c.id, c.label])), [categories])
  // Numbered in the full list so a story keeps its number while searching.
  const indexed = useMemo(
    () =>
      stories.map((s, i) => ({
        story: s,
        n: i + 1,
        text: fold(
          [s.title, s.subtitle, s.byline, s.format, s.category && labels.get(s.category), formatDate(s.date)]
            .filter(Boolean)
            .join(' \n ')
        ),
      })),
    [stories, labels]
  )
  const terms = fold(query).split(/\s+/).filter(Boolean)
  const results = terms.length ? indexed.filter((r) => matches(r.text, terms)) : indexed
  const qs = query.trim() ? `q=${encodeURIComponent(query.trim())}` : ''

  useEffect(() => {
    const nav = document.getElementById('nav')
    const onScroll = () => nav?.classList.toggle('scrolled', window.scrollY > 60)
    window.addEventListener('scroll', onScroll)

    // threshold:0 (any pixel) rather than a ratio — a tall list element can
    // never satisfy a 0.12 ratio once it exceeds ~8× the viewport height,
    // which would leave it stuck at opacity:0 but still clickable.
    const obs = new IntersectionObserver(
      (es) => es.forEach((e) => { if (e.isIntersecting) e.target.classList.add('v') }),
      { threshold: 0, rootMargin: '0px 0px -64px 0px' }
    )
    document.querySelectorAll('.rv').forEach((el) => obs.observe(el))

    return () => {
      window.removeEventListener('scroll', onScroll)
      obs.disconnect()
    }
  }, [])

  return (
    <div className="vz">
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
      <link
        href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,400;0,9..144,500;0,9..144,600;1,9..144,400;1,9..144,500&family=JetBrains+Mono:wght@400;500;600&display=swap"
        rel="stylesheet"
      />
      <style dangerouslySetInnerHTML={{ __html: css }} />

      <nav className="nav" id="nav">
        <Link className="nav-logo" href="/" aria-label="Vizmaya Labs">
          <VizmayaLogo
            className="w-[180px] h-[44px]"
            palette={{
              text: '#111111',
              teal: '#00E6D9',
              accent: '#FC3692',
              accent2: '#004CFF',
              surface: '#FFFFFF',
              muted: '#1D1D1D',
              line: '#111111',
            }}
          />
        </Link>
        <div className="nav-r">
          <Link className="nav-link" href="/">Work</Link>
          <Link className="nav-link" href="/about">About</Link>
          <a className="nav-cta" href="https://theasymmetryletter.substack.com" target="_blank" rel="noreferrer">Subscribe</a>
        </div>
      </nav>

      <section className="head">
        <div className="head-inner">
          <div className="rv kicker">Archive</div>
          <h1 className="rv" data-d="1">
            All stories.<br /><em>Every piece, in one place.</em>
          </h1>
          <p className="rv head-deck" data-d="2">
            The full catalogue of scrollytelling pieces, visual essays, and data reports from Vizmaya Labs — geopolitics, technology, demographics, and the slow variables that explain the fast headlines.
          </p>
          <div className="rv head-meta" data-d="2">
            {terms.length ? `${results.length} of ` : ''}
            {stories.length} {stories.length === 1 ? 'story' : 'stories'}
            {shown ? ` in ${shown.label}` : ''}
            {terms.length ? ` matching \u201c${query.trim()}\u201d` : ''}
          </div>
          {categories.length > 0 && (
            <nav className="rv filters" data-d="2" aria-label="Filter by category">
              <Link className={`filter${shown ? '' : ' on'}`} href={qs ? `/stories?${qs}` : '/stories'} aria-current={shown ? undefined : 'page'}>
                All <span className="n">{total}</span>
              </Link>
              {categories.map((c) => (
                <Link
                  key={c.id}
                  className={`filter${c.id === category ? ' on' : ''}`}
                  href={`/stories?category=${c.id}${qs ? `&${qs}` : ''}`}
                  aria-current={c.id === category ? 'page' : undefined}
                >
                  {c.label} <span className="n">{c.count}</span>
                </Link>
              ))}
            </nav>
          )}
          <form className="rv search" data-d="2" role="search" onSubmit={(e) => e.preventDefault()}>
            <MagnifyingGlass size={16} aria-hidden="true" />
            <input
              ref={inputRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setQuery('')
              }}
              placeholder={shown ? `Search ${shown.label}` : 'Search stories'}
              aria-label="Search stories"
              autoComplete="off"
              spellCheck={false}
            />
            {query ? (
              <button type="button" className="clear" onClick={() => { setQuery(''); inputRef.current?.focus() }}>
                Clear
              </button>
            ) : (
              <kbd aria-hidden="true">/</kbd>
            )}
          </form>
        </div>
      </section>

      <section className="list">
        <div className="list-inner">
          {terms.length > 0 && results.length === 0 && (
            <p className="empty">
              Nothing matches &ldquo;{query.trim()}&rdquo;{shown ? ` in ${shown.label}` : ''}.{' '}
              {shown ? (
                <Link href={`/stories?${qs}`}>Search every story</Link>
              ) : (
                <button type="button" onClick={() => setQuery('')}>Clear the search</button>
              )}
            </p>
          )}
          {results.map(({ story: s, n }) => {
            const Row = s.href ? 'a' : Link
            return (
            <Row key={s.href ?? s.slug} href={s.href ?? `/story/${s.slug}`} className="row">
              <div className="row-num">
                #{String(n).padStart(2, '0')}
                <span className="date">{formatDate(s.date)}</span>
              </div>
              <div className="row-body">
                <h2>{s.title}</h2>
                <p>{s.subtitle}</p>
                {(s.format || s.byline) && <div className="byline">{[s.format, s.byline].filter(Boolean).join(' · ')}</div>}
              </div>
              <div className="arrow">Read →</div>
            </Row>
            )
          })}
        </div>
      </section>

      <footer>
        <div>
          <span className="mark">Vizmaya Labs</span>
        </div>
        <div className="links">
          <a href="https://theasymmetryletter.substack.com" target="_blank" rel="noreferrer">Newsletter</a>
          <a href="https://linkedin.com/company/vizmaya-labs" target="_blank" rel="noreferrer">LinkedIn</a>
          <a href="https://instagram.com/vizzmaya" target="_blank" rel="noreferrer">Instagram</a>
        </div>
      </footer>
    </div>
  )
}
