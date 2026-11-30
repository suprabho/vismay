import { NextResponse } from 'next/server'
import {
  countSuperAdmins,
  findUserIdByEmail,
  listMembers,
  loadMemberships,
  removeMembership,
  revokeAllApiTokens,
  setMembership,
} from '@vismay/content-source/access'
import { ALL_APPS, isAccessRole, isMembershipApp } from '@vismay/content-source/accessRoles'
import { createServiceClient } from '@vismay/content-source/supabase'
import { getAdminUser, type AdminUser } from '@/lib/adminAuth'
import { accessError, canManageApp, crossOrigin, managedApps, sameOrigin, visibleMemberships } from '@/lib/access/accessApi'

/**
 * Who has access to admin, and with which role in which app
 * (admin_memberships, migration 109). Admins only; an app's admin sees and
 * changes that app's people, a super admin everyone's (lib/access/accessApi.ts).
 *
 *   GET                               the members the caller manages
 *   POST   { email, app, role, password? }   grant or change a role; creates
 *                                     the account when the email has none
 *                                     (password optional: without one they
 *                                     sign in with Google)
 *   DELETE { userId, app }            remove one membership
 *
 * `app` is an app slug, or '*' for every app (super admins only).
 */
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const NO_STORE = { 'cache-control': 'private, no-store' }

async function manager(): Promise<AdminUser | NextResponse> {
  const user = await getAdminUser()
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  const managed = managedApps(user)
  if (managed !== 'all' && managed.length === 0) {
    return NextResponse.json({ error: 'forbidden: only admins manage access' }, { status: 403 })
  }
  if (!user.id) {
    return NextResponse.json(
      { error: 'access is per person, which needs Supabase auth: this deployment is on the shared password' },
      { status: 400 },
    )
  }
  return user
}

export async function GET() {
  const user = await manager()
  if (user instanceof NextResponse) return user
  try {
    const members = (await listMembers())
      .map((m) => ({ ...m, memberships: visibleMemberships(user, m.memberships) }))
      .filter((m) => Object.keys(m.memberships).length > 0)
    return NextResponse.json({ members }, { headers: NO_STORE })
  } catch (e) {
    return accessError(e)
  }
}

export async function POST(req: Request) {
  if (!sameOrigin(req)) return crossOrigin()
  const user = await manager()
  if (user instanceof NextResponse) return user
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null
  const email = typeof b?.email === 'string' ? b.email.trim().toLowerCase() : ''
  const app = b?.app
  const role = b?.role
  const password = typeof b?.password === 'string' && b.password ? b.password : undefined
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json({ error: 'a valid email is required' }, { status: 400 })
  if (!isMembershipApp(app)) return NextResponse.json({ error: "app must be an app slug, or '*' for every app" }, { status: 400 })
  if (!isAccessRole(role)) return NextResponse.json({ error: 'role must be admin, publisher or editor' }, { status: 400 })
  if (!canManageApp(user, app)) {
    return NextResponse.json({ error: `forbidden: you do not manage access to ${app === ALL_APPS ? 'every app' : app}` }, { status: 403 })
  }
  if (password && password.length < 8) return NextResponse.json({ error: 'password must be at least 8 characters' }, { status: 400 })

  try {
    let userId = await findUserIdByEmail(email)
    let created = false
    if (!userId) {
      // Sign-up is closed: accounts are made here, already confirmed.
      const { data, error } = await createServiceClient().auth.admin.createUser({ email, password, email_confirm: true })
      if (error || !data.user) {
        return NextResponse.json({ error: `could not create the account: ${error?.message ?? 'unknown error'}` }, { status: 502 })
      }
      userId = data.user.id
      created = true
    }

    // Never leave nobody able to manage access.
    if (app === ALL_APPS && role !== 'admin') {
      const current = await loadMemberships(userId)
      if (current?.[ALL_APPS] === 'admin' && (await countSuperAdmins()) <= 1) {
        return NextResponse.json({ error: 'that is the last super admin: make someone else one first' }, { status: 409 })
      }
    }

    // The first grant ends the email allowlist, which is what let the caller
    // in: make them a super admin first so it doesn't lock them out (and
    // don't let this same request take that away again).
    const bootstrapping = user.source === 'allowlist'
    if (bootstrapping) await setMembership({ userId: user.id!, app: ALL_APPS, role: 'admin', grantedBy: user.id })
    if (!(bootstrapping && userId === user.id && app === ALL_APPS)) {
      await setMembership({ userId, app, role, grantedBy: user.id })
    }
    return NextResponse.json({ ok: true, userId, created, passwordSet: created && !!password })
  } catch (e) {
    return accessError(e)
  }
}

export async function DELETE(req: Request) {
  if (!sameOrigin(req)) return crossOrigin()
  const user = await manager()
  if (user instanceof NextResponse) return user
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null
  const userId = typeof b?.userId === 'string' ? b.userId : ''
  const app = b?.app
  if (!/^[0-9a-f-]{36}$/i.test(userId)) return NextResponse.json({ error: 'userId is required' }, { status: 400 })
  if (!isMembershipApp(app)) return NextResponse.json({ error: 'app is required' }, { status: 400 })
  if (!canManageApp(user, app)) return NextResponse.json({ error: 'forbidden: you do not manage access to that app' }, { status: 403 })
  if (user.source === 'allowlist') {
    return NextResponse.json({ error: 'nothing to remove: no roles have been granted yet' }, { status: 409 })
  }

  try {
    const current = (await loadMemberships(userId)) ?? {}
    if (!current[app]) return NextResponse.json({ error: 'no such membership' }, { status: 404 })
    if (app === ALL_APPS && current[app] === 'admin' && (await countSuperAdmins()) <= 1) {
      return NextResponse.json({ error: 'that is the last super admin: make someone else one first' }, { status: 409 })
    }
    await removeMembership(userId, app)
    // With no role left, their personal tokens are dead weight: revoke them.
    const left = Object.keys(current).filter((a) => a !== app)
    if (left.length === 0) await revokeAllApiTokens(userId)
    return NextResponse.json({ ok: true })
  } catch (e) {
    return accessError(e)
  }
}
