import { createHash } from 'node:crypto'
import { getContentSource } from '@vismay/content-source/contentSource'
import { getAllStories } from '@vismay/content-source/content'
import { createServiceClient } from '@vismay/content-source/supabase'
import { VIZ_STORY_CATEGORIES } from '@/lib/home/vizStoryCategories'
import { htmlToText, markdownToText } from './text'

/**
 * The corpus /counted counts: every published vizmaya story, HTML
 * (html_stories, app 'vizmaya-fyi') and viz engine (listed stories on the
 * vizmaya-fyi app), with the randomizer spin each HTML story was written
 * from. Server only.
 */

export interface SpinHint {
  id: string
  randomizer: string
  /** Reel key → the value the reel landed on ("industry" → "Capital markets"). */
  reels: Record<string, string>
  /** Atlas: the country the spin drew (ISO alpha-2). */
  iso: string | null
}

export interface CorpusItem {
  slug: string
  kind: 'html' | 'engine'
  title: string
  description: string | null
  href: string
  publishedAt: string
  format: string
  category: string | null
  /** What the sync compares to the stored row to decide whether to re-read the story. */
  sourceVersion: string
  spin: SpinHint | null
  /** The readable text (loaded on demand: an HTML story's document is only read when it changed). */
  loadText: () => Promise<string>
}

/* eslint-disable @typescript-eslint/no-explicit-any */

/** The newest spin tied to each story slug. */
async function loadSpinHints(): Promise<Map<string, SpinHint>> {
  const { data, error } = await createServiceClient()
    .from('randomizer_spins')
    .select('id, randomizer, reels, picks, story_slug, created_at')
    .not('story_slug', 'is', null)
    .neq('status', 'rejected')
    .order('created_at', { ascending: false })
    .limit(5000)
  if (error) {
    // Before migration 088 there is no spin log: every story is classified by the model alone.
    console.warn(`[counted] spins unavailable: ${error.message}`)
    return new Map()
  }
  const hints = new Map<string, SpinHint>()
  for (const r of (data ?? []) as any[]) {
    if (hints.has(r.story_slug)) continue
    const reels: Record<string, string> = {}
    for (const [key, v] of Object.entries((r.reels ?? {}) as Record<string, any>)) {
      if (v && typeof v.value === 'string') reels[key] = v.value
    }
    const iso = typeof r.picks?.iso === 'string' ? (r.picks.iso as string).toUpperCase() : null
    hints.set(r.story_slug, { id: r.id, randomizer: r.randomizer, reels, iso })
  }
  return hints
}

async function loadHtmlStories(spins: Map<string, SpinHint>): Promise<CorpusItem[]> {
  const sb = createServiceClient()
  const base = 'slug, title, description, published_at, updated_at'
  let res: { data: unknown[] | null; error: { code?: string; message: string } | null } = await sb
    .from('html_stories')
    .select(`${base}, format, category`)
    .eq('app_slug', 'vizmaya-fyi')
    .eq('status', 'published')
  // Before migrations 089 / 105 the format and category columns are missing.
  if (res.error?.code === '42703') {
    res = await sb.from('html_stories').select(base).eq('app_slug', 'vizmaya-fyi').eq('status', 'published')
  }
  if (res.error) throw new Error(`html_stories: ${res.error.message}`)
  return ((res.data ?? []) as any[]).map((r) => {
    const spin = spins.get(r.slug) ?? null
    return {
      slug: r.slug,
      kind: 'html' as const,
      title: r.title,
      description: r.description ?? null,
      href: `/s/${r.slug}`,
      publishedAt: r.published_at ?? r.updated_at,
      format: r.format ?? 'scroll',
      category: r.category ?? null,
      sourceVersion: `html:${r.updated_at}|spin:${spin?.id ?? ''}`,
      spin,
      loadText: async () => {
        const { data, error } = await sb.from('html_stories').select('html').eq('slug', r.slug).single()
        if (error) throw new Error(`html ${r.slug}: ${error.message}`)
        return htmlToText((data as any).html ?? '')
      },
    }
  })
}

function isoDate(value: unknown): string | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString()
  if (typeof value !== 'string' || !value) return null
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00Z` : value)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

async function loadEngineStories(): Promise<CorpusItem[]> {
  const stories = await getAllStories('vizmaya-fyi')
  const items: CorpusItem[] = []
  for (const s of stories as any[]) {
    const publishedAt = isoDate(s.date)
    if (!publishedAt) {
      console.warn(`[counted] engine story ${s.slug} has no date; left out`)
      continue
    }
    const markdown = (await getContentSource().readMarkdown(s.slug)) ?? ''
    const text = markdownToText(markdown)
    items.push({
      slug: s.slug,
      kind: 'engine',
      title: String(s.title ?? s.slug),
      description: s.subtitle ? String(s.subtitle) : null,
      href: `/story/${s.slug}`,
      publishedAt,
      format: 'engine',
      category: VIZ_STORY_CATEGORIES[s.slug] ?? null,
      sourceVersion: `md:${createHash('sha1').update(markdown).digest('hex')}`,
      spin: null,
      loadText: async () => text,
    })
  }
  return items
}

/* eslint-enable @typescript-eslint/no-explicit-any */

export async function loadCorpus(): Promise<CorpusItem[]> {
  const spins = await loadSpinHints()
  const [html, engine] = await Promise.all([loadHtmlStories(spins), loadEngineStories()])
  // A slug is unique across both tables in practice; if not, the HTML story wins.
  const seen = new Set(html.map((s) => s.slug))
  return [...html, ...engine.filter((s) => !seen.has(s.slug))]
}
