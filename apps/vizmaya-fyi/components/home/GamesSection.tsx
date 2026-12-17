'use client'

import type { CSSProperties } from 'react'
import Link from 'next/link'
import { ArrowRight, GameController } from '@phosphor-icons/react'
import { gameKindHref, type HomeGames } from '@/lib/home/homeShape'
import { GAME_ICONS } from './gameIcons'
import { REVEAL } from './bits'
import StoryTile from './StoryTile'

/**
 * The games, second on the home page, between the wall and the subjects: the
 * newest stories that are played rather than read (a quiz, a trail game, a
 * card duel), the newest large and live, four beside it. A chip per kind
 * opens its part of /games, and the last chip opens the whole page. Shown
 * only once a game is published.
 */

/** Where each game sits: the lead two columns by two rows, the rest one cell each. */
const SPANS = ['sm:col-span-2 sm:row-span-2', '', '', '', '']

export default function GamesSection({ games }: { games: HomeGames }) {
  if (games.stories.length === 0) return null
  const one = games.stories.length === 1
  return (
    <section
      id="games"
      aria-labelledby="games-h"
      style={{ '--ba': 'var(--third)' } as CSSProperties}
      className="mt-20 scroll-mt-20 md:mt-28"
    >
      <div data-reveal className={`mb-8 flex flex-wrap items-end justify-between gap-x-10 gap-y-5 px-1 md:mb-10 ${REVEAL}`}>
        <div className="min-w-0">
          <h2 id="games-h" className="font-(family-name:--serif) text-[clamp(44px,6.4vw,84px)] font-normal leading-[.95] tracking-[-.02em]">
            The <em className="text-(--ba)">games</em>
          </h2>
          <p className="mt-3 max-w-[56ch] text-[15px] leading-[1.5] text-(--muted)">
            Quizzes, dice races, card duels and mystery cards built from real numbers. Play alone against the page, or pass one device around.
          </p>
        </div>
        <nav aria-label="Kinds of game" className="flex flex-wrap gap-2">
          {games.counts.map((c) => {
            const FormatIcon = GAME_ICONS[c.format] ?? GameController
            return (
              <Link
                key={c.format}
                href={gameKindHref(c.format)}
                className="group/chip inline-flex items-center gap-2 rounded-full border border-(--line2) py-1.5 pl-2.5 pr-3.5 text-[13px] text-(--muted) transition-colors hover:border-(--ba) hover:text-(--text)"
              >
                <FormatIcon aria-hidden weight="duotone" className="size-4 flex-none text-(--ba)" />
                {c.label}
                <span className="font-(family-name:--mono) text-[11px] tabular-nums text-(--dim)">{c.count}</span>
                <ArrowRight
                  size={12}
                  weight="bold"
                  aria-hidden
                  className="-ml-0.5 transition-transform group-hover/chip:translate-x-0.5"
                />
              </Link>
            )
          })}
          <Link
            href="/games"
            className="group/all inline-flex items-center gap-2 rounded-full border border-(--line2) px-4 py-1.5 text-[13px] font-medium transition-colors hover:border-(--ba) hover:text-(--ba)"
          >
            All {games.total} games
            <ArrowRight size={13} weight="bold" aria-hidden className="transition-transform group-hover/all:translate-x-0.5" />
          </Link>
        </nav>
      </div>

      <div className="grid grid-flow-dense grid-cols-1 gap-3 sm:auto-rows-[clamp(260px,30vw,340px)] sm:grid-cols-2 lg:grid-cols-4">
        {games.stories.map((s, i) => (
          <StoryTile
            key={s.slug}
            story={s}
            index={i}
            lead={i === 0}
            className={one ? 'sm:col-span-2 sm:row-span-2 lg:col-span-4' : SPANS[i] ?? ''}
          />
        ))}
      </div>
    </section>
  )
}
