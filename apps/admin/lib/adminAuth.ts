import { cache } from 'react'
import { headers } from 'next/headers'
import { createAuth } from '@vismay/admin-core/auth'
import { createServerSupabase, isSupabaseConfigured } from '@/lib/supabaseServer'
import { authorizeRoute, classifyRoute, decodeRoute, ROUTE_HEADER } from '@/lib/access/routePolicy'
import { LEGACY_USER, policyDeps, resolveAdminUser, type AdminUser } from '@/lib/access/user'

export type { AdminUser } from '@/lib/access/user'
export { isAllowedEmail } from '@/lib/access/user'

/**
 * Admin session and access. Per-user **Supabase Auth** when the project is
 * configured (`NEXT_PUBLIC_SUPABASE_URL` set); otherwise the legacy shared-
 * password HMAC cookie so dev / preview / CI without Supabase still work.
 *
 * A Supabase session alone is not access: the project's auth is shared with
 * the consumer apps (open sign-up). Access is a row in `admin_memberships`:
 * a role (admin, publisher, editor) per app, or for every app. What each role
 * may reach is lib/access/routePolicy.ts; what it may do with a story is
 * `@vismay/content-source/accessRoles`. See docs/auth.md.
 *
 * `isAuthed()` is still the boundary every page guard and `/api/*` route calls
 * (and `authedOrAction()` on top of it). It now answers for the route being
 * served: true when the caller's role may reach it.
 *
 * The HMAC cookie was canonical to `vismay.xyz` and scoped to `.vismay.xyz` so
 * all admin subdomains share one login; the Supabase session cookies carry the
 * same domain scope (see `lib/supabaseServer.ts` → `cookieDomain`). Consumer
 * TLDs (vizmaya.fyi, vizf1.com, …) never carry the admin cookie — cross-TLD
 * authorization goes through signed URLs / action tokens.
 */
const COOKIE_DOMAIN =
  process.env.NODE_ENV === 'production'
    ? process.env.ADMIN_COOKIE_DOMAIN ||
      (process.env.VERCEL_ENV === 'preview' ? undefined : '.vismay.xyz')
    : undefined

/** Legacy shared-password gate — used only when Supabase isn't configured. */
export const auth = createAuth({
  cookieName: 'vmy_admin',
  passwordEnv: 'ADMIN_PASSWORD',
  secretEnv: 'ADMIN_SESSION_SECRET',
  cookieDomain: COOKIE_DOMAIN,
})

export const ADMIN_COOKIE_NAME = auth.cookieName

/** True when auth is configured at all (Supabase project OR legacy password). */
export function isConfigured(): boolean {
  return isSupabaseConfigured() || auth.expectedToken() !== null
}

/**
 * The signed-in admin user with their memberships, or null: signed out, or a
 * Supabase account with no access. Legacy mode has one identity-less super
 * admin. Says nothing about the current route; that is `isAuthed()`.
 */
export const getAdminUser = cache(async (): Promise<AdminUser | null> => {
  if (isSupabaseConfigured()) {
    const supabase = await createServerSupabase()
    const { data, error } = await supabase.auth.getUser()
    if (error || !data.user) return null
    return resolveAdminUser(data.user)
  }
  return (await auth.isAuthed()) ? LEGACY_USER : null
})

/**
 * The auth boundary: is the caller signed in AND allowed on the route being
 * served? The middleware stamps the route on the request (`ROUTE_HEADER`) and
 * has already applied the same policy; this is the second check, inside the
 * handler. Without a stamp the route is unknown, so only super admins pass.
 */
export async function isAuthed(): Promise<boolean> {
  const user = await getAdminUser()
  if (!user) return false
  if (user.isSuperAdmin) return true
  const route = decodeRoute((await headers()).get(ROUTE_HEADER))
  if (!route) return false
  return authorizeRoute(user, classifyRoute(route.method, route.pathname, route.search), policyDeps)
}

/**
 * Establish a session. Supabase mode verifies `email`+`password` and sets the
 * session cookies; legacy mode treats `password` as the shared password and
 * ignores `email`.
 */
export async function signIn(
  email: string,
  password: string,
): Promise<{ ok: boolean; error?: string }> {
  if (isSupabaseConfigured()) {
    const supabase = await createServerSupabase()
    const { data, error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) return { ok: false, error: error.message }
    // Credentials are valid, but this project also holds consumer (footshorts)
    // users — only members may hold an admin session. Reject and drop the
    // just-created session so no dangling cookie is left behind.
    if (!data.user || !(await resolveAdminUser(data.user))) {
      await supabase.auth.signOut()
      return { ok: false, error: 'This account has no admin access. Ask an admin to add you.' }
    }
    return { ok: true }
  }
  if (auth.checkPassword(password)) {
    await auth.setAuthCookie()
    return { ok: true }
  }
  return { ok: false, error: 'invalid password' }
}

/** Clear the session. */
export async function signOut(): Promise<void> {
  if (isSupabaseConfigured()) {
    const supabase = await createServerSupabase()
    await supabase.auth.signOut()
    return
  }
  await auth.clearAuthCookie()
}
