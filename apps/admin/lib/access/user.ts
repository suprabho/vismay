/**
 * Who a Supabase session belongs to, in admin's terms: their memberships and
 * whether they get in at all. Shared by the middleware and lib/adminAuth.ts,
 * so it imports nothing from `next/headers`.
 *
 * Access comes from `admin_memberships` (migration 109). Before the first
 * membership is granted (and before the migration is applied) the old
 * `ADMIN_ALLOWED_EMAILS` allowlist still stands, with everyone on it a super
 * admin, exactly as before. The first grant ends that. See docs/auth.md.
 */

import { anyMembershipExists, getStoryOwnership, loadMemberships } from '@vismay/content-source/access'
import { ALL_APPS, isSuperAdmin, type Memberships } from '@vismay/content-source/accessRoles'
import type { PolicyDeps, PolicyUser } from './routePolicy'

export interface AdminUser extends PolicyUser {
  email: string | null
  /**
   * How they got in: a row in admin_memberships; the email allowlist (only
   * while no membership exists yet); or the legacy shared password.
   */
  source: 'members' | 'allowlist' | 'legacy'
}

const EVERYTHING: Memberships = { [ALL_APPS]: 'admin' }

/** The shared-password session (no Supabase): one identity-less super admin. */
export const LEGACY_USER: AdminUser = {
  id: null,
  email: null,
  memberships: EVERYTHING,
  isSuperAdmin: true,
  source: 'legacy',
}

/**
 * The bootstrap allowlist: `ADMIN_ALLOWED_EMAILS`, comma-separated, an entry
 * starting with `@` matching a whole domain. Only consulted until the first
 * membership exists. Fails closed: unset or empty allows nobody.
 */
export function isAllowedEmail(email: string | null | undefined): boolean {
  if (!email) return false
  const raw = process.env.ADMIN_ALLOWED_EMAILS
  if (!raw) return false
  const target = email.trim().toLowerCase()
  const domain = target.slice(target.indexOf('@')) // includes '@'
  for (const entryRaw of raw.split(',')) {
    const entry = entryRaw.trim().toLowerCase()
    if (!entry) continue
    if (entry.startsWith('@')) {
      if (domain === entry) return true
    } else if (entry === target) {
      return true
    }
  }
  return false
}

/**
 * The admin user behind a verified Supabase session, or null when the account
 * has no access. This project's auth is shared with the consumer apps (open
 * sign-up), so most accounts are not admins.
 */
export async function resolveAdminUser(user: { id: string; email?: string | null }): Promise<AdminUser | null> {
  const email = user.email ?? null
  let memberships: Memberships | null
  let granted: boolean | null
  try {
    memberships = await loadMemberships(user.id)
    if (memberships && Object.keys(memberships).length > 0) {
      return { id: user.id, email, memberships, isSuperAdmin: isSuperAdmin(memberships), source: 'members' }
    }
    granted = memberships === null ? null : await anyMembershipExists()
  } catch (e) {
    // Can't read memberships: nobody gets in on a guess.
    console.error('[access] membership lookup failed', e)
    return null
  }
  // Memberships are in use: not a member means no access.
  if (granted === true) return null
  // Not migrated, or migrated with nobody granted yet: the allowlist decides.
  if (!isAllowedEmail(email)) return null
  return { id: user.id, email, memberships: EVERYTHING, isSuperAdmin: true, source: 'allowlist' }
}

/** The lookups the route policy needs. */
export const policyDeps: PolicyDeps = {
  lookupStory: (slug) => getStoryOwnership('stories', slug),
}
