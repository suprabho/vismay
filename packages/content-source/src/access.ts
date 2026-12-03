/**
 * Server-side storage for admin access control: memberships (who holds which
 * role in which app), personal API tokens, and story ownership.
 *
 * Tables: admin_memberships, admin_api_tokens, and the `created_by` columns on
 * stories / html_stories (migration 109_admin_access.sql). The permission
 * matrix itself is ./accessRoles. Consumers: the admin app's session boundary
 * (apps/admin/lib/adminAuth.ts) and the token-gated publish API
 * (packages/html-stories), which runs on every site.
 *
 * Every read here degrades when the migration isn't applied yet: a missing
 * table reads as `null` ("not migrated"), which callers treat as "fall back to
 * what you did before" rather than as "nobody has access".
 *
 * Server only: imports the service-role client.
 */

import { createHash, randomBytes } from 'node:crypto'
import { createServiceClient, isMissingColumnError } from './supabase'
import {
  ALL_APPS,
  canStory,
  isAccessRole,
  isSuperAdmin,
  storyDenial,
  type AccessRole,
  type Memberships,
} from './accessRoles'

const MEMBERSHIPS = 'admin_memberships'
const TOKENS = 'admin_api_tokens'

export const ACCESS_MIGRATION = '109_admin_access.sql'

export function hasAccessEnv(): boolean {
  return !!(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY)
}

/** Postgres "undefined table" (42P01), or PostgREST not finding it in its schema cache (PGRST205). */
function isMissingTable(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false
  return (
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    /relation .* does not exist|could not find the table/i.test(error.message ?? '')
  )
}

/** The same for an RPC: PGRST202 (not in the schema cache) or 42883 (undefined function). */
function isMissingFunction(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false
  return error.code === 'PGRST202' || error.code === '42883'
}

export class AccessNotMigratedError extends Error {
  constructor() {
    super(`Access control needs migration ${ACCESS_MIGRATION} applied`)
    this.name = 'AccessNotMigratedError'
  }
}

// --- Memberships ---

function toMemberships(rows: Array<{ app_slug: string; role: string }>): Memberships {
  const out: Memberships = {}
  for (const r of rows) if (isAccessRole(r.role)) out[r.app_slug] = r.role
  return out
}

/**
 * One user's memberships. `{}` when they have none; `null` when access control
 * isn't set up here (no service credentials, or the migration isn't applied).
 */
export async function loadMemberships(userId: string): Promise<Memberships | null> {
  if (!hasAccessEnv()) return null
  const { data, error } = await createServiceClient().from(MEMBERSHIPS).select('app_slug, role').eq('user_id', userId)
  if (isMissingTable(error)) return null
  if (error) throw new Error(`loadMemberships: ${error.message}`)
  return toMemberships(data ?? [])
}

// Whether any membership exists only ever goes from false to true (short of
// someone emptying the table by hand), so true is remembered for the life of
// the process and false for a few seconds.
let anyMembership: { value: boolean; at: number } | null = null
const NONE_TTL_MS = 5_000

/**
 * True once at least one membership has been granted. While false, the admin
 * app is still on its ADMIN_ALLOWED_EMAILS allowlist. `null`: not migrated.
 */
export async function anyMembershipExists(): Promise<boolean | null> {
  if (!hasAccessEnv()) return null
  if (anyMembership && (anyMembership.value || Date.now() - anyMembership.at < NONE_TTL_MS)) return anyMembership.value
  const { data, error } = await createServiceClient().from(MEMBERSHIPS).select('user_id').limit(1)
  if (isMissingTable(error)) return null
  if (error) throw new Error(`anyMembershipExists: ${error.message}`)
  anyMembership = { value: (data ?? []).length > 0, at: Date.now() }
  return anyMembership.value
}

export interface AccessMember {
  userId: string
  email: string | null
  memberships: Memberships
}

async function emailsFor(userIds: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  if (!userIds.length) return out
  const sb = createServiceClient()
  const { data, error } = await sb.rpc('admin_user_emails', { p_ids: userIds })
  if (!error) {
    for (const r of (data ?? []) as Array<{ id: string; email: string | null }>) if (r.email) out.set(r.id, r.email)
    return out
  }
  if (!isMissingFunction(error)) throw new Error(`admin_user_emails: ${error.message}`)
  // The functions are part of the same migration; without them fall back to
  // profiles, which has an email for every user created since migration 054.
  const fallback = await sb.from('profiles').select('id, email').in('id', userIds)
  for (const r of (fallback.data ?? []) as Array<{ id: string; email: string | null }>) if (r.email) out.set(r.id, r.email)
  return out
}

/** Everyone with at least one membership, by email. */
export async function listMembers(): Promise<AccessMember[]> {
  const { data, error } = await createServiceClient().from(MEMBERSHIPS).select('user_id, app_slug, role')
  if (isMissingTable(error)) throw new AccessNotMigratedError()
  if (error) throw new Error(`listMembers: ${error.message}`)
  const byUser = new Map<string, Array<{ app_slug: string; role: string }>>()
  for (const r of (data ?? []) as Array<{ user_id: string; app_slug: string; role: string }>) {
    const list = byUser.get(r.user_id) ?? []
    list.push(r)
    byUser.set(r.user_id, list)
  }
  const emails = await emailsFor([...byUser.keys()])
  return [...byUser.entries()]
    .map(([userId, rows]) => ({ userId, email: emails.get(userId) ?? null, memberships: toMemberships(rows) }))
    .sort((a, b) => (a.email ?? a.userId).localeCompare(b.email ?? b.userId))
}

/** The auth user with this email, or null. */
export async function findUserIdByEmail(email: string): Promise<string | null> {
  const sb = createServiceClient()
  const { data, error } = await sb.rpc('admin_user_id_by_email', { p_email: email })
  if (!error) return (data as string | null) ?? null
  if (!isMissingFunction(error)) throw new Error(`admin_user_id_by_email: ${error.message}`)
  const fallback = await sb.from('profiles').select('id').ilike('email', email.trim()).limit(1).maybeSingle()
  return (fallback.data?.id as string | undefined) ?? null
}

/** Grant or change one membership. */
export async function setMembership(input: {
  userId: string
  app: string
  role: AccessRole
  grantedBy?: string | null
}): Promise<void> {
  const { error } = await createServiceClient()
    .from(MEMBERSHIPS)
    .upsert(
      { user_id: input.userId, app_slug: input.app, role: input.role, created_by: input.grantedBy ?? null },
      { onConflict: 'user_id,app_slug' },
    )
  if (isMissingTable(error)) throw new AccessNotMigratedError()
  if (error) throw new Error(`setMembership: ${error.message}`)
  anyMembership = { value: true, at: Date.now() }
}

export async function removeMembership(userId: string, app: string): Promise<void> {
  const { error } = await createServiceClient().from(MEMBERSHIPS).delete().eq('user_id', userId).eq('app_slug', app)
  if (isMissingTable(error)) throw new AccessNotMigratedError()
  if (error) throw new Error(`removeMembership: ${error.message}`)
  anyMembership = null
}

/** How many super admins there are, so the last one is never removed. */
export async function countSuperAdmins(): Promise<number> {
  const { count, error } = await createServiceClient()
    .from(MEMBERSHIPS)
    .select('user_id', { count: 'exact', head: true })
    .eq('app_slug', ALL_APPS)
    .eq('role', 'admin')
  if (isMissingTable(error)) throw new AccessNotMigratedError()
  if (error) throw new Error(`countSuperAdmins: ${error.message}`)
  return count ?? 0
}

// --- Personal API tokens ---

/**
 * Personal tokens start with this, which is how the publish API tells one from
 * a deployment's HTML_STORIES_TOKEN (and from an MCP OAuth access token)
 * without a database read.
 */
export const API_TOKEN_PREFIX = 'vmy_pat_'

export function isApiToken(value: string | null | undefined): value is string {
  return typeof value === 'string' && value.startsWith(API_TOKEN_PREFIX) && value.length >= API_TOKEN_PREFIX.length + 32
}

export function hashApiToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

export interface ApiTokenRecord {
  id: string
  userId: string
  name: string
  /** The token's first characters, for telling tokens apart. */
  prefix: string
  createdAt: string
  lastUsedAt: string | null
  revokedAt: string | null
}

function mapToken(r: any): ApiTokenRecord {
  return {
    id: r.id,
    userId: r.user_id,
    name: r.name,
    prefix: r.token_prefix,
    createdAt: r.created_at,
    lastUsedAt: r.last_used_at ?? null,
    revokedAt: r.revoked_at ?? null,
  }
}

const TOKEN_COLUMNS = 'id, user_id, name, token_prefix, created_at, last_used_at, revoked_at'

/** Mint a token. The plain value is returned here and never again. */
export async function createApiToken(userId: string, name: string): Promise<{ token: string; record: ApiTokenRecord }> {
  const token = `${API_TOKEN_PREFIX}${randomBytes(32).toString('base64url')}`
  const { data, error } = await createServiceClient()
    .from(TOKENS)
    .insert({
      user_id: userId,
      name: name.trim().slice(0, 80) || 'token',
      token_hash: hashApiToken(token),
      token_prefix: token.slice(0, API_TOKEN_PREFIX.length + 6),
    })
    .select(TOKEN_COLUMNS)
    .single()
  if (isMissingTable(error)) throw new AccessNotMigratedError()
  if (error) throw new Error(`createApiToken: ${error.message}`)
  return { token, record: mapToken(data) }
}

/** A user's tokens, newest first, revoked ones included. */
export async function listApiTokens(userId: string): Promise<ApiTokenRecord[]> {
  const { data, error } = await createServiceClient()
    .from(TOKENS)
    .select(TOKEN_COLUMNS)
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
  if (isMissingTable(error)) throw new AccessNotMigratedError()
  if (error) throw new Error(`listApiTokens: ${error.message}`)
  return (data ?? []).map(mapToken)
}

/** Revoke a token. With `userId`, only if it is that user's. False when nothing matched. */
export async function revokeApiToken(id: string, userId?: string): Promise<boolean> {
  let q = createServiceClient().from(TOKENS).update({ revoked_at: new Date().toISOString() }).eq('id', id).is('revoked_at', null)
  if (userId) q = q.eq('user_id', userId)
  const { data, error } = await q.select('id')
  if (isMissingTable(error)) throw new AccessNotMigratedError()
  if (error) throw new Error(`revokeApiToken: ${error.message}`)
  return (data ?? []).length > 0
}

/** Revoke every live token a user holds (when their last membership is removed). */
export async function revokeAllApiTokens(userId: string): Promise<void> {
  const { error } = await createServiceClient()
    .from(TOKENS)
    .update({ revoked_at: new Date().toISOString() })
    .eq('user_id', userId)
    .is('revoked_at', null)
  if (error && !isMissingTable(error)) throw new Error(`revokeAllApiTokens: ${error.message}`)
}

export interface ApiTokenIdentity {
  tokenId: string
  tokenName: string
  userId: string
  memberships: Memberships
  isSuperAdmin: boolean
}

/** `last_used_at` is for the token list, not an audit trail: at most one write a minute per token. */
const lastUsedWrites = new Map<string, number>()

/**
 * Who a personal token belongs to and what they may do right now, or null for
 * an unknown or revoked token (and when the migration isn't applied). The
 * memberships are read at the moment of use, so removing someone's role cuts
 * off their tokens too.
 */
export async function resolveApiToken(token: string): Promise<ApiTokenIdentity | null> {
  if (!isApiToken(token) || !hasAccessEnv()) return null
  const sb = createServiceClient()
  const { data, error } = await sb
    .from(TOKENS)
    .select('id, user_id, name, revoked_at')
    .eq('token_hash', hashApiToken(token))
    .maybeSingle()
  if (isMissingTable(error)) return null
  if (error) throw new Error(`resolveApiToken: ${error.message}`)
  if (!data || data.revoked_at) return null
  const memberships = await loadMemberships(data.user_id as string)
  if (!memberships || Object.keys(memberships).length === 0) return null

  const last = lastUsedWrites.get(data.id as string) ?? 0
  if (Date.now() - last > 60_000) {
    lastUsedWrites.set(data.id as string, Date.now())
    void sb
      .from(TOKENS)
      .update({ last_used_at: new Date().toISOString() })
      .eq('id', data.id)
      .then(() => undefined, () => undefined)
  }
  return {
    tokenId: data.id as string,
    tokenName: data.name as string,
    userId: data.user_id as string,
    memberships,
    isSuperAdmin: isSuperAdmin(memberships),
  }
}

// --- Story ownership ---

export type OwnedStoryTable = 'stories' | 'html_stories'

export interface StoryOwnership {
  /** The app the story belongs to; null for a viz story not yet assigned to one. */
  appSlug: string | null
  /** Who created it; null before migration 109, or posted with a deployment token. */
  createdBy: string | null
  status: string | null
  /** Viz stories only: whether the story is on its app's home listing. */
  listed: boolean | null
  /** Viz stories only: its place in the home order (null: unordered). */
  displayOrder: number | null
}

/**
 * What the access checks need to know about a story, or null when there is no
 * such story (or no database to ask: fs-mode dev).
 */
export async function getStoryOwnership(table: OwnedStoryTable, slug: string): Promise<StoryOwnership | null> {
  if (!hasAccessEnv()) return null
  const sb = createServiceClient()
  const base = table === 'stories' ? 'app_slug, status, listed, display_order' : 'app_slug, status'
  const read = (columns: string) => sb.from(table).select(columns).eq('slug', slug).maybeSingle()
  let res = await read(`${base}, created_by`)
  // Before migration 109 there is no owner to read.
  if (isMissingColumnError(res.error)) res = await read(base)
  if (isMissingTable(res.error)) return null
  if (res.error) throw new Error(`getStoryOwnership ${table}/${slug}: ${res.error.message}`)
  if (!res.data) return null
  const row = res.data as unknown as {
    app_slug?: string | null
    status?: string | null
    listed?: boolean | null
    display_order?: number | null
    created_by?: string | null
  }
  return {
    appSlug: row.app_slug ?? null,
    createdBy: row.created_by ?? null,
    status: row.status ?? null,
    listed: row.listed ?? null,
    displayOrder: row.display_order ?? null,
  }
}

/** `created_by` for many stories at once: slug → owner (absent when unowned). */
export async function listStoryOwners(table: OwnedStoryTable, slugs?: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  if (!hasAccessEnv() || (slugs && slugs.length === 0)) return out
  let q = createServiceClient().from(table).select('slug, created_by').not('created_by', 'is', null)
  if (slugs) q = q.in('slug', slugs)
  const { data, error } = await q
  if (isMissingColumnError(error) || isMissingTable(error)) return out
  if (error) throw new Error(`listStoryOwners ${table}: ${error.message}`)
  for (const r of (data ?? []) as Array<{ slug: string; created_by: string }>) out.set(r.slug, r.created_by)
  return out
}

/**
 * Set (or clear) a story's owner. A no-op before migration 109, so creating a
 * story never fails for want of the column.
 */
export async function setStoryOwner(table: OwnedStoryTable, slug: string, userId: string | null): Promise<void> {
  if (!hasAccessEnv()) return
  const { error } = await createServiceClient().from(table).update({ created_by: userId }).eq('slug', slug)
  if (error && !isMissingColumnError(error) && error.code !== 'PGRST204' && !isMissingTable(error)) {
    throw new Error(`setStoryOwner ${table}/${slug}: ${error.message}`)
  }
}

/** HTML stories written before app scoping carry no app_slug: they are vizmaya's. */
const DEFAULT_HTML_STORY_APP = 'vizmaya-fyi'

/**
 * May someone with `role` in `app` save the HTML story at `slug`? The one rule
 * behind both the admin editor's save and the token-gated publish API.
 *
 *   - no story there yet: needs `create`; asking for anything but a draft
 *     also needs `publish`.
 *   - an existing story: needs `edit` (their own, for a publisher); moving it
 *     to a different status needs `publish`.
 *
 * `status` is the status the save asks for; omitted, a new story is a draft
 * and an existing one keeps its status. `denial` is null when the save may go
 * ahead; `created` says whether it would create the story (and so whether the
 * caller becomes its owner).
 */
export async function htmlStorySaveCheck(input: {
  role: AccessRole
  userId: string | null
  app: string
  slug: string
  status?: string
}): Promise<{ denial: string | null; created: boolean }> {
  const { role, userId, app, slug, status } = input
  const story = await getStoryOwnership('html_stories', slug)
  // A slug another app holds is not this app's story: the save itself refuses
  // it (slugs are global), but only someone who could create here gets that far.
  if (!story || (story.appSlug ?? DEFAULT_HTML_STORY_APP) !== app) {
    if (!canStory(role, 'create', true)) return { denial: storyDenial(role, 'create'), created: true }
    if (status && status !== 'draft' && !canStory(role, 'publish', true)) {
      return { denial: storyDenial(role, 'publish'), created: true }
    }
    return { denial: null, created: true }
  }
  const isOwner = !!userId && story.createdBy === userId
  if (!canStory(role, 'edit', isOwner)) {
    return {
      denial: canStory(role, 'view', isOwner)
        ? storyDenial(role, 'edit')
        : `slug "${slug}" is taken by a story you cannot edit; pick another slug`,
      created: false,
    }
  }
  if (status && status !== story.status && !canStory(role, 'publish', isOwner)) {
    return { denial: storyDenial(role, 'publish'), created: false }
  }
  return { denial: null, created: false }
}
