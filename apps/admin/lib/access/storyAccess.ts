/**
 * The per-story checks admin's story routes make, on top of the route policy
 * (./routePolicy.ts, which only decides who may reach a route). Each gate
 * returns what the handler needs, or the response to send back:
 *
 *   const gate = await gateHtmlStory(app, slug, 'edit')
 *   if (gate instanceof NextResponse) return gate
 *
 * Roles and the matrix: @vismay/content-source/accessRoles.
 */

import { NextResponse } from 'next/server'
import { getStoryOwnership, htmlStorySaveCheck, type StoryOwnership } from '@vismay/content-source/access'
import {
  canStory,
  roleFor,
  storyDenial,
  storyViewReach,
  type AccessRole,
  type StoryAction,
  type StoryReach,
} from '@vismay/content-source/accessRoles'
import { getAdminUser, type AdminUser } from '@/lib/adminAuth'
import { canAccessStory } from './routePolicy'

export function unauthorized(): NextResponse {
  return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
}

export function forbidden(message: string): NextResponse {
  return NextResponse.json({ error: `forbidden: ${message}` }, { status: 403 })
}

/** The signed-in member, or a 401. */
export async function gateUser(): Promise<AdminUser | NextResponse> {
  return (await getAdminUser()) ?? unauthorized()
}

/** The member and their role in `app`, or a 401 / 403 when they have none. */
export async function gateApp(app: string): Promise<{ user: AdminUser; role: AccessRole } | NextResponse> {
  const user = await getAdminUser()
  if (!user) return unauthorized()
  const role = roleFor(user.memberships, app)
  if (!role) return forbidden(`you have no access to ${app}`)
  return { user, role }
}

/** Admins of `app` only. */
export async function gateAppAdmin(app: string): Promise<{ user: AdminUser } | NextResponse> {
  const gate = await gateApp(app)
  if (gate instanceof NextResponse) return gate
  if (gate.role !== 'admin') return forbidden(`only ${app} admins can do this`)
  return { user: gate.user }
}

/**
 * Listing an app's stories: whose the caller may see. `'own'` means the route
 * must filter to `created_by === user.id`.
 */
export async function gateStoryList(app: string): Promise<{ user: AdminUser; reach: Exclude<StoryReach, false> } | NextResponse> {
  const gate = await gateApp(app)
  if (gate instanceof NextResponse) return gate
  const reach = storyViewReach(gate.role)
  if (!reach) return forbidden(storyDenial(gate.role, 'view'))
  return { user: gate.user, reach }
}

/** HTML stories written before app scoping carry no app_slug: they are vizmaya's. */
const DEFAULT_HTML_APP = 'vizmaya-fyi'

/**
 * An action on an existing HTML story in `app`. 404 when the app has no such
 * story (another app's story with the same slug included).
 */
export async function gateHtmlStory(
  app: string,
  slug: string,
  action: Exclude<StoryAction, 'create'>,
): Promise<{ user: AdminUser; story: StoryOwnership } | NextResponse> {
  const gate = await gateApp(app)
  if (gate instanceof NextResponse) return gate
  const story = await getStoryOwnership('html_stories', slug)
  if (!story || (story.appSlug ?? DEFAULT_HTML_APP) !== app) {
    return NextResponse.json({ error: 'not found' }, { status: 404 })
  }
  const isOwner = !!gate.user.id && story.createdBy === gate.user.id
  if (!canStory(gate.role, action, isOwner)) {
    // A story the caller may not even see reads as missing.
    if (!canStory(gate.role, 'view', isOwner)) return NextResponse.json({ error: 'not found' }, { status: 404 })
    return forbidden(storyDenial(gate.role, action))
  }
  return { user: gate.user, story }
}

/**
 * Saving an HTML story's document: creates it or replaces an existing one
 * (the rule is `htmlStorySaveCheck`, shared with the token-gated publish API).
 * `status` is the status the save asks for, if any. `actorId` is the user to
 * record on the save: the story's owner when it creates one.
 */
export async function gateHtmlStorySave(
  app: string,
  slug: string,
  status: string | undefined,
): Promise<{ user: AdminUser; created: boolean; actorId: string | null } | NextResponse> {
  const gate = await gateApp(app)
  if (gate instanceof NextResponse) return gate
  const { user, role } = gate
  const check = await htmlStorySaveCheck({ role, userId: user.id, app, slug, status })
  if (check.denial) return forbidden(check.denial)
  return { user, created: check.created, actorId: user.id }
}

/**
 * An action on a viz-engine story (the `stories` table), beyond the view/edit
 * the route policy already checked from the path. Null story: there is none.
 */
export async function gateVizStory(
  slug: string,
  action: 'view' | 'edit' | 'publish' | 'delete',
): Promise<{ user: AdminUser; story: StoryOwnership | null } | NextResponse> {
  const user = await getAdminUser()
  if (!user) return unauthorized()
  const story = await getStoryOwnership('stories', slug)
  if (!story) return { user, story: null }
  if (!canAccessStory(user, story, action)) {
    const role = story.appSlug ? roleFor(user.memberships, story.appSlug) : null
    return forbidden(story.appSlug ? storyDenial(role, action) : 'only its creator or a super admin can change an unassigned story')
  }
  return { user, story }
}
