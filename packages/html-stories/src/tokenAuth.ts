/**
 * Who is calling a token-gated HTML stories endpoint (publish, assets, the
 * context briefs, the randomizer). Two kinds of bearer token are accepted:
 *
 *   - the deployment's shared `HTML_STORIES_TOKEN`: full rights on this site,
 *     no identity. What the MCP sign-in and the cron jobs use.
 *   - a personal token (`vmy_pat_…`, minted on admin's Access page): acts as
 *     its owner, with the role they hold in this app right now
 *     (@vismay/content-source/accessRoles). A publisher's token can only touch
 *     their own stories; an editor's cannot create or publish.
 *
 * Personal tokens are one per person, not per site: the same token works on
 * every site its owner has a role in, because all the sites read the same
 * admin_memberships / admin_api_tokens tables (migration 109).
 *
 * Server only.
 */

import { timingSafeEqual } from 'node:crypto'
import { htmlStorySaveCheck, isApiToken, resolveApiToken } from '@vismay/content-source/access'
import { roleFor, type AccessRole } from '@vismay/content-source/accessRoles'
import type { HtmlStoryApp } from './apps'

/** Each deployment's own shared token; set it on that app's Vercel project. */
export const HTML_STORIES_TOKEN_ENV = 'HTML_STORIES_TOKEN'

export type StoryCaller =
  | { kind: 'deployment' }
  | { kind: 'user'; userId: string; role: AccessRole; tokenName: string }

export type StoryAuth = { caller: StoryCaller } | { error: string; status: 401 | 403 | 503 }

function bearerOf(req: Request): string {
  return req.headers.get('authorization')?.replace(/^Bearer\s+/i, '').trim() ?? ''
}

/** Constant-time check of a bearer against the deployment's shared token. False when it is unset. */
function isDeploymentToken(got: string): boolean {
  const expected = process.env[HTML_STORIES_TOKEN_ENV]
  if (!expected) return false
  const a = Buffer.from(got)
  const b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}

/**
 * Identify the caller of a token-gated endpoint on `app`. `what` names the
 * endpoint for the "not configured" message.
 */
export async function authenticateStoryRequest(req: Request, app: HtmlStoryApp, what = 'this endpoint'): Promise<StoryAuth> {
  const got = bearerOf(req)
  if (isApiToken(got)) {
    let identity
    try {
      identity = await resolveApiToken(got)
    } catch (e) {
      return { error: `token lookup failed: ${e instanceof Error ? e.message : String(e)}`, status: 503 }
    }
    if (!identity) return { error: 'unauthorized: unknown or revoked token', status: 401 }
    const role = roleFor(identity.memberships, app)
    if (!role) return { error: `forbidden: this token's owner has no role on ${app}`, status: 403 }
    return { caller: { kind: 'user', userId: identity.userId, role, tokenName: identity.tokenName } }
  }
  if (!process.env[HTML_STORIES_TOKEN_ENV]) {
    return { error: `${what} is not configured (${HTML_STORIES_TOKEN_ENV} unset)`, status: 503 }
  }
  return isDeploymentToken(got) ? { caller: { kind: 'deployment' } } : { error: 'unauthorized', status: 401 }
}

/**
 * Why `caller` may not save the story at `slug` (creating it, or replacing it,
 * with `status` if the save asks for one), or null when they may. A deployment
 * token may always.
 */
export async function storySaveDenial(
  caller: StoryCaller,
  app: HtmlStoryApp,
  slug: string,
  status?: string,
): Promise<string | null> {
  if (caller.kind === 'deployment') return null
  const { denial } = await htmlStorySaveCheck({ role: caller.role, userId: caller.userId, app, slug, status })
  return denial ? `forbidden: ${denial}` : null
}

/** The user to record on a save: null for a deployment token. */
export function actorOf(caller: StoryCaller): string | null {
  return caller.kind === 'user' ? caller.userId : null
}
