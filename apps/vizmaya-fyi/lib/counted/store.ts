import { createServiceClient } from '@vismay/content-source/supabase'
import type { Classification, CountedStory } from './types'

/**
 * Reads and writes counted_stories (migration 111). Server only: the table is
 * service-role only, like html_stories.
 */

const TABLE = 'counted_stories'

export function hasCountedEnv(): boolean {
  return !!(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY)
}

/* eslint-disable @typescript-eslint/no-explicit-any */
function mapRow(r: any): CountedStory {
  return {
    slug: r.slug,
    kind: r.kind,
    title: r.title,
    description: r.description ?? null,
    href: r.href,
    publishedAt: r.published_at,
    format: r.format,
    category: r.category ?? null,
    words: r.words ?? 0,
    sourceVersion: r.source_version,
    spinId: r.spin_id ?? null,
    strand: r.strand ?? null,
    lens: r.lens ?? null,
    industry: r.industry ?? null,
    countries: r.countries ?? [],
    primaryCountry: r.primary_country ?? null,
    startYear: r.start_year ?? null,
    shape: r.shape ?? null,
    subjects: r.subjects ?? [],
    classifiedBy: r.classified_by ?? null,
    classifiedAt: r.classified_at ?? null,
    classifyError: r.classify_error ?? null,
  }
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/** Every counted story, oldest first. Throws when the table is missing (migration 111 not applied). */
export async function listCountedStories(): Promise<CountedStory[]> {
  const sb = createServiceClient()
  const rows: CountedStory[] = []
  // PostgREST caps a response at 1,000 rows.
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb
      .from(TABLE)
      .select('*')
      .order('published_at', { ascending: true })
      .order('slug', { ascending: true })
      .range(from, from + 999)
    if (error) throw new Error(`listCountedStories: ${error.message}`)
    rows.push(...(data ?? []).map(mapRow))
    if (!data || data.length < 1000) break
  }
  return rows
}

export interface CountedBase {
  slug: string
  kind: 'html' | 'engine'
  title: string
  description: string | null
  href: string
  publishedAt: string
  format: string
  category: string | null
  words: number
  sourceVersion: string
  spinId: string | null
}

/**
 * Write a story's listing fields. A new or changed story also loses its
 * classification (classified_at null), so the classify step picks it up.
 */
export async function upsertCountedBase(base: CountedBase, resetClassification: boolean): Promise<void> {
  const row: Record<string, unknown> = {
    slug: base.slug,
    kind: base.kind,
    title: base.title,
    description: base.description,
    href: base.href,
    published_at: base.publishedAt,
    format: base.format,
    category: base.category,
    words: base.words,
    source_version: base.sourceVersion,
    spin_id: base.spinId,
    updated_at: new Date().toISOString(),
  }
  if (resetClassification) {
    row.classified_at = null
    row.classify_error = null
  }
  const { error } = await createServiceClient().from(TABLE).upsert(row, { onConflict: 'slug' })
  if (error) throw new Error(`upsertCountedBase ${base.slug}: ${error.message}`)
}

/** Listing fields that change without a re-read (a category picked in admin, a re-filed date). */
export async function updateCountedListing(
  slug: string,
  fields: Pick<CountedBase, 'title' | 'description' | 'publishedAt' | 'format' | 'category'>,
): Promise<void> {
  const { error } = await createServiceClient()
    .from(TABLE)
    .update({
      title: fields.title,
      description: fields.description,
      published_at: fields.publishedAt,
      format: fields.format,
      category: fields.category,
      updated_at: new Date().toISOString(),
    })
    .eq('slug', slug)
  if (error) throw new Error(`updateCountedListing ${slug}: ${error.message}`)
}

export async function saveClassification(slug: string, c: Classification): Promise<void> {
  const now = new Date().toISOString()
  const { error } = await createServiceClient()
    .from(TABLE)
    .update({
      strand: c.strand,
      lens: c.lens,
      industry: c.industry,
      countries: c.countries,
      primary_country: c.primaryCountry,
      start_year: c.startYear,
      shape: c.shape,
      subjects: c.subjects,
      classified_by: c.classifiedBy,
      classified_at: now,
      classify_error: null,
      updated_at: now,
    })
    .eq('slug', slug)
  if (error) throw new Error(`saveClassification ${slug}: ${error.message}`)
}

export async function saveClassifyError(slug: string, message: string): Promise<void> {
  const { error } = await createServiceClient()
    .from(TABLE)
    .update({ classify_error: message.slice(0, 500), updated_at: new Date().toISOString() })
    .eq('slug', slug)
  if (error) throw new Error(`saveClassifyError ${slug}: ${error.message}`)
}

export async function deleteCountedStories(slugs: string[]): Promise<void> {
  if (!slugs.length) return
  const { error } = await createServiceClient().from(TABLE).delete().in('slug', slugs)
  if (error) throw new Error(`deleteCountedStories: ${error.message}`)
}
