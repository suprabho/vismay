import { Cards, DiceFive, Question, SealQuestion, type Icon } from '@phosphor-icons/react'
import type { GameFormat } from '@/lib/home/homeShape'

/** The Phosphor icon for each kind of game, shared by the home page's games section and /games. */
export const GAME_ICONS: Record<GameFormat, Icon> = {
  quiz: Question,
  trail: DiceFive,
  duel: Cards,
  mystery: SealQuestion,
}
