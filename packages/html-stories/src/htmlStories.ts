/**
 * Server-side reads/writes for agent-authored HTML stories.
 *
 * Tables html_stories + html_story_versions (migration 085). Consumers: the
 * public /s/<slug> route and the token-gated publish API in vizmaya-fyi and
 * footshorts, and the HTML stories tabs in admin.
 *
 * One table serves every app (./apps): each row's `app_slug` says which site
 * it belongs to, and every read here is scoped to one app, so a footshorts
 * listing never shows a vizmaya story. Slugs are the primary key, so they are
 * unique across apps: a save that would take over another app's slug is
 * refused rather than silently moving the story.
 *
 * Server only — imports the service Supabase client. Client components take
 * types and helpers from ./meta.
 */

import { createServiceClient } from '@vismay/content-source/supabase'
import { DEFAULT_HTML_STORY_APP, type HtmlStoryApp } from './apps'
import { isStoryCategory, type StoryCategoryId } from './categories'
import { DEFAULT_HTML_STORY_FORMAT, isHtmlStoryFormat, type HtmlStoryFormat } from './formats'
import {
  extractFormatMeta,
  extractHtmlMeta,
  extractThemeMeta,
  parseThemeMetaContent,
  themeMetaContent,
  type HtmlStoryStatus,
  type ThemeColors,
} from './meta'

export interface HtmlStorySummary {
  slug: string
  /** The site this story is hosted on (html_stories.app_slug). */
  app: HtmlStoryApp
  title: string
  description: string | null
  ogImageUrl: string | null
  status: HtmlStoryStatus
  source: string | null
  publishedAt: string | null
  updatedAt: string
  createdAt: string
  /** Aura scene slug laid behind the page and its listing card (migration 087). */
  aura: string | null
  /** The page's declared format (<meta name="vizmaya:format">; migration 089). */
  format: HtmlStoryFormat
  /** The subject area the story is filed under (./categories; migration 105). */
  category: StoryCategoryId | null
  /**
   * The generated link-preview card (./shareImage; migration 107): the page's
   * first screen beside its title and description. Served as og:image /
   * twitter:image in place of the author's cover (ogImageUrl), which listing
   * cards keep using.
   */
  shareImageUrl: string | null
  /**
   * The admin user who created the story (migration 109): "their own stories"
   * for the publisher role. Null on older stories and on ones posted with a
   * deployment's shared token.
   */
  createdBy: string | null
}

export interface HtmlStory extends HtmlStorySummary {
  html: string
}

/** A published story as the home page and /stories archive list it. */
export interface PublishedHtmlStory extends HtmlStorySummary {
  /** The page's declared palette (<meta name="vizmaya:theme">), when complete. */
  theme: ThemeColors | null
}

export interface HtmlStoryVersion {
  id: number
  slug: string
  title: string
  source: string | null
  createdAt: string
}

export interface HtmlStoryInput {
  slug: string
  /** The site to host it on. Omitted: vizmaya-fyi (the column default). */
  app?: HtmlStoryApp
  html: string
  /** Overrides what the document's own <title> / meta tags say. */
  title?: string | null
  description?: string | null
  ogImageUrl?: string | null
  /** Omitted: a new story is a draft, an existing one keeps its status. */
  status?: HtmlStoryStatus
  /** Who posted it: 'admin', 'api', 'mcp', or a free-form agent name. */
  source: string
  /** Aura scene slug; null clears it. Omitted: an existing story keeps its aura. */
  aura?: string | null
  /** The story's category; null clears it. Omitted: an existing story keeps its category. */
  category?: StoryCategoryId | null
  /**
   * The admin user posting it. Recorded as the story's owner when the save
   * creates it (an existing story keeps its owner), and on the version row.
   */
  actorId?: string | null
}

const BASE_COLUMNS =
  'slug, app_slug, title, description, og_image_url, status, source, published_at, updated_at, created_at'
const SUMMARY_COLUMNS = `${BASE_COLUMNS}, aura, format, category, share_image_url`
/** Admin and publish reads also carry the owner; the public reads have no use for it. */
const ADMIN_COLUMNS = `${SUMMARY_COLUMNS}, created_by`
const CATEGORY_MIGRATION_HINT = 'Setting a category needs migration 105_html_stories_category.sql applied'
const AURA_MIGRATION_HINT = 'Setting an aura needs migration 087_html_stories_aura.sql applied'
/**
 * Columns later migrations added, newest first: a database that predates one
 * is read and written without it (created_by: 109, share_image_url: 107,
 * category: 105, format: 089, aura: 087, theme_meta: 086),
 * so the code can ship before the migrations do.
 */
const LATER_COLUMNS = ['created_by', 'share_image_url', 'category', 'format', 'aura', 'theme_meta'] as const

export function hasServiceEnv(): boolean {
  return !!(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY)
}

function mapSummary(r: any): HtmlStorySummary {
  return {
    slug: r.slug,
    app: (r.app_slug as HtmlStoryApp | undefined) ?? DEFAULT_HTML_STORY_APP,
    title: r.title,
    description: r.description ?? null,
    ogImageUrl: r.og_image_url ?? null,
    status: r.status,
    source: r.source ?? null,
    publishedAt: r.published_at ?? null,
    updatedAt: r.updated_at,
    createdAt: r.created_at,
    aura: r.aura ?? null,
    format: isHtmlStoryFormat(r.format) ? r.format : DEFAULT_HTML_STORY_FORMAT,
    category: isStoryCategory(r.category) ? r.category : null,
    shareImageUrl: r.share_image_url ?? null,
    createdBy: r.created_by ?? null,
  }
}

function mapStory(r: any): HtmlStory {
  return { ...mapSummary(r), html: r.html }
}

/** PostgREST's missing-column errors: 42703 on select, PGRST204 on write. */
function isMissingColumn(error: { code?: string } | null): boolean {
  return error?.code === '42703' || error?.code === 'PGRST204'
}

/** A column list without one of LATER_COLUMNS. */
function withoutColumn(columns: string, column: string): string {
  return columns
    .split(',')
    .map((c) => c.trim())
    .filter((c) => c !== column)
    .join(', ')
}

/**
 * Run a select with the current columns, and again without each of
 * LATER_COLUMNS in turn while the database says one is missing.
 */
async function selectCompat<T>(
  run: (columns: string) => PromiseLike<{ data: T; error: { code?: string; message: string } | null }>,
  columns: string,
): Promise<{ data: T; error: { code?: string; message: string } | null }> {
  let res = await run(columns)
  let cols = columns
  for (const column of LATER_COLUMNS) {
    if (!isMissingColumn(res.error)) break
    if (!cols.split(',').some((c) => c.trim() === column)) continue
    cols = withoutColumn(cols, column)
    res = await run(cols)
  }
  return res
}

// --- Public read ---

/** The published page for /s/<slug> on one app, or null (unknown, another app's, draft, or archived). */
export async function getPublishedHtmlStory(
  slug: string,
  app: HtmlStoryApp = DEFAULT_HTML_STORY_APP,
): Promise<HtmlStory | null> {
  if (!hasServiceEnv()) return null
  const { data, error } = await selectCompat(
    (cols) =>
      createServiceClient()
        .from('html_stories')
        .select(cols)
        .eq('slug', slug)
        .eq('app_slug', app)
        .eq('status', 'published')
        .maybeSingle(),
    `${SUMMARY_COLUMNS}, html`,
  )
  if (error) throw new Error(`getPublishedHtmlStory ${slug}: ${error.message}`)
  return data ? mapStory(data) : null
}

/** Every published story on one app, newest first, for its home grid / archive / editorial tab. */
export async function listPublishedHtmlStories(
  app: HtmlStoryApp = DEFAULT_HTML_STORY_APP,
): Promise<PublishedHtmlStory[]> {
  if (!hasServiceEnv()) return []
  const query = (columns: string) =>
    createServiceClient()
      .from('html_stories')
      .select(columns)
      .eq('app_slug', app)
      .eq('status', 'published')
      .order('published_at', { ascending: false, nullsFirst: false })
  // Before migration 086 the cards just go untinted; before 087, aura-less.
  const { data, error } = await selectCompat(query, `${SUMMARY_COLUMNS}, theme_meta`)
  if (error) throw new Error(`listPublishedHtmlStories: ${error.message}`)
  return (data ?? []).map((r: any) => ({
    ...mapSummary(r),
    theme: r.theme_meta ? parseThemeMetaContent(r.theme_meta) : null,
  }))
}

// --- Admin / publish (service role; include drafts) ---

export async function listHtmlStoriesForAdmin(
  app: HtmlStoryApp = DEFAULT_HTML_STORY_APP,
): Promise<HtmlStorySummary[]> {
  const { data, error } = await selectCompat(
    (cols) =>
      createServiceClient()
        .from('html_stories')
        .select(cols)
        .eq('app_slug', app)
        .order('updated_at', { ascending: false }),
    ADMIN_COLUMNS,
  )
  if (error) throw new Error(`listHtmlStoriesForAdmin: ${error.message}`)
  return (data ?? []).map(mapSummary)
}

export async function getHtmlStoryForAdmin(
  slug: string,
  app: HtmlStoryApp = DEFAULT_HTML_STORY_APP,
): Promise<HtmlStory | null> {
  const { data, error } = await selectCompat(
    (cols) =>
      createServiceClient().from('html_stories').select(cols).eq('slug', slug).eq('app_slug', app).maybeSingle(),
    `${ADMIN_COLUMNS}, html`,
  )
  if (error) throw new Error(`getHtmlStoryForAdmin ${slug}: ${error.message}`)
  return data ? mapStory(data) : null
}

/** The error a save gets when the slug is already another app's story. */
export class HtmlStorySlugTakenError extends Error {
  constructor(
    public readonly slug: string,
    public readonly ownerApp: HtmlStoryApp,
  ) {
    super(`slug "${slug}" is already a ${ownerApp} story; pick another slug`)
    this.name = 'HtmlStorySlugTakenError'
  }
}

/**
 * Create or replace a story's HTML. Title/description/og:image come from the
 * explicit input first, then from the new document's own tags, then from the
 * previous row. A version row is appended whenever the HTML changes.
 *
 * Throws {@link HtmlStorySlugTakenError} when the slug belongs to a different
 * app: slugs are global (the primary key), and a re-post must never move a
 * story from one site to another.
 */
export async function saveHtmlStory(
  input: HtmlStoryInput,
): Promise<{ story: HtmlStorySummary; created: boolean }> {
  const sb = createServiceClient()
  const app = input.app ?? DEFAULT_HTML_STORY_APP
  const { data: existing, error: readErr } = await sb
    .from('html_stories')
    .select('slug, app_slug, title, description, og_image_url, status, published_at, html')
    .eq('slug', input.slug)
    .maybeSingle()
  if (readErr) throw new Error(`saveHtmlStory ${input.slug}: ${readErr.message}`)
  const ownerApp = ((existing?.app_slug as HtmlStoryApp | null | undefined) ?? DEFAULT_HTML_STORY_APP)
  if (existing && ownerApp !== app) throw new HtmlStorySlugTakenError(input.slug, ownerApp)

  const meta = extractHtmlMeta(input.html)
  const theme = extractThemeMeta(input.html)
  const format = extractFormatMeta(input.html)
  const status: HtmlStoryStatus = input.status ?? existing?.status ?? 'draft'
  const now = new Date().toISOString()
  const row = {
    slug: input.slug,
    app_slug: app,
    title: input.title?.trim() || meta.title || existing?.title || input.slug,
    description: input.description?.trim() || meta.description || existing?.description || null,
    og_image_url: input.ogImageUrl?.trim() || meta.ogImageUrl || existing?.og_image_url || null,
    html: input.html,
    // Kept beside the document so listings can tint cards and badge the
    // format without reading it.
    theme_meta: theme ? themeMetaContent(theme) : null,
    format,
    status,
    source: input.source,
    // Omitted from the upsert when not given, so a re-post keeps the aura.
    ...(input.aura !== undefined ? { aura: input.aura } : {}),
    ...(input.category !== undefined ? { category: input.category } : {}),
    // Ownership is set once, by whoever creates the story.
    ...(!existing && input.actorId ? { created_by: input.actorId } : {}),
    published_at: existing?.published_at ?? (status === 'published' ? now : null),
    updated_at: now,
  }

  const upsert = (r: Record<string, unknown>, cols: string) =>
    sb.from('html_stories').upsert(r, { onConflict: 'slug' }).select(cols).single()
  let write: Record<string, unknown> = row
  let cols = ADMIN_COLUMNS
  let { data, error } = await upsert(write, cols)
  // Before migration 109 (owner), 107 (share image; read only), 105 (category), 089 (format; its
  // backfill picks it up), 087 (aura) or 086 (palette; likewise): drop the newest
  // column and try again.
  for (const column of LATER_COLUMNS) {
    if (!isMissingColumn(error)) break
    if (!cols.split(',').some((c) => c.trim() === column) && !(column in write)) continue
    if (column === 'category' && input.category != null) throw new Error(`${CATEGORY_MIGRATION_HINT} (${input.slug})`)
    if (column === 'aura' && input.aura != null) throw new Error(`${AURA_MIGRATION_HINT} (${input.slug})`)
    const { [column]: _dropped, ...rest } = write
    write = rest
    cols = withoutColumn(cols, column)
    ;({ data, error } = await upsert(write, cols))
  }
  if (error) throw new Error(`saveHtmlStory ${input.slug}: ${error.message}`)

  if (!existing || existing.html !== input.html) {
    const version: Record<string, unknown> = { slug: input.slug, title: row.title, html: input.html, source: input.source }
    let { error: vErr } = await sb
      .from('html_story_versions')
      .insert(input.actorId ? { ...version, created_by: input.actorId } : version)
    // Before migration 109 the version row has no author column.
    if (input.actorId && isMissingColumn(vErr)) ({ error: vErr } = await sb.from('html_story_versions').insert(version))
    if (vErr) throw new Error(`saveHtmlStory ${input.slug} (version): ${vErr.message}`)
  }

  return { story: mapSummary(data), created: !existing }
}

/** Change status / metadata without touching the HTML. */
export async function updateHtmlStoryMeta(
  slug: string,
  patch: {
    title?: string
    description?: string | null
    ogImageUrl?: string | null
    status?: HtmlStoryStatus
    aura?: string | null
    category?: StoryCategoryId | null
  },
  app: HtmlStoryApp = DEFAULT_HTML_STORY_APP,
): Promise<HtmlStorySummary | null> {
  const sb = createServiceClient()
  const update: Record<string, unknown> = { updated_at: new Date().toISOString() }
  if (patch.title !== undefined) update.title = patch.title
  if (patch.description !== undefined) update.description = patch.description
  if (patch.ogImageUrl !== undefined) update.og_image_url = patch.ogImageUrl
  if (patch.status !== undefined) {
    update.status = patch.status
    if (patch.status === 'published') {
      const { data: cur } = await sb
        .from('html_stories')
        .select('published_at')
        .eq('slug', slug)
        .eq('app_slug', app)
        .maybeSingle()
      if (cur && !cur.published_at) update.published_at = update.updated_at
    }
  }
  if (patch.aura !== undefined) update.aura = patch.aura
  if (patch.category !== undefined) update.category = patch.category
  const run = (cols: string) =>
    sb.from('html_stories').update(update).eq('slug', slug).eq('app_slug', app).select(cols).maybeSingle()
  let cols = ADMIN_COLUMNS
  let { data, error } = await run(cols)
  // Before a later migration: drop the newest column from the read and try again.
  for (const column of LATER_COLUMNS) {
    if (!isMissingColumn(error)) break
    if (!cols.split(',').some((c) => c.trim() === column)) continue
    if (column === 'category' && patch.category !== undefined) throw new Error(`${CATEGORY_MIGRATION_HINT} (${slug})`)
    if (column === 'aura' && patch.aura !== undefined) throw new Error(`${AURA_MIGRATION_HINT} (${slug})`)
    cols = withoutColumn(cols, column)
    ;({ data, error } = await run(cols))
  }
  if (error) throw new Error(`updateHtmlStoryMeta ${slug}: ${error.message}`)
  return data ? mapSummary(data) : null
}

export async function deleteHtmlStory(slug: string, app: HtmlStoryApp = DEFAULT_HTML_STORY_APP): Promise<void> {
  const { error } = await createServiceClient().from('html_stories').delete().eq('slug', slug).eq('app_slug', app)
  if (error) throw new Error(`deleteHtmlStory ${slug}: ${error.message}`)
}

/** Which app owns a slug, or null when no story has it. */
export async function getHtmlStoryApp(slug: string): Promise<HtmlStoryApp | null> {
  const { data, error } = await createServiceClient()
    .from('html_stories')
    .select('app_slug')
    .eq('slug', slug)
    .maybeSingle()
  if (error) throw new Error(`getHtmlStoryApp ${slug}: ${error.message}`)
  if (!data) return null
  return (data.app_slug as HtmlStoryApp | null) ?? DEFAULT_HTML_STORY_APP
}

/**
 * A story's version history. Versions hang off the slug, which is global, so
 * pass `app` to get [] for a slug another app owns (the admin routes do).
 */
export async function listHtmlStoryVersions(
  slug: string,
  limit = 50,
  app?: HtmlStoryApp,
): Promise<HtmlStoryVersion[]> {
  if (app && (await getHtmlStoryApp(slug)) !== app) return []
  const { data, error } = await createServiceClient()
    .from('html_story_versions')
    .select('id, slug, title, source, created_at')
    .eq('slug', slug)
    .order('created_at', { ascending: false })
    .limit(limit)
  if (error) throw new Error(`listHtmlStoryVersions ${slug}: ${error.message}`)
  return (data ?? []).map((r: any) => ({
    id: r.id,
    slug: r.slug,
    title: r.title,
    source: r.source ?? null,
    createdAt: r.created_at,
  }))
}

export async function getHtmlStoryVersionHtml(
  slug: string,
  id: number,
  app?: HtmlStoryApp,
): Promise<string | null> {
  if (app && (await getHtmlStoryApp(slug)) !== app) return null
  const { data, error } = await createServiceClient()
    .from('html_story_versions')
    .select('html')
    .eq('slug', slug)
    .eq('id', id)
    .maybeSingle()
  if (error) throw new Error(`getHtmlStoryVersionHtml ${slug}#${id}: ${error.message}`)
  return (data?.html as string | undefined) ?? null
}
