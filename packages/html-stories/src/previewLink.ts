/**
 * Draft preview links: a way to look at a story before it is public.
 *
 * `/s/<slug>` serves published stories only, so the URL a draft save returns
 * is a 404 until someone publishes it. An agent that saves a draft and hands
 * that URL to a person hands them a dead link. A preview link is the same
 * URL plus `?draft=<token>`: an expiring HMAC over the app, the slug and the
 * expiry. No login, no table: whoever holds the link sees the story's current
 * HTML (re-posts included) until it expires, served private, uncached and
 * noindexed (./serve).
 *
 * The key is `HTML_STORIES_PREVIEW_SECRET` when set, otherwise derived from
 * the deployment's `HTML_STORIES_TOKEN`; each site signs and checks its own
 * links. Rotating either secret voids every outstanding link.
 *
 * Server only.
 */

import { createHmac, timingSafeEqual } from 'node:crypto'
import type { HtmlStoryApp } from './apps'

export const HTML_STORIES_PREVIEW_SECRET_ENV = 'HTML_STORIES_PREVIEW_SECRET'
/** ./tokenAuth's HTML_STORIES_TOKEN_ENV, spelled out so /s/<slug> doesn't load the access layer. */
const HTML_STORIES_TOKEN_ENV = 'HTML_STORIES_TOKEN'

/** The query parameter that carries the token on `/s/<slug>`. */
export const PREVIEW_PARAM = 'draft'

export const DEFAULT_PREVIEW_TTL_SECONDS = 7 * 24 * 60 * 60
export const MAX_PREVIEW_TTL_SECONDS = 30 * 24 * 60 * 60

function previewKey(): string | null {
  const own = process.env[HTML_STORIES_PREVIEW_SECRET_ENV]
  if (own) return own
  const shared = process.env[HTML_STORIES_TOKEN_ENV]
  // A key of its own, so a preview token never doubles as anything signed with the shared token.
  return shared ? createHmac('sha256', shared).update('html-stories:preview-key:v1').digest('base64url') : null
}

function mac(key: string, app: HtmlStoryApp, slug: string, exp: number): string {
  return createHmac('sha256', key).update(`preview:v1:${app}:${slug}:${exp}`).digest('base64url')
}

export interface PreviewLink {
  url: string
  token: string
  expiresAt: string
}

/**
 * A preview link for `slug` on `app` at `origin`, or null when this
 * deployment has no key to sign with.
 */
export function signHtmlStoryPreview(
  origin: string,
  app: HtmlStoryApp,
  slug: string,
  { ttlSeconds = DEFAULT_PREVIEW_TTL_SECONDS, now = Date.now() }: { ttlSeconds?: number; now?: number } = {},
): PreviewLink | null {
  const key = previewKey()
  if (!key) return null
  const ttl = Math.min(Math.max(Math.floor(ttlSeconds), 60), MAX_PREVIEW_TTL_SECONDS)
  const exp = Math.floor(now / 1000) + ttl
  const token = `${exp}.${mac(key, app, slug, exp)}`
  const url = new URL(`/s/${slug}`, origin)
  url.searchParams.set(PREVIEW_PARAM, token)
  return { url: url.toString(), token, expiresAt: new Date(exp * 1000).toISOString() }
}

/** Whether `token` is a live preview token for `slug` on `app`. */
export function verifyHtmlStoryPreview(
  token: string | null | undefined,
  app: HtmlStoryApp,
  slug: string,
  now = Date.now(),
): boolean {
  if (!token) return false
  const m = /^(\d{9,11})\.([A-Za-z0-9_-]{43})$/.exec(token)
  if (!m) return false
  const exp = Number(m[1])
  if (exp * 1000 <= now) return false
  const key = previewKey()
  if (!key) return false
  const a = Buffer.from(m[2])
  const b = Buffer.from(mac(key, app, slug, exp))
  return a.length === b.length && timingSafeEqual(a, b)
}

/** The preview token on a request to `/s/<slug>`, if any. */
export function previewTokenOf(req: Request): string | null {
  return new URL(req.url).searchParams.get(PREVIEW_PARAM)
}

/**
 * A small fixed badge so nobody mistakes a draft preview for the live page.
 * Inserted after <body>, outside the author's layout.
 */
export function withDraftBadge(html: string, status: string): string {
  const label = status === 'published' ? 'Preview link · this story is live' : 'Draft preview · not published'
  const badge =
    `<div role="note" style="position:fixed;left:12px;bottom:12px;z-index:2147483647;` +
    `padding:6px 10px;border-radius:999px;background:#111;color:#fff;font:600 12px/1.2 -apple-system,'Segoe UI',sans-serif;` +
    `box-shadow:0 2px 8px rgba(0,0,0,.35);pointer-events:none;opacity:.92">${label}</div>`
  const m = /<body\b[^>]*>/i.exec(html)
  if (!m) return badge + html
  const at = m.index + m[0].length
  return html.slice(0, at) + badge + html.slice(at)
}
