'use client'

import { useRef, type CSSProperties } from 'react'
import Link from 'next/link'
import { ArrowRight, GameController, Users } from '@phosphor-icons/react'
import { GAME_KINDS, HOME_SCHEME, type HomeStory } from '@/lib/home/homeShape'
import type { GameKindGroup } from '@/lib/home/games'
import { schemeVars } from '@/lib/home/logoPalette'
import { PenroseMark, REVEAL, useReveal } from '@/components/home/bits'
import { GAME_ICONS } from '@/components/home/gameIcons'
import SiteBar, { type SiteBarLink } from '@/components/home/SiteBar'
import StoryTile from '@/components/home/StoryTile'

/**
 * /games: every story that is played rather than read. A header with the
 * counts and a chip per kind, the newest game large, then one section per
 * kind (quiz, trail game, card duel, mystery card): what it is and how many can play on
 * the left, every game of that kind as a live tile on the right. Tiles share
 * the home page's preview budget (LivePreview), so only those on screen run.
 */

const TOKENS = {
  ...schemeVars(HOME_SCHEME),
  '--serif': 'var(--font-home-serif), Georgia, serif',
  '--sans': 'var(--font-home-sans), -apple-system, "Segoe UI", sans-serif',
  '--mono': 'var(--font-home-mono), ui-monospace, monospace',
} as CSSProperties

const BAR_LINKS: SiteBarLink[] = [
  { href: '/stories', label: 'Stories' },
  { href: '/games', label: 'Games', current: true },
  { href: '/ai-daily/doom-v-boom', label: 'Doom v Boom' },
  { href: '/about', label: 'About' },
]

function Kind({ kind }: { kind: GameKindGroup }) {
  const meta = GAME_KINDS[kind.format]
  const KindIcon = GAME_ICONS[kind.format] ?? GameController
  return (
    <section
      id={kind.format}
      aria-labelledby={`${kind.format}-h`}
      style={{ '--ba': `var(--${meta.accent})` } as CSSProperties}
      className="scroll-mt-20 border-t border-(--line) pt-10 md:pt-14"
    >
      <div className="grid gap-8 lg:grid-cols-12 lg:gap-6">
        <header data-reveal className={`lg:col-span-4 ${REVEAL}`}>
          <div className="lg:sticky lg:top-24">
            <KindIcon aria-hidden weight="duotone" className="size-10 text-(--ba)" />
            <h2
              id={`${kind.format}-h`}
              className="mt-4 font-(family-name:--serif) text-[clamp(40px,4.8vw,64px)] font-normal leading-[.95] tracking-[-.015em]"
            >
              {meta.plural.split(' ').slice(0, -1).join(' ')}{' '}
              <em className="text-(--ba)">{meta.plural.split(' ').slice(-1)[0]}</em>
            </h2>
            <p className="mt-4 max-w-[44ch] text-[15px] leading-[1.6] text-(--muted)">{meta.line}</p>
            <p className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-1 font-(family-name:--mono) text-[11px] uppercase tracking-[.06em] text-(--dim)">
              <span className="inline-flex items-center gap-1.5">
                <Users size={13} weight="bold" aria-hidden className="text-(--ba)" />
                {meta.players}
              </span>
              <span className="tabular-nums">
                {kind.stories.length} {kind.stories.length === 1 ? 'game' : 'games'}
              </span>
            </p>
          </div>
        </header>
        <ul className="grid grid-cols-1 gap-3 sm:auto-rows-[clamp(300px,34vw,380px)] sm:grid-cols-2 lg:col-span-8">
          {kind.stories.map((s, i) => (
            <li key={s.slug} className="contents">
              <StoryTile story={s} index={i} className="sm:h-full" />
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

export default function GamesPage({ all, kinds, fontVars = '' }: { all: HomeStory[]; kinds: GameKindGroup[]; fontVars?: string }) {
  const root = useRef<HTMLDivElement>(null)
  useReveal(root)
  const [newest] = all

  return (
    <div
      ref={root}
      style={TOKENS}
      className={`${fontVars} min-h-screen bg-(--bg) font-(family-name:--sans) text-(--text) antialiased selection:bg-(--signal) selection:text-(--on-signal)`}
    >
      <SiteBar logoHref="/" links={BAR_LINKS} />

      <main className="px-3 pb-20 pt-24 sm:px-4 md:pt-32">
        <header className="relative mb-12 px-1 md:mb-16">
          <div
            aria-hidden
            className="pointer-events-none absolute -right-[15%] -top-[60%] h-[720px] w-[720px] rounded-full bg-[radial-gradient(circle,color-mix(in_srgb,var(--third)_14%,transparent),transparent_62%)]"
          />
          <div className="relative flex flex-wrap items-end justify-between gap-x-10 gap-y-8">
            <div className="min-w-0">
              <h1 className="max-w-[12ch] font-(family-name:--serif) text-[clamp(56px,9vw,132px)] font-normal leading-[.9] tracking-[-.03em] text-balance">
                Play the <em className="text-(--third)">numbers</em>
              </h1>
              <p className="mt-6 max-w-[54ch] text-[17px] leading-[1.55] text-(--muted)">
                Quizzes, dice races, card duels and mystery cards built from real data. Play alone against the page, or pass one device
                around.
              </p>
            </div>
            {kinds.length > 0 && (
              <nav aria-label="Kinds of game" className="flex flex-wrap gap-2">
                {kinds.map((k) => {
                  const KindIcon = GAME_ICONS[k.format] ?? GameController
                  return (
                    <a
                      key={k.format}
                      href={`#${k.format}`}
                      style={{ '--ba': `var(--${GAME_KINDS[k.format].accent})` } as CSSProperties}
                      className="inline-flex items-center gap-2 rounded-full border border-(--line2) py-1.5 pl-2.5 pr-3.5 text-[13px] text-(--muted) transition-colors hover:border-(--ba) hover:text-(--text)"
                    >
                      <KindIcon aria-hidden weight="duotone" className="size-4 flex-none text-(--ba)" />
                      {GAME_KINDS[k.format].plural}
                      <span className="font-(family-name:--mono) text-[11px] tabular-nums text-(--dim)">{k.stories.length}</span>
                    </a>
                  )
                })}
              </nav>
            )}
          </div>
        </header>

        {newest ? (
          <>
            <section aria-labelledby="newest-h" className="mb-20 md:mb-28">
              <h2 id="newest-h" className="sr-only">
                The newest game
              </h2>
              <div className="grid sm:h-[clamp(440px,52vw,640px)]">
                <StoryTile story={newest} index={0} lead className="sm:h-full" />
              </div>
            </section>
            <div className="grid grid-cols-[minmax(0,1fr)] gap-20 md:gap-28">
              {kinds.map((k) => (
                <Kind key={k.format} kind={k} />
              ))}
            </div>
          </>
        ) : (
          <div className="mx-1 grid place-items-start gap-5 rounded-[14px] border border-dashed border-(--line2) p-8 md:p-12">
            <GameController aria-hidden weight="duotone" className="size-10 text-(--third)" />
            <p className="max-w-[48ch] font-(family-name:--serif) text-[clamp(26px,2.6vw,36px)] leading-[1.1]">
              The first games are on their way.
            </p>
            <Link
              href="/stories"
              className="inline-flex items-center gap-2 text-[14px] font-medium text-(--third) hover:underline hover:underline-offset-4"
            >
              Read the stories meanwhile <ArrowRight size={14} weight="bold" aria-hidden />
            </Link>
          </div>
        )}
      </main>

      <footer className="flex items-center justify-between gap-5 border-t border-(--line) px-4 py-6 text-[13px] text-(--dim)">
        <Link href="/" className="flex items-center gap-3 transition-colors hover:text-(--text)">
          <PenroseMark size={18} />
          vizmaya
        </Link>
        <span className="flex items-center gap-5">
          <Link href="/stories" className="transition-colors hover:text-(--text)">
            All stories
          </Link>
          <Link href="/about" className="transition-colors hover:text-(--text)">
            About
          </Link>
        </span>
      </footer>
    </div>
  )
}
