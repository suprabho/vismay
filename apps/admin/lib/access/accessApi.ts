/**
 * Shared bits of the Access API (app/api/access/*): what one member may see
 * and change about other people's access.
 *
 *   super admin   every membership, in every app, including the all-apps ones.
 *   app admin     the memberships of the apps they administer. They cannot
 *                 grant all-apps access or touch another app's people.
 *   anyone else   nothing here; they still manage their own API tokens.
 */

import { NextResponse } from 'next/server'
import { ALL_APPS, type Memberships } from '@vismay/content-source/accessRoles'
import type { AdminUser } from '@/lib/adminAuth'

/** The apps whose people `user` manages: `'all'` for a super admin. */
export function managedApps(user: AdminUser): 'all' | string[] {
  if (user.isSuperAdmin) return 'all'
  return Object.entries(user.memberships)
    .filter(([app, role]) => role === 'admin' && app !== ALL_APPS)
    .map(([app]) => app)
}

export function canManageApp(user: AdminUser, app: string): boolean {
  const managed = managedApps(user)
  return managed === 'all' || managed.includes(app)
}

/** The slice of someone's memberships `user` is allowed to see. */
export function visibleMemberships(user: AdminUser, memberships: Memberships): Memberships {
  const managed = managedApps(user)
  if (managed === 'all') return memberships
  return Object.fromEntries(Object.entries(memberships).filter(([app]) => managed.includes(app)))
}

/**
 * Writes to the Access API come from admin's own pages only. The browser sets
 * both headers compared here and a page on another site can change neither. A
 * request whose Origin was blanked passes when the browser itself says
 * Sec-Fetch-Site: same-origin (the same rule as /api/mcp/authorize).
 */
export function sameOrigin(req: Request): boolean {
  const origin = req.headers.get('origin')
  if (origin === null || origin === 'null') return req.headers.get('sec-fetch-site') === 'same-origin'
  if (origin === new URL(req.url).origin) return true
  try {
    return new URL(origin).host === req.headers.get('host')
  } catch {
    return false
  }
}

export function crossOrigin(): NextResponse {
  return NextResponse.json({ error: 'cross-origin request refused' }, { status: 403 })
}

export function accessError(e: unknown): NextResponse {
  const message = e instanceof Error ? e.message : String(e)
  const status = e instanceof Error && e.name === 'AccessNotMigratedError' ? 503 : 500
  return NextResponse.json({ error: message }, { status })
}
