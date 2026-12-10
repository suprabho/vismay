import type { Metadata } from 'next'
import { getAllStories } from '@vismay/content-source/content'
import { getHtmlStoryCards } from '@/lib/htmlStoryListing'
import AllStoriesClient, { type ArchiveStory } from '@/components/AllStoriesClient'
import { STORY_CATEGORIES, parseStoryCategory } from '@vismay/html-stories/categories'
import { VIZ_STORY_CATEGORIES } from '@/lib/home/vizStoryCategories'
import { homeFontVars } from '@/lib/home/homeFonts'

export const revalidate = 0

export const metadata: Metadata = {
  title: 'All Stories — vizmaya',
  description:
    'The full archive of visual stories from Vizmaya Labs — scrollytelling, data essays, and reports on geopolitics, technology, and the asymmetries that reshape markets.',
  alternates: { canonical: '/stories' },
}

type Params = { category?: string; format?: string; q?: string; view?: string }

const time = (date: string) => {
  const t = new Date(date).getTime()
  return Number.isNaN(t) ? 0 : t
}

/**
 * The archive, newest first and grouped by day. `?category=<id>` (the home
 * page's sections link here), `?format=`, `?q=` and `?view=grid` open it
 * filtered; the page keeps them in the address bar as they change.
 */
export default async function AllStoriesPage({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams
  const [stories, htmlStories] = await Promise.all([getAllStories('vizmaya-fyi'), getHtmlStoryCards()])
  const archive: ArchiveStory[] = [
    ...htmlStories.map((s) => ({
      slug: s.slug,
      href: s.href,
      title: s.title,
      subtitle: s.subtitle,
      date: s.date,
      byline: s.byline ?? '',
      format: s.format,
      category: s.category,
      thumbnail: s.thumbnail,
    })),
    ...stories.map((s) => ({
      slug: s.slug,
      title: s.title,
      subtitle: s.subtitle,
      date: s.date,
      byline: s.byline ?? '',
      category: VIZ_STORY_CATEGORIES[s.slug],
      thumbnail: s.thumbnail,
    })),
  ]
    // Stable, so stories filed the same day keep the listing's order.
    .map((s, i) => ({ s, i }))
    .sort((a, b) => time(b.s.date) - time(a.s.date) || a.i - b.i)
    .map(({ s }) => s)

  const categories = STORY_CATEGORIES.map((c) => ({
    id: c.id,
    label: c.label,
    count: archive.filter((s) => s.category === c.id).length,
  })).filter((c) => c.count > 0)
  const category = parseStoryCategory(params.category)
  const format = params.format && archive.some((s) => (s.format ?? 'Read') === params.format) ? params.format : null

  return (
    <AllStoriesClient
      stories={archive}
      categories={categories}
      initialCategory={category && categories.some((c) => c.id === category) ? category : null}
      initialFormat={format}
      initialQuery={params.q ?? ''}
      initialView={params.view === 'grid' ? 'grid' : 'list'}
      fontVars={homeFontVars}
    />
  )
}
