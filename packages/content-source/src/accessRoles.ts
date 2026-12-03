/**
 * Admin roles and what each may do with stories. The one place the permission
 * matrix lives: the admin app's route policy, its story routes and the
 * token-gated publish API (packages/html-stories) all read it.
 *
 * Pure (no Supabase / Node imports), so client components can use it too.
 * Storage and lookups: ./access. Schema: migration 109_admin_access.sql.
 */

export const ACCESS_ROLES = ['admin', 'publisher', 'editor'] as const
export type AccessRole = (typeof ACCESS_ROLES)[number]

/** The `app_slug` of a membership that covers every app. */
export const ALL_APPS = '*'

/** A user's memberships: app slug (or {@link ALL_APPS}) → role. */
export type Memberships = Record<string, AccessRole>

export type StoryAction = 'view' | 'create' | 'edit' | 'publish' | 'delete'

/** Whose stories an action reaches: anyone's in the app, only the user's own, or none. */
export type StoryReach = 'any' | 'own' | false

/**
 * The matrix.
 *
 *   admin      everything in the app: every story, and every other admin
 *              surface (pipelines, editions, asset studio, books, …).
 *   publisher  their own stories only: create, view, edit and publish them.
 *   editor     every story in the app, content only: no creating, no
 *              publishing or unpublishing, no deleting.
 *
 * `publish` covers any change of status (publish, unpublish, archive) and the
 * listing fields that decide whether readers see a story.
 */
export const STORY_PERMISSIONS: Record<AccessRole, Record<StoryAction, StoryReach>> = {
  admin: { view: 'any', create: 'any', edit: 'any', publish: 'any', delete: 'any' },
  publisher: { view: 'own', create: 'any', edit: 'own', publish: 'own', delete: false },
  editor: { view: 'any', create: false, edit: 'any', publish: false, delete: false },
}

export const ROLE_LABELS: Record<AccessRole, string> = {
  admin: 'Admin',
  publisher: 'Publisher',
  editor: 'Editor',
}

export const ROLE_SUMMARIES: Record<AccessRole, string> = {
  admin: 'View, edit and publish everything in the app.',
  publisher: 'Create, edit and publish their own stories.',
  editor: 'Edit any story. Cannot create, publish or delete.',
}

export function isAccessRole(value: unknown): value is AccessRole {
  return typeof value === 'string' && (ACCESS_ROLES as readonly string[]).includes(value)
}

/** A membership's app: a slug, or {@link ALL_APPS}. The shape the table's check enforces. */
export function isMembershipApp(value: unknown): value is string {
  return typeof value === 'string' && (value === ALL_APPS || /^[a-z0-9][a-z0-9_-]{0,63}$/.test(value))
}

/**
 * The role a user holds in one app. An admin grant always wins (a super admin
 * is an admin everywhere); otherwise the app's own membership, then the
 * all-apps one.
 */
export function roleFor(memberships: Memberships, app: string): AccessRole | null {
  const own = memberships[app] ?? null
  const all = memberships[ALL_APPS] ?? null
  if (own === 'admin' || all === 'admin') return 'admin'
  return own ?? all
}

/** An admin of every app: manages people, the AI models and MCP sign-in. */
export function isSuperAdmin(memberships: Memberships): boolean {
  return memberships[ALL_APPS] === 'admin'
}

/** True when the user is an admin of at least one app. */
export function isAnyAdmin(memberships: Memberships): boolean {
  return Object.values(memberships).includes('admin')
}

/** True when some membership lets the user create stories. */
export function canCreateAnywhere(memberships: Memberships): boolean {
  return Object.values(memberships).some((role) => STORY_PERMISSIONS[role].create !== false)
}

/** May this role take `action` on a story, given whether the user created it? */
export function canStory(role: AccessRole | null, action: StoryAction, isOwner: boolean): boolean {
  if (!role) return false
  const reach = STORY_PERMISSIONS[role][action]
  return reach === 'any' || (reach === 'own' && isOwner)
}

/** May this role list the app's stories at all (possibly only their own)? */
export function storyViewReach(role: AccessRole | null): StoryReach {
  return role ? STORY_PERMISSIONS[role].view : false
}

/**
 * The check a story route makes. `ownerId` is the story's `created_by` (null
 * for stories older than ownership, or posted with a deployment token);
 * `userId` null is a caller with no identity, who owns nothing.
 */
export function canStoryAs(
  memberships: Memberships,
  app: string,
  action: StoryAction,
  ownerId: string | null,
  userId: string | null,
): boolean {
  return canStory(roleFor(memberships, app), action, !!userId && ownerId === userId)
}

/** Why a story action was refused, worded for the person (or agent) who tried. */
export function storyDenial(role: AccessRole | null, action: StoryAction): string {
  if (!role) return 'you have no access to this app'
  const reach = STORY_PERMISSIONS[role][action]
  if (reach === 'own') return `the ${role} role can only ${action} its own stories, and this one belongs to someone else`
  if (action === 'publish') return `the ${role} role cannot publish, unpublish or archive stories`
  return `the ${role} role cannot ${action} stories`
}

/**
 * What a story screen should offer the person looking at it: the buttons that
 * would not be refused. The routes enforce the matrix whatever the screen
 * shows; this only keeps the screen honest about it.
 */
export interface StoryControls {
  /** Start a story in the app: compose, upload, new HTML story. */
  create: boolean
  /** Publish, unpublish, archive, and show or hide on the home page. */
  publish: boolean
  delete: boolean
  /** The app's own arrangement: the home order, and moving a story to another app. Admins only. */
  manage: boolean
}

export const ALL_STORY_CONTROLS: StoryControls = { create: true, publish: true, delete: true, manage: true }

/**
 * The controls for one story (`isOwner`: the person created it), or for a
 * list. A publisher's list holds only their own stories, so pass true there.
 */
export function storyControls(role: AccessRole | null, isOwner: boolean): StoryControls {
  return {
    create: canStory(role, 'create', true),
    publish: canStory(role, 'publish', isOwner),
    delete: canStory(role, 'delete', isOwner),
    manage: role === 'admin',
  }
}
