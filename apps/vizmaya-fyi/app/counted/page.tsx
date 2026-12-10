import type { CSSProperties, ReactNode } from 'react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowUpRightIcon, ArrowDownIcon, ArrowUpIcon, MinusIcon } from '@phosphor-icons/react/dist/ssr'
import VizmayaLogo from '@/components/VizmayaLogo'
import { ERA_SERIES, HBars, PaceColumns, RegionMeters, Ruler, TitleDots, WorldMap } from '@/components/counted/charts'
import { NetworkGraph } from '@/components/counted/NetworkGraph'
import StoriesTable, { type StoryRow } from '@/components/counted/StoriesTable'
import { computeDeskStats, formatYear, type DeskStats, type StoryRef } from '@/lib/counted/compute'
import { COUNTRY_BY_ISO2 } from '@/lib/counted/countries'
import { worldGeometry } from '@/lib/counted/geo'
import { loadCountedStories } from '@/lib/counted/load'
import { buildNetwork, layoutNetwork } from '@/lib/counted/network'
import { BASELINE, INDUSTRIES, LENSES, STORY_SLUG, STRANDS } from '@/lib/counted/taxonomy'
import type { CountedStory } from '@/lib/counted/types'

/**
 * /counted: the desk's own accounting, redone every day. The figures of
 * vizmaya.fyi/s/<STORY_SLUG> recomputed from counted_stories, which the
 * 04:40 UTC cron (app/api/counted/cron) keeps in step with what is published.
 */

export const revalidate = 86400

export const metadata: Metadata = {
  title: 'The desk, counted — vizmaya',
  description:
    'Every vizmaya story, counted daily: how fast the desk publishes, which countries it covers, the lenses it reaches for, how far back each argument starts.',
  alternates: { canonical: '/counted' },
}

const TOKENS = {
  '--cream': '#F4F1EC',
  '--ink': '#0C0C10',
  '--muted': '#4A4742',
  '--teal': '#057A6E',
  '--engine': '#2B4ACF',
  '--agents': '#E84D7A',
  '--grid': 'rgba(12,12,16,0.08)',
  '--axis': 'rgba(12,12,16,0.35)',
  '--line-strong': 'rgba(12,12,16,0.25)',
  '--map-zero': '#E4DED3',
} as CSSProperties

const SERIF = 'font-[family-name:var(--font-fraunces)]'
const MONO = 'font-[family-name:var(--font-jetbrains-mono)]'

const fmt = (n: number) => n.toLocaleString('en-US')
const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : 0)
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
function longDate(iso: string): string {
  const d = new Date(iso)
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`
}
function plural(n: number, one: string, many = `${one}s`): string {
  return `${fmt(n)} ${n === 1 ? one : many}`
}

const SHAPE_PHRASE: Record<string, string> = {
  'who-decides': 'who pays, decides, owns or controls',
  'sources-disagree': 'two official sources that disagree',
  'record-omits': 'what the record leaves out',
}

const STRAND_LABEL =new Map(STRANDS.map((s) => [s.id, s.label]))
const LENS_LABEL = new Map(LENSES.map((l) => [l.id, l.label]))
const INDUSTRY_LABEL = new Map(INDUSTRIES.map((i) => [i.id, i.label]))

function Scene({ id, kicker, title, children, dek }: { id: string; kicker: string; title: string; dek?: ReactNode; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-6 border-t border-[var(--line-strong)] py-14 sm:py-20">
      <p className={`${MONO} mb-3 text-[11px] uppercase tracking-[0.16em] text-[var(--muted)]`}>{kicker}</p>
      <h2 className={`${SERIF} max-w-3xl text-[28px] leading-[1.15] tracking-[-0.01em] sm:text-[38px]`}>{title}</h2>
      {dek && <div className="mt-4 max-w-2xl text-[15.5px] leading-[1.6] text-[var(--muted)]">{dek}</div>}
      <div className="mt-8">{children}</div>
    </section>
  )
}

function Tile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="border-t-2 border-[var(--ink)] pt-3">
      <div className={`${MONO} text-[10.5px] uppercase tracking-[0.14em] text-[var(--muted)]`}>{label}</div>
      <div className={`${SERIF} mt-1 text-[40px] leading-none tabular-nums`}>{value}</div>
      {note && <div className="mt-2 text-[12.5px] leading-[1.4] text-[var(--muted)]">{note}</div>}
    </div>
  )
}

function Change({ label, then, now, unit = '' }: { label: string; then: number; now: number; unit?: string }) {
  const diff = now - then
  const Icon = diff > 0 ? ArrowUpIcon : diff < 0 ? ArrowDownIcon : MinusIcon
  return (
    <li className="flex items-baseline justify-between gap-3 border-b border-[var(--grid)] py-2 text-[13.5px]">
      <span>{label}</span>
      <span className={`${MONO} flex shrink-0 items-center gap-2 text-[12.5px] tabular-nums`}>
        <span className="text-[var(--muted)]">
          {fmt(then)}
          {unit}
        </span>
        <span aria-hidden className="text-[var(--muted)]">
          →
        </span>
        <strong className="font-semibold">
          {fmt(now)}
          {unit}
        </strong>
        <span className="inline-flex w-14 items-center justify-end gap-[2px] text-[var(--muted)]">
          <Icon size={11} weight="bold" aria-hidden />
          {diff ? fmt(Math.abs(diff)) : 'same'}
          <span className="sr-only">{diff > 0 ? 'up' : diff < 0 ? 'down' : ''}</span>
        </span>
      </span>
    </li>
  )
}

function StoryLinks({ stories, max = 6 }: { stories: StoryRef[]; max?: number }) {
  return (
    <ul className="space-y-1 text-[13.5px]">
      {stories.slice(0, max).map((s) => (
        <li key={s.slug} className="flex gap-2">
          <span aria-hidden className="mt-[7px] inline-block h-[6px] w-[6px] shrink-0 rounded-full" style={{ background: s.kind === 'engine' ? 'var(--engine)' : 'var(--agents)' }} />
          <a href={s.href} className="underline decoration-[var(--line-strong)] underline-offset-[3px] hover:text-[var(--teal)]">
            {s.title}
          </a>
        </li>
      ))}
      {stories.length > max && <li className="pl-4 text-[var(--muted)]">and {stories.length - max} more</li>}
    </ul>
  )
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <div style={TOKENS} className="min-h-screen bg-[var(--cream)] text-[var(--ink)] font-[family-name:var(--font-inter)] antialiased">
      <nav className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5 sm:px-8">
        <Link href="/" aria-label="vizmaya home">
          <VizmayaLogo
            className="h-[44px] w-[180px]"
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
        <div className={`${MONO} flex gap-5 text-[11px] uppercase tracking-[0.14em]`}>
          <Link href="/stories" className="hover:text-[var(--teal)]">
            Stories
          </Link>
          <Link href="/about" className="hover:text-[var(--teal)]">
            About
          </Link>
        </div>
      </nav>
      <main className="mx-auto max-w-6xl px-5 pb-24 sm:px-8">{children}</main>
    </div>
  )
}

function Empty({ message }: { message: string }) {
  return (
    <Shell>
      <header className="py-20">
        <h1 className={`${SERIF} text-[44px] leading-[1.05] sm:text-[64px]`}>The desk, counted</h1>
        <p className="mt-6 max-w-xl text-[16px] leading-[1.6] text-[var(--muted)]">{message}</p>
        <a href={`/s/${STORY_SLUG}`} className="mt-6 inline-flex items-center gap-1 underline underline-offset-4">
          Read the story it comes from <ArrowUpRightIcon size={14} aria-hidden />
        </a>
      </header>
    </Shell>
  )
}

function tableRows(stories: CountedStory[]): StoryRow[] {
  return [...stories]
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt) || a.slug.localeCompare(b.slug))
    .map((s) => ({
      slug: s.slug,
      title: s.title,
      href: s.href,
      date: s.publishedAt.slice(0, 10),
      era: s.kind === 'engine' ? 'Engine' : 'Agent',
      strand: s.classifiedAt ? (STRAND_LABEL.get(s.strand ?? '') ?? '—') : 'Not yet counted',
      lens: (s.lens && LENS_LABEL.get(s.lens)) || '—',
      countries: s.countries.map((c) => COUNTRY_BY_ISO2.get(c)?.name ?? c).join(', ') || '—',
      start: s.startYear === null ? '—' : formatYear(s.startYear),
      words: s.words,
    }))
}

function weeksBetween(from: string, to: string): number {
  return Math.max(1, Math.round((new Date(to).getTime() - new Date(from).getTime()) / (7 * 86_400_000)))
}

export default async function CountedPage() {
  const load = await loadCountedStories()
  if (!load.ok) {
    return (
      <Empty
        message={
          load.reason === 'no-env'
            ? 'This deployment has no database connection, so there is nothing to count yet.'
            : 'The count could not be read just now. It is rebuilt every morning; try again later.'
        }
      />
    )
  }
  if (!load.stories.length) return <Empty message="Nothing has been counted yet. The first count runs at 04:40 UTC." />

  const s: DeskStats = computeDeskStats(load.stories)
  const geometry = worldGeometry()
  const first = s.pace.weeks[0]?.start ?? s.asOf
  const weeks = weeksBetween(first, s.asOf)
  const breakWeek = s.firstAgentDate ? s.pace.weeks.find((w, i, all) => w.start <= s.firstAgentDate!.slice(0, 10) && (!all[i + 1] || all[i + 1].start > s.firstAgentDate!.slice(0, 10)))?.start ?? null : null
  const pending = s.total - s.classified
  const concealment = s.lenses.rows.find((r) => r.id === 'concealment')
  const shapeLead = [...s.shapes.rows].sort((a, b) => b.count - a.count)[0]
  const disagreeRow = s.shapes.rows.find((r) => r.id === 'sources-disagree')
  const modernShare = pct(s.ruler.buckets.slice(0, 2).reduce((n, b) => n + b.count, 0), s.ruler.points.length)
  const deepest = s.ruler.buckets[5]?.count ?? 0
  const network = buildNetwork(load.stories, { industries: INDUSTRY_LABEL, strands: STRAND_LABEL })
  const netWide = layoutNetwork(network, 760, 560)
  const netNarrow = layoutNetwork(network, 380, 330, { narrow: true })
  const [hubA, hubB] = [...netWide.nodes].filter((n) => n.kind === 'country').sort((a, b) => b.degree - a.degree)

  return (
    <Shell>
      {/* Header */}
      <header className="pb-14 pt-10 sm:pt-16">
        <p className={`${MONO} text-[11px] uppercase tracking-[0.16em] text-[var(--muted)]`}>
          Counted {longDate(s.asOf)} · rebuilt every morning
        </p>
        <h1 className={`${SERIF} mt-4 max-w-4xl text-[44px] leading-[1.02] tracking-[-0.02em] sm:text-[72px]`}>The desk, counted</h1>
        <p className="mt-6 max-w-2xl text-[17px] leading-[1.6] text-[var(--muted)]">
          On 27 October the desk counted its first hundred stories: where they went, what they argued, how they were titled. This page runs the same
          count over every story published since, once a day. {s.latest && (
            <>
              The newest is{' '}
              <a href={s.latest.href} className="text-[var(--ink)] underline underline-offset-4">
                {s.latest.title}
              </a>
              .
            </>
          )}
        </p>
        <a href={`/s/${STORY_SLUG}`} className={`${MONO} mt-5 inline-flex items-center gap-1 text-[11.5px] uppercase tracking-[0.12em] underline underline-offset-4`}>
          The story this comes from <ArrowUpRightIcon size={13} aria-hidden />
        </a>

        <div className="mt-12 grid grid-cols-2 gap-x-6 gap-y-8 lg:grid-cols-5">
          <Tile label="Stories" value={fmt(s.total)} note={`${fmt(s.engine)} engine, ${fmt(s.agents)} agent-written`} />
          <Tile label="Last 30 days" value={fmt(s.last30)} note={`${plural(s.last7, 'story', 'stories')} in the last 7`} />
          <Tile label="Countries" value={fmt(s.countries.covered)} note={`of ${s.countries.universe} on the list`} />
          <Tile label="Words, agent era" value={fmt(s.words.agents)} note={`average; ${fmt(s.words.engine)} in the engine era`} />
          <Tile label="Lead lens" value={s.lenses.leader ? `${pct(s.lenses.leader.count, s.lenses.deskTotal)}%` : '—'} note={s.lenses.leader ? `${s.lenses.leader.label}, of desk stories` : 'no desk stories counted yet'} />
        </div>

        <div className="mt-14 grid gap-10 lg:grid-cols-[1fr_1.1fr]">
          <div>
            <h2 className={`${SERIF} text-[24px] leading-tight`}>Since the story ran</h2>
            <p className="mt-3 max-w-md text-[14px] leading-[1.6] text-[var(--muted)]">
              The story&apos;s figures on {longDate(BASELINE.date)}, beside today&apos;s. The story classified its {BASELINE.stories} stories by hand; this page
              classifies by model, so the two can differ a little even over the same stories.
            </p>
          </div>
          <ul>
            <Change label="Stories published" then={BASELINE.stories} now={s.total} />
            <Change label="Agent-written stories" then={BASELINE.agents} now={s.agents} />
            <Change label="Countries covered" then={BASELINE.countries} now={s.countries.covered} />
            <Change label="Stories about the US" then={BASELINE.us} now={s.countries.us} />
            <Change label="Stories about India" then={BASELINE.india} now={s.countries.india} />
            <Change label="Stories touching neither" then={BASELINE.neitherUsNorIndia} now={s.countries.neither} />
            {concealment && <Change label="Desk stories through Concealment" then={BASELINE.concealment} now={concealment.total} />}
            <Change label="Desk industries never written" then={BASELINE.industriesUnwritten} now={s.industries.total - s.industries.written} />
          </ul>
        </div>
        {pending > 0 && (
          <p className="mt-8 border-l-2 border-[var(--teal)] pl-3 text-[13px] text-[var(--muted)]">
            {plural(pending, 'story', 'stories')} {pending === 1 ? 'is' : 'are'} waiting to be classified; the country, lens, shape and ruler figures cover the other{' '}
            {fmt(s.classified)}.
          </p>
        )}
      </header>

      {/* Network */}
      {network.stories > 0 && (
        <Scene
          id="network"
          kicker="I · The network"
          title={hubA && hubB ? `${hubA.label} and ${hubB.label} are the gravity wells` : 'One network'}
          dek={
            <>
              Every counted story, tied to its topic (the industry for desk stories, the strand for the rest), the countries it is about and the
              names it shares with at least one other story: {plural(network.counts.topic, 'topic')}, {plural(network.counts.country, 'country', 'countries')}{' '}
              and {plural(network.counts.name, 'name')}. The bigger the dot, the more stories meet there. Hover a dot for its name; a small dot opens its
              story.
            </>
          }
        >
          <NetworkGraph wide={netWide} narrow={netNarrow} stories={network.stories} counts={network.counts} />
        </Scene>
      )}

      {/* Pace */}
      <Scene
        id="pace"
        kicker="II · The pace"
        title={`${plural(s.total, 'story', 'stories')} in ${plural(weeks, 'week')}`}
        dek={
          <>
            The engine era never published more than {plural(s.pace.bestEngineWeek, 'story', 'stories')} in a week.
            {s.pace.busiest14 && (
              <>
                {' '}
                The busiest fortnight so far, from {longDate(s.pace.busiest14.from)}, had {fmt(s.pace.busiest14.count)}.
              </>
            )}{' '}
            The dashed line is the week the first agent-written story went up.
          </>
        }
      >
        <PaceColumns weeks={s.pace.weeks} breakWeek={breakWeek} />
      </Scene>

      {/* Map */}
      <Scene
        id="map"
        kicker="III · The map"
        title={`${fmt(s.countries.covered)} of ${s.countries.universe} countries, and ${plural(s.countries.neither, 'story', 'stories')} that touch neither the US nor India`}
        dek={`A story counts for every country it is about, not every country it mentions. The US is in ${fmt(s.countries.us)}, India in ${fmt(s.countries.india)}. Small states the base map cannot draw are dots.`}
      >
        <WorldMap geometry={geometry} counts={s.countries.counts} />
        <div className="mt-10 grid gap-10 lg:grid-cols-[1.4fr_1fr]">
          <div>
            <h3 className={`${MONO} mb-4 text-[11px] uppercase tracking-[0.14em] text-[var(--muted)]`}>Countries covered, by region</h3>
            <RegionMeters regions={s.countries.regions} />
          </div>
          <div>
            <h3 className={`${MONO} mb-4 text-[11px] uppercase tracking-[0.14em] text-[var(--muted)]`}>Most-covered countries</h3>
            <HBars rows={s.countries.top.map((c) => ({ id: c.iso2, label: c.name, values: [c.count], tip: `${c.name}\n${plural(c.count, 'story', 'stories')}` }))} labelWidth="w-32" />
          </div>
        </div>
      </Scene>

      {/* Sentence */}
      <Scene
        id="sentence"
        kicker="IV · The sentence"
        title={shapeLead?.count ? `The commonest argument is about ${SHAPE_PHRASE[shapeLead.id] ?? shapeLead.label.toLowerCase()}` : 'The shape of the argument'}
        dek={`Nearly every story reads as "A says X. The record says Y." Each is filed under the shape its argument takes. ${disagreeRow ? `${plural(disagreeRow.count, 'story', 'stories')} rest on two official sources that disagree.` : ''}`}
      >
        <div className="grid gap-10 lg:grid-cols-[1.4fr_1fr]">
          <HBars rows={s.shapes.rows.map((r) => ({ id: r.id, label: r.label, values: [r.count], tip: `${r.label}\n${plural(r.count, 'story', 'stories')} (${pct(r.count, s.shapes.total)}%)` }))} max={Math.max(1, ...s.shapes.rows.map((r) => r.count))} />
          {s.shapes.disagree.length > 0 && (
            <div>
              <h3 className={`${MONO} mb-3 text-[11px] uppercase tracking-[0.14em] text-[var(--muted)]`}>Where two sources disagree, newest first</h3>
              <StoryLinks stories={s.shapes.disagree} />
            </div>
          )}
        </div>
      </Scene>

      {/* Title */}
      <Scene
        id="title"
        kicker="V · The title"
        title={`Titles went from ${s.titles.avgEngine} words to ${s.titles.avgAgents}`}
        dek={`Of the agent-written titles, ${fmt(s.titles.colonAgents)} use a colon. Across every story, ${fmt(s.titles.withNumber)} titles carry a number, ${fmt(s.titles.twoSentences)} are two sentences and ${fmt(s.titles.questions)} ask a question.`}
      >
        <TitleDots points={s.titles.points} avgEngine={s.titles.avgEngine} avgAgents={s.titles.avgAgents} />
      </Scene>

      {/* Lens */}
      <Scene
        id="lens"
        kicker="VI · The lens"
        title={s.lenses.leader ? `${s.lenses.leader.label} leads: ${fmt(s.lenses.leader.count)} of ${fmt(s.lenses.deskTotal)} desk stories` : 'The lens'}
        dek="Desk stories, the industry analyses, each take one of the desk's five lenses: what is hidden, how the market works, where the choke point is, who pays, what the regulator does."
      >
        <HBars series={ERA_SERIES} rows={s.lenses.rows.map((r) => ({ id: r.id, label: r.label, values: [r.engine, r.agents] }))} />
      </Scene>

      {/* Ruler */}
      <Scene
        id="ruler"
        kicker="VII · The ruler"
        title={`${modernShare}% of the arguments start in the last five years`}
        dek={
          <>
            Where each story&apos;s argument begins, on a ruler that grows tenfold at each line.
            {s.ruler.median !== null && <> The median story starts in {formatYear(s.ruler.median)}.</>}
            {s.ruler.oldest && (
              <>
                {' '}
                The oldest,{' '}
                <a href={s.ruler.oldest.href} className="text-[var(--ink)] underline underline-offset-4">
                  {s.ruler.oldest.title}
                </a>
                , starts in {formatYear(s.ruler.oldest.startYear)}
                {deepest > 1 && <>, one of {fmt(deepest)} that begin before year zero</>}.
              </>
            )}
          </>
        }
      >
        <Ruler points={s.ruler.points} currentYear={new Date(s.asOf).getUTCFullYear()} />
        <div className="mt-10 max-w-2xl">
          <HBars rows={s.ruler.buckets.map((b) => ({ id: b.label, label: b.label, values: [b.count], tip: `${b.label}\n${plural(b.count, 'story', 'stories')}` }))} labelWidth="w-36" />
        </div>
      </Scene>

      {/* Threads */}
      {s.threads.length > 0 && (
        <Scene id="threads" kicker="VIII · The thread" title="Subjects the desk keeps coming back to" dek="Subjects that two or more stories share, most-told first.">
          <ul className="grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
            {s.threads.map((t) => (
              <li key={t.name}>
                <div className="mb-2 flex items-baseline justify-between border-b border-[var(--ink)] pb-1">
                  <span className={`${SERIF} text-[19px]`}>{t.name}</span>
                  <span className={`${MONO} text-[12px] tabular-nums text-[var(--muted)]`}>{t.count}</span>
                </div>
                <StoryLinks stories={t.stories} max={4} />
              </li>
            ))}
          </ul>
        </Scene>
      )}

      {/* Strands */}
      <Scene id="strands" kicker="IX · The strands" title="Where the stories come from" dek="Most stories start from one of the desk's randomizers; a story published with a spin takes its randomizer's strand.">
        <HBars series={ERA_SERIES} rows={s.strands.rows.map((r) => ({ id: r.id, label: r.label, values: [r.engine, r.agents] }))} />
      </Scene>

      {/* Gaps */}
      <Scene
        id="gaps"
        kicker="X · The gaps"
        title={`${s.industries.total - s.industries.written} of the desk's ${s.industries.total} industries have no story yet`}
        dek="Desk stories by industry. The ones with none are listed under the chart: the desk's to-do list."
      >
        <HBars rows={s.industries.rows.filter((r) => r.count > 0).map((r) => ({ id: r.id, label: r.label, values: [r.count] }))} />
        {s.industries.unwritten.length > 0 && (
          <p className="mt-6 max-w-3xl text-[14px] leading-[1.7] text-[var(--muted)]">
            <span className="text-[var(--ink)]">Not yet written: </span>
            {s.industries.unwritten.map((i) => i.label).join(' · ')}
          </p>
        )}
      </Scene>

      {/* All stories */}
      <Scene id="stories" kicker="XI · Every story" title="The count, story by story" dek="The table behind every chart on this page, newest first.">
        <StoriesTable rows={tableRows(load.stories)} />
      </Scene>

      <footer className="border-t border-[var(--line-strong)] pt-8 text-[12.5px] leading-[1.7] text-[var(--muted)]">
        <p className="max-w-3xl">
          <strong className="text-[var(--ink)]">How this is counted.</strong> Every published story is read once, and again whenever it changes. Words are
          counted from the story text. Strand, lens and industry come from the randomizer spin a story was published with; for the rest, and for the
          countries, the year the argument starts, its shape and its subjects, a language model reads the story and files it against fixed lists. The
          country list is the 193 UN members plus Palestine, the Holy See, Taiwan and Kosovo. Map: Natural Earth 1:110m via world-atlas; country data
          from world-countries (ODbL). Last rebuilt {longDate(s.asOf)}.
        </p>
      </footer>
    </Shell>
  )
}
