import { getAllStories } from '@vismay/content-source/content'
import { getEpic, listEpicsForHome } from '@vismay/content-source/epics'
import { listEditions } from '@vismay/dc-editions/dcEditions'
import { formatEditionDate, formatSigned, moodTone, moodWord } from '@vismay/dc-editions/dcEditionTypes'
import { getFontImportUrl } from '@vismay/content-source/getFontImports'
import { HTML_STORY_FORMAT_META } from '@vismay/html-stories/formats'
import { getHtmlStoryCards } from '@/lib/htmlStoryListing'
import { boomScore, editionHref } from '@/app/ai-daily/doom-v-boom/components/editionUtils'
import { EDITION_CSS_VARS, resolveAiDataCentersTheme, type AiDataCentersTheme } from '@/app/ai-data-centers/theme'
import { FRONT_PAGE_LIMIT, GAME_FORMATS, GAMES_LIMIT, isGameFormat, type HomeData, type HomeGames, type HomeDailyEdition, type HomeEpic, type HomeSection, type HomeStory } from './homeShape'
import { HOME_SECTIONS, SECTION_LIMIT, SECTION_MIN } from './sections'
import { VIZ_STORY_CATEGORIES } from './vizStoryCategories'

type FontSet = { serif?: string; sans?: string; mono?: string }

/** Everything the home page shows: the stories, the games, their category sections, the epics and the last three Doom v Boom editions. */
export async function loadHomeData(): Promise<HomeData> {
  const [stories, htmlStories, epics, editions, dcEpic] = await Promise.all([
    getAllStories('vizmaya-fyi'),
    getHtmlStoryCards(),
    // Best-effort, like the editions: the home page must not 500 because the epics or editions tables are unavailable.
    listEpicsForHome('vizmaya-fyi').catch((err) => {
      console.error('[home] epics listing failed:', err)
      return []
    }),
    listEditions(3).catch(() => []),
    getEpic('ai-data-centers').catch(() => null),
  ])

  // Agent-authored HTML stories (/s/<slug>) lead, newest first, ahead of the
  // curated viz-engine order.
  const homeStories: HomeStory[] = [
    ...htmlStories,
    ...stories.map((s) => ({
      slug: s.slug,
      title: s.title,
      subtitle: s.subtitle,
      date: s.date,
      byline: s.byline ?? '',
      aura: s.aura,
      theme: s.theme,
      topic: s.topic,
      category: VIZ_STORY_CATEGORIES[s.slug],
      thumbnail: s.thumbnail,
      thumbnailTextColor: s.thumbnailTextColor,
    })),
  ]

  // A section shows its category's newest stories that the wall doesn't already show.
  const below = homeStories.slice(FRONT_PAGE_LIMIT)
  const sections: HomeSection[] = HOME_SECTIONS.map((d) => ({
    category: d.category,
    stories: below.filter((s) => s.category === d.category).slice(0, SECTION_LIMIT[d.layout]),
    total: homeStories.filter((s) => s.category === d.category).length,
  })).filter((x) => x.stories.length >= SECTION_MIN)

  // The games: every quiz, trail game and card duel, newest first (the
  // listing's order), whether or not the wall already shows it.
  const allGames = htmlStories.filter((s) => isGameFormat(s.formatId))
  const games: HomeGames = {
    stories: allGames.slice(0, GAMES_LIMIT),
    counts: GAME_FORMATS.map((format) => ({
      format,
      label: HTML_STORY_FORMAT_META[format].label,
      count: allGames.filter((s) => s.formatId === format).length,
    })).filter((c) => c.count > 0),
    total: allGames.length,
  }

  const homeEpics: HomeEpic[] = epics.map((e) => ({
    slug: e.slug,
    name: e.name,
    description: e.description,
    theme: e.theme,
  }))

  const dailyEditions: HomeDailyEdition[] = editions.map((e) => ({
    href: editionHref(e.date),
    date: formatEditionDate(e.date, { year: false }),
    number: e.number,
    headline: e.headline,
    moodScore: e.moodScore,
    score: boomScore(e.moodScore),
    signed: formatSigned(e.moodScore),
    word: moodWord(e.moodScore),
    tone: moodTone(e.moodScore),
  }))

  // The Doom v Boom cards wear the edition's own palette (the epic's theme
  // override over the dark defaults), as the CSS variables the ring reads.
  const dailyTheme = resolveAiDataCentersTheme(dcEpic?.theme)
  const dailyVars: Record<string, string> = {}
  for (const [key, cssVar] of Object.entries(EDITION_CSS_VARS)) {
    if (cssVar) dailyVars[cssVar] = dailyTheme[key as keyof AiDataCentersTheme]
  }

  // Story and epic cards render in their own theme's typefaces, so collect
  // every distinct font set and resolve the Google Fonts links to load.
  const fontSets: FontSet[] = []
  for (const s of homeStories) if (s.theme?.fonts) fontSets.push(s.theme.fonts)
  for (const e of homeEpics) {
    const f = e.theme?.fonts as FontSet | undefined
    if (f) fontSets.push(f)
  }
  const fontUrls = Array.from(
    new Set(fontSets.map((f) => getFontImportUrl(f)).filter((u): u is string => Boolean(u)))
  )

  return { stories: homeStories, games, epics: homeEpics, sections, dailyEditions, dailyVars, fontUrls }
}
