/**
 * The token-gated publish endpoint for agent-authored HTML stories (see the
 * brief in ./brief.ts), shared by every site that hosts them: the route
 * handler in each app is one line, and the contract is identical everywhere.
 * Any agent that can make an HTTP request posts here with
 * `Authorization: Bearer $HTML_STORIES_TOKEN`; the admin tab writes through its
 * own session-gated route instead.
 *
 * The bearer is either the deployment's shared token (full rights, no
 * identity) or a personal token from admin's Access page, which acts as its
 * owner (./tokenAuth): a publisher's token creates stories and edits or
 * publishes only their own, an editor's edits existing stories and cannot
 * create or publish. A refused save answers 403 with the reason.
 *
 * Two body shapes:
 *   - `Content-Type: text/html` — the document itself; options in the query
 *     string (`slug`, `publish=1` or `status`, `title`, `description`, `aura`,
 *     `category`, `source`).
 *   - `Content-Type: application/json` — `{ slug, html, status?, publish?,
 *     title?, description?, ogImageUrl?, aura?, category?, source? }`.
 *
 * `aura` is an aura.promad.design scene slug (or scene URL) laid behind the
 * page and on its listing card. Omitted, a re-post keeps the story's aura.
 *
 * `category` files the story under one subject area (./categories), which is
 * how the vizmaya.fyi home page groups stories. Omitted, a re-post keeps the
 * story's category; a vizmaya story left without one gets a warning.
 *
 * `spin` (query) or `spinId` (JSON) ties the page to a randomizer spin
 * (@vismay/randomizer): the spin records the story's slug, and moves to
 * `published` when the story goes public. A spin publishes only to the site
 * its randomizer writes for (vizmaya for Desk, Atlas and Epics; footshorts
 * for the Football Desk; viznba for the NBA Desk). Atlas and Epics spins are gated on an approved
 * hero insight, so a publish request for one that isn't approved yet saves a
 * draft (with a warning) instead.
 *
 * On travel, the page must name its trip (`<meta name="travel:trip">`) and the
 * slug must sit under the trip's: the trip's password is the page's gate.
 *
 * Publishing does not voice the story: section audio (./audio) is started by
 * hand from admin's editor. It does queue the story's link-preview card
 * (./shareImage: a screenshot of the page beside its title and description),
 * which becomes its og:image a minute or two later; `shareImage` in the
 * response says whether it was queued.
 *
 * Without a slug, one is derived from the document's <title>. The response
 * carries lint `warnings` so the agent can fix and re-post to the same slug.
 *
 * `url` is the public page, which serves published stories only. A save that
 * leaves the story unpublished also returns `previewUrl` (./previewLink): the
 * same page behind an expiring token, viewable by anyone holding the link,
 * which is the one to hand a person who should look at the draft.
 * `previewTtl` (seconds, JSON or query) sets how long it lasts; default 7 days.
 * GET /api/html-stories/preview?slug= mints a fresh one for an existing story
 * ({@link handleHtmlStoryPreviewLink}).
 *
 * Server only.
 */

import { STORY_CATEGORY_IDS, parseStoryCategory, type StoryCategoryId } from './categories'
import { getSpin, isSpinId, linkSpinStory, spinAllowsPublish } from '@vismay/randomizer/spins'
import { RANDOMIZER_META, type SpinRecord } from '@vismay/randomizer/types'
import type { HtmlStoryApp } from './apps'
import { HtmlStorySlugTakenError, getHtmlStoryForAdmin, saveHtmlStory } from './htmlStories'
import { queueHtmlStoryShareImage, type QueueShareImageResult } from './shareImage'
import { signHtmlStoryPreview, type PreviewLink } from './previewLink'
import {
  HTML_STORY_STATUSES,
  expiringUrlReason,
  extractHtmlMeta,
  isSafeSlug,
  lintHtml,
  parseAuraSlug,
  slugify,
  type HtmlStoryStatus,
} from './meta'

import { actorOf, authenticateStoryRequest, storySaveDenial } from './tokenAuth'

export { HTML_STORIES_TOKEN_ENV } from './tokenAuth'

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  })
}

interface PublishRequest {
  slug?: string
  html: string
  status?: HtmlStoryStatus
  title?: string
  description?: string
  ogImageUrl?: string
  aura?: string
  category?: StoryCategoryId
  source?: string
  spinId?: string
  previewTtl?: number
}

async function readBody(req: Request): Promise<PublishRequest | { error: string }> {
  const q = new URL(req.url).searchParams
  const type = req.headers.get('content-type') ?? ''
  let body: Record<string, unknown>
  if (type.includes('application/json')) {
    const parsed = await req.json().catch(() => null)
    if (!parsed || typeof parsed !== 'object') return { error: 'expected a JSON object' }
    body = parsed as Record<string, unknown>
  } else {
    body = { html: await req.text() }
  }

  const pick = (key: string): string | undefined => {
    const v = body[key] ?? q.get(key)
    return typeof v === 'string' && v.trim() !== '' ? v.trim() : undefined
  }
  const html = body.html
  if (typeof html !== 'string') return { error: 'html is required' }

  const publish = body.publish ?? q.get('publish')
  const statusRaw = pick('status') ?? (publish === true || publish === '1' || publish === 'true' ? 'published' : undefined)
  if (statusRaw && !HTML_STORY_STATUSES.includes(statusRaw as HtmlStoryStatus)) {
    return { error: `status must be one of ${HTML_STORY_STATUSES.join(', ')}` }
  }

  const auraRaw = pick('aura')
  const aura = auraRaw ? parseAuraSlug(auraRaw) : undefined
  if (auraRaw && !aura) return { error: 'aura must be an aura scene slug or an aura.promad.design scene URL' }

  const categoryRaw = pick('category')
  const category = categoryRaw ? parseStoryCategory(categoryRaw) : undefined
  if (categoryRaw && !category) return { error: `category must be one of ${STORY_CATEGORY_IDS.join(', ')}` }

  return {
    html,
    aura: aura ?? undefined,
    category: category ?? undefined,
    slug: pick('slug'),
    status: statusRaw as HtmlStoryStatus | undefined,
    title: pick('title'),
    description: pick('description'),
    ogImageUrl: pick('ogImageUrl'),
    source: pick('source'),
    spinId: pick('spinId') ?? pick('spin'),
    previewTtl: parseTtl(body.previewTtl ?? q.get('previewTtl')),
  }
}

function parseTtl(v: unknown): number | undefined {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN
  return Number.isFinite(n) && n > 0 ? n : undefined
}

function previewFields(link: PreviewLink | null): { previewUrl?: string; previewExpiresAt?: string } {
  return link ? { previewUrl: link.url, previewExpiresAt: link.expiresAt } : {}
}

/** POST /api/html-stories for one app. */
export async function handleHtmlStoryPublish(req: Request, app: HtmlStoryApp): Promise<Response> {
  const auth = await authenticateStoryRequest(req, app, 'publishing')
  if ('error' in auth) return json({ error: auth.error }, auth.status)
  const { caller } = auth

  const parsed = await readBody(req)
  if ('error' in parsed) return json({ error: parsed.error }, 400)

  const slug = parsed.slug ?? slugify(parsed.title ?? extractHtmlMeta(parsed.html).title ?? '')
  if (!slug || !isSafeSlug(slug)) {
    return json({ error: 'slug must be lowercase letters, digits and single hyphens (max 80 chars)', slug }, 400)
  }

  // Travel checks the page's trip tag against the slug (the page's gate).
  const lint = lintHtml(parsed.html, { app, slug })
  if (lint.errors.length) return json({ error: lint.errors.join(' '), ...lint }, 400)
  const ogExpiry = parsed.ogImageUrl ? expiringUrlReason(parsed.ogImageUrl) : null
  if (ogExpiry) {
    return json({ error: `ogImageUrl is ${ogExpiry} and will stop working: host it through the assets endpoint and pass the URL it returns.` }, 400)
  }

  const warnings = [...lint.warnings]
  let spin: SpinRecord | null = null
  let status = parsed.status
  if (parsed.spinId) {
    if (!isSpinId(parsed.spinId)) return json({ error: 'spinId must be a spin id' }, 400)
    try {
      spin = await getSpin(parsed.spinId)
    } catch (e) {
      return json({ error: `spin lookup failed: ${e instanceof Error ? e.message : String(e)}` }, 502)
    }
    if (!spin) return json({ error: `no spin ${parsed.spinId}` }, 404)
    if (RANDOMIZER_META[spin.randomizer].app !== app) {
      return json({ error: `spin ${spin.id} is a ${RANDOMIZER_META[spin.randomizer].name} spin; publish it to ${RANDOMIZER_META[spin.randomizer].app}` }, 400)
    }
    if (spin.status === 'rejected') return json({ error: `spin ${spin.id} was rejected at re-spin` }, 409)
    if (status === 'published' && !spinAllowsPublish(spin)) {
      status = 'draft'
      warnings.push(
        `Spin ${spin.id}'s hero insight is not approved yet, so this saved as a draft. It can go public once the insight is approved in admin.`,
      )
    }
    if (/\u2014|&mdash;|&#8212;|&#x2014;/i.test(parsed.html)) {
      warnings.push('The page contains em dashes. The randomizer playbook bans them in generated text: rewrite those sentences.')
    }
  }

  // A personal token saves as its owner: their role decides whether this
  // slug is theirs to write and whether they may set that status.
  try {
    const denied = await storySaveDenial(caller, app, slug, status)
    if (denied) return json({ error: denied, slug }, 403)
  } catch (e) {
    return json({ error: `access check failed: ${e instanceof Error ? e.message : String(e)}` }, 502)
  }

  try {
    const { story, created } = await saveHtmlStory({
      slug,
      app,
      html: parsed.html,
      actorId: actorOf(caller),
      status,
      title: parsed.title,
      description: parsed.description,
      ogImageUrl: parsed.ogImageUrl,
      aura: parsed.aura,
      category: parsed.category,
      source: parsed.source ? `api:${parsed.source.slice(0, 40)}` : 'api',
    })
    const url = `${new URL(req.url).origin}/s/${story.slug}`
    if (app === 'vizmaya-fyi' && !story.category) {
      warnings.push(
        `No category: the home page files stories by category, so this one appears on the wall only. Re-post with category set to one of ${STORY_CATEGORY_IDS.join(', ')}.`,
      )
    }
    // The link-preview card, rendered from the page as it now stands.
    let shareImage: QueueShareImageResult['mode'] | undefined
    if (story.status === 'published' && app !== 'travel') {
      const queued = await queueHtmlStoryShareImage(story.slug, app)
      shareImage = queued.mode
      if (queued.mode === 'failed') warnings.push(`Saved, but ${queued.reason}.`)
    }
    // The public url 404s until the story is published: give the caller a
    // link a person can open now.
    let preview: PreviewLink | null = null
    if (story.status === 'draft') {
      preview = signHtmlStoryPreview(new URL(req.url).origin, app, story.slug, { ttlSeconds: parsed.previewTtl })
      warnings.push(
        preview
          ? 'Saved as a draft: url only works once the story is published. Share previewUrl to show it before then.'
          : 'Saved as a draft: url only works once the story is published (no preview link: this deployment has no signing key).',
      )
    } else if (story.status === 'archived') {
      warnings.push('This story is archived: url does not serve it.')
    }
    let spinOut: { id: string; status: string } | undefined
    if (spin) {
      try {
        const linked = await linkSpinStory(spin.id, story.slug, story.status === 'published')
        spinOut = { id: linked.id, status: linked.status }
      } catch (e) {
        warnings.push(`Saved, but the spin was not updated: ${e instanceof Error ? e.message : String(e)}`)
      }
    }
    return json(
      {
        ok: true,
        created,
        slug: story.slug,
        status: story.status,
        title: story.title,
        category: story.category,
        url,
        ...previewFields(preview),
        warnings,
        ...(shareImage ? { shareImage } : {}),
        ...(spinOut ? { spin: spinOut } : {}),
      },
      created ? 201 : 200,
    )
  } catch (e) {
    if (e instanceof HtmlStorySlugTakenError) return json({ error: e.message, slug }, 409)
    return json({ error: e instanceof Error ? e.message : 'write failed' }, 500)
  }
}

/**
 * GET /api/html-stories/preview?slug=<slug>[&ttl=<seconds>] for one app: a
 * fresh draft preview link for an existing story, without re-posting it.
 * Same bearer tokens as publishing; a personal token gets links only for
 * stories its owner may edit.
 */
export async function handleHtmlStoryPreviewLink(req: Request, app: HtmlStoryApp): Promise<Response> {
  const auth = await authenticateStoryRequest(req, app, 'preview links')
  if ('error' in auth) return json({ error: auth.error }, auth.status)
  const q = new URL(req.url).searchParams
  const slug = q.get('slug')?.trim() ?? ''
  if (!isSafeSlug(slug)) return json({ error: 'slug must be lowercase letters, digits and single hyphens (max 80 chars)' }, 400)

  let story
  try {
    story = await getHtmlStoryForAdmin(slug, app)
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : 'read failed' }, 500)
  }
  if (!story) return json({ error: `no ${app} story ${slug}`, slug }, 404)
  if (story.status === 'archived') return json({ error: `${slug} is archived`, slug }, 409)

  // Seeing a draft is an editing right: a publisher sees only their own.
  try {
    const denied = await storySaveDenial(auth.caller, app, slug)
    if (denied) return json({ error: denied, slug }, 403)
  } catch (e) {
    return json({ error: `access check failed: ${e instanceof Error ? e.message : String(e)}` }, 502)
  }

  const origin = new URL(req.url).origin
  const link = signHtmlStoryPreview(origin, app, slug, { ttlSeconds: parseTtl(q.get('ttl')) })
  if (!link) return json({ error: 'preview links are not configured on this deployment (no signing key)' }, 503)
  return json({
    ok: true,
    slug,
    status: story.status,
    url: `${origin}/s/${slug}`,
    ...previewFields(link),
  })
}
