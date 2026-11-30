/**
 * Which admin routes a signed-in member may reach. One table for the whole
 * app: the middleware evaluates it for every request, and `isAuthed()`
 * (lib/adminAuth.ts) evaluates it again inside each page and route handler.
 *
 * Default deny. A path is scoped to the app its first segment names, and
 * everything in an app is admin-only unless it is listed here as a story
 * surface. So a new tab or API route is closed to publishers and editors until
 * someone opens it on purpose.
 *
 * The rule says who may reach a route; what they may do there with a given
 * story (their own or not, publish or only edit) is the route's own check,
 * through lib/access/storyAccess.ts. Roles: @vismay/content-source/accessRoles.
 *
 * Pure: no Next or Supabase imports, so it runs in the middleware and in a
 * plain tsx test (routePolicy.test.ts).
 */

import {
  canCreateAnywhere,
  canStory,
  isAnyAdmin,
  roleFor,
  type Memberships,
} from '@vismay/content-source/accessRoles'

/**
 * The request header the middleware stamps with the request's method and path,
 * so server code that has no Request in hand (pages, `isAuthed()`) knows which
 * route it is guarding. The middleware always overwrites it; a request that
 * arrives without it is treated as an unknown route (super admins only).
 */
export const ROUTE_HEADER = 'x-vmy-route'

export function encodeRoute(method: string, pathname: string, search: string): string {
  return `${method.toUpperCase()} ${pathname}${search}`
}

export function decodeRoute(value: string | null | undefined): { method: string; pathname: string; search: URLSearchParams } | null {
  if (!value) return null
  const space = value.indexOf(' ')
  if (space <= 0) return null
  const method = value.slice(0, space)
  const rest = value.slice(space + 1)
  if (!rest.startsWith('/')) return null
  const q = rest.indexOf('?')
  return {
    method,
    pathname: q === -1 ? rest : rest.slice(0, q),
    search: new URLSearchParams(q === -1 ? '' : rest.slice(q + 1)),
  }
}

export type RouteRule =
  /** No membership needed: the landing page and the sign-in routes. */
  | { kind: 'open' }
  /** Any member. The route narrows it (the story lists show a publisher only their own). */
  | { kind: 'member' }
  /** An admin of at least one app: tools shared across apps. */
  | { kind: 'anyAdmin' }
  /** Super admins: people, MCP sign-in, anything unclassified. */
  | { kind: 'super' }
  /** Admins of `app`; with `storyRoles`, its publishers and editors too. */
  | { kind: 'app'; app: string; storyRoles: boolean }
  /** One viz-engine story: its app's role decides, and for a publisher whether it is theirs. */
  | { kind: 'story'; slug: string; action: 'view' | 'edit' }

/** URL segment → app slug, where they differ. */
const APP_ALIASES: Record<string, string> = { vizmaya: 'vizmaya-fyi' }

function appForSegment(segment: string): string {
  return APP_ALIASES[segment] ?? segment
}

/**
 * Every static page segment directly under an app section (`app/vizmaya/*`,
 * `app/[appSlug]/*` and their `(tabbed)` groups). Anything else in that
 * position is a story slug. routePolicy.test.ts reads the app directory and
 * fails when a new one is missing here.
 */
export const APP_SECTION_SEGMENTS = new Set([
  'ai-models',
  'apps',
  'asset-studio',
  'authors',
  'books',
  'compose',
  'cup-fixtures',
  'curious',
  'dc-pipeline',
  'dc-recaps',
  'demos',
  'editions',
  'epics',
  'history',
  'html-stories',
  'match-facts',
  'pipeline',
  'power-rankings',
  'randomizer',
  'recaps',
  'recipes',
  'season-events',
  'share-cards',
  'social',
  'video',
])

/** The section tabs a publisher or editor may open: the story surfaces. */
export const STORY_SECTION_SEGMENTS = new Set(['compose', 'html-stories'])

/** Top-level sections with no stories at all: admins of that app only, index included. */
const ADMIN_ONLY_SECTIONS = new Set(['nashta'])

const SAFE_SEGMENT = /^[a-zA-Z0-9_-]+$/
const STATIC_FILE = /^[a-zA-Z0-9_-]+\.(?:svg|png|jpg|jpeg|webp|gif|ico|txt|xml|json|webmanifest)$/

function isRead(method: string): boolean {
  return method === 'GET' || method === 'HEAD'
}

function classifyApi(method: string, segs: string[], search: URLSearchParams): RouteRule {
  const [ns, second] = segs
  if (!ns) return { kind: 'super' }
  switch (ns) {
    case 'login':
    case 'logout':
      return { kind: 'open' }
    // People, tokens and "who am I": each handler decides what the caller may see or change.
    case 'access':
      return { kind: 'member' }
    // Approving an MCP sign-in hands the client every site's publish token.
    case 'mcp':
      return { kind: 'super' }
    case 'stories':
      // The list (filtered per caller) and the create / reorder routes check for themselves.
      if (!second || second === 'compose' || second === 'reorder') return { kind: 'member' }
      return storyRule(second, method)
    // Story-scoped reads that live outside /api/stories.
    case 'chart-data':
    case 'story-pdf':
    case 'story-video':
      return storyRule(second, method)
    case 'html-stories': {
      // The app rides in ?app= on reads and in the body on writes; the routes
      // check the story itself (lib/access/storyAccess.ts).
      const app = search.get('app')
      if (!app) return { kind: 'member' }
      return SAFE_SEGMENT.test(app) ? { kind: 'app', app, storyRoles: true } : { kind: 'super' }
    }
    // Theme presets are shared by every app's editor: all read, admins write.
    case 'story-themes':
      return isRead(method) ? { kind: 'member' } : { kind: 'anyAdmin' }
    // The randomizer log is one table across the apps' desks.
    case 'randomizer':
      return { kind: 'anyAdmin' }
    case 'vizmaya':
      // A few /api/vizmaya routes serve every app's editors.
      if (second === 'cues' && segs[2]) return storyRule(segs[2], method)
      if (second === 'sign-story-links') return { kind: 'member' } // checks the story in the handler
      if (second === 'authors' && isRead(method)) return { kind: 'member' }
      if (second === 'apps') return isRead(method) ? { kind: 'member' } : { kind: 'super' }
      if (second === 'assistant') return { kind: 'anyAdmin' }
      if (second === 'ai-models') return isRead(method) ? { kind: 'anyAdmin' } : { kind: 'super' }
      return { kind: 'app', app: 'vizmaya-fyi', storyRoles: false }
    default: {
      // /api/<app>/…: that app's admins, except what the brief pickers need.
      if (!SAFE_SEGMENT.test(ns)) return { kind: 'super' }
      const path = segs.join('/')
      const picker = BRIEF_PICKER_ROUTES.some((r) => r.method === method && r.path.test(path))
      return { kind: 'app', app: appForSegment(ns), storyRoles: picker }
    }
  }
}

/**
 * The app APIs the story pickers call (the HTML-story brief generator's Add
 * matches / races / games / trip, and the compose canvas's match picker), open
 * to every role in that app: anyone who writes or edits its stories picks the
 * data a story is about. Reads, plus the two calls that fetch a picked
 * match's data when it is missing (they ingest match data; they change no
 * story). Everything else under an app's API stays its admins'.
 */
const BRIEF_PICKER_ROUTES: Array<{ method: string; path: RegExp }> = [
  { method: 'GET', path: /^footshorts\/data\/(?:competitions|matches|entities)$/ },
  { method: 'POST', path: /^footshorts\/data\/matches\/scrape$/ },
  { method: 'POST', path: /^footshorts\/cup-fixtures\/[a-zA-Z0-9_-]+\/detail$/ },
  { method: 'GET', path: /^vizf1\/telemetry\/sessions$/ },
  { method: 'GET', path: /^viznba\/games$/ },
  { method: 'GET', path: /^travel\/trips$/ },
]

function storyRule(slug: string | undefined, method: string): RouteRule {
  if (!slug || !SAFE_SEGMENT.test(slug)) return { kind: 'super' }
  return { kind: 'story', slug, action: isRead(method) ? 'view' : 'edit' }
}

function classifyPage(segs: string[]): RouteRule {
  const [first, second] = segs
  if (!first) return { kind: 'open' }
  if (first === 'login' || first === 'auth') return { kind: 'open' }
  // The Access page: everyone has tokens there; the people list is admins'.
  if (first === 'access') return { kind: 'member' }
  if (first === 'mcp') return { kind: 'super' }
  // A file from /public (the logo): no more private than the sign-in page.
  if (segs.length === 1 && STATIC_FILE.test(first)) return { kind: 'open' }
  if (!SAFE_SEGMENT.test(first)) return { kind: 'super' }

  const app = appForSegment(first)
  if (ADMIN_ONLY_SECTIONS.has(first)) return { kind: 'app', app, storyRoles: false }
  // The section's index is its stories list.
  if (!second) return { kind: 'app', app, storyRoles: true }
  if (STORY_SECTION_SEGMENTS.has(second)) return { kind: 'app', app, storyRoles: true }
  if (APP_SECTION_SEGMENTS.has(second)) return { kind: 'app', app, storyRoles: false }
  // /<app>/<story slug>/…: the story editor, canvas, timeline and chart pages.
  if (!SAFE_SEGMENT.test(second)) return { kind: 'super' }
  return { kind: 'story', slug: second, action: 'view' }
}

/** The rule for one request. Anything malformed or unrecognised is super-admin only. */
export function classifyRoute(method: string, pathname: string, search: URLSearchParams): RouteRule {
  const segs = pathname.split('/').filter(Boolean)
  if (segs[0] === 'api') return classifyApi(method.toUpperCase(), segs.slice(1), search)
  return classifyPage(segs)
}

/** Who is asking, as far as the policy cares. */
export interface PolicyUser {
  /** Null for the legacy shared-password session, which has no identity. */
  id: string | null
  memberships: Memberships
  isSuperAdmin: boolean
}

export interface StoryFacts {
  appSlug: string | null
  createdBy: string | null
}

export interface PolicyDeps {
  /** The story's app and owner, or null when there is no such story. */
  lookupStory(slug: string): Promise<StoryFacts | null>
}

/** May `user` take a story action, given the story's app and owner? */
export function canAccessStory(user: PolicyUser, story: StoryFacts, action: 'view' | 'edit' | 'publish' | 'delete'): boolean {
  if (user.isSuperAdmin) return true
  const isOwner = !!user.id && story.createdBy === user.id
  // A story not yet assigned to an app belongs to whoever made it.
  if (!story.appSlug) return isOwner && (action === 'view' || action === 'edit')
  return canStory(roleFor(user.memberships, story.appSlug), action, isOwner)
}

/** Does `user` satisfy `rule`? A signed-out caller only passes `open`. */
export async function authorizeRoute(user: PolicyUser | null, rule: RouteRule, deps: PolicyDeps): Promise<boolean> {
  if (rule.kind === 'open') return true
  if (!user) return false
  if (user.isSuperAdmin) return true
  switch (rule.kind) {
    case 'super':
      return false
    case 'member':
      return Object.keys(user.memberships).length > 0
    case 'anyAdmin':
      return isAnyAdmin(user.memberships)
    case 'app': {
      const role = roleFor(user.memberships, rule.app)
      return role === 'admin' || (role !== null && rule.storyRoles)
    }
    case 'story': {
      const story = await deps.lookupStory(rule.slug)
      // No such story: the route answers 404, or creates it (a save to a new
      // slug), which it checks for itself. Only people who could create one
      // get that far.
      if (!story) return canCreateAnywhere(user.memberships)
      return canAccessStory(user, story, rule.action)
    }
  }
}
