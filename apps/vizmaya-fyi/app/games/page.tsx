import type { Metadata } from 'next'
import GamesPage from '@/components/games/GamesPage'
import { loadGames } from '@/lib/home/games'
import { homeFontVars } from '@/lib/home/homeFonts'

export const revalidate = 60

export const metadata: Metadata = {
  title: 'Games — vizmaya',
  description:
    'Quizzes, dice races, card duels and mystery cards built from real numbers. Play alone against the page, or pass one device around.',
  alternates: { canonical: '/games' },
}

/**
 * Every published game (quiz, trail game, card duel, mystery card), grouped by kind, in
 * the home page's colours and type (components/games/GamesPage.tsx).
 */
export default async function GamesRoute() {
  const games = await loadGames()
  return <GamesPage all={games.all} kinds={games.kinds} fontVars={homeFontVars} />
}
