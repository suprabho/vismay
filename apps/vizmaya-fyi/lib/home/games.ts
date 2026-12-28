import { HTML_STORY_FORMAT_META } from '@vismay/html-stories/formats'
import { getHtmlStoryCards } from '@/lib/htmlStoryListing'
import { GAME_FORMATS, isGameFormat, type GameFormat, type HomeStory } from './homeShape'

/** One kind of game on /games: every published story of the format, newest first. */
export interface GameKindGroup {
  format: GameFormat
  label: string
  stories: HomeStory[]
}

/**
 * Every published game (quiz, trail, duel, mystery), newest first, and the same
 * grouped by kind in GAME_FORMATS order. Kinds with none are left out.
 */
export function groupGames(cards: HomeStory[]): { all: HomeStory[]; kinds: GameKindGroup[] } {
  const all = cards.filter((s) => isGameFormat(s.formatId))
  const kinds = GAME_FORMATS.map((format) => ({
    format,
    label: HTML_STORY_FORMAT_META[format].label,
    stories: all.filter((s) => s.formatId === format),
  })).filter((k) => k.stories.length > 0)
  return { all, kinds }
}

/** The /games page's data. Best-effort, like the listing: no stories means an empty page, not a 500. */
export async function loadGames() {
  return groupGames(await getHtmlStoryCards())
}
