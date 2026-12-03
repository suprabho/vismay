import { NextResponse, type NextRequest } from 'next/server'
import { createMiddlewareSupabase } from '@/lib/supabaseServer'
import { authorizeRoute, classifyRoute } from '@/lib/access/routePolicy'
import { policyDeps, resolveAdminUser } from '@/lib/access/user'

export interface SessionGuardOptions {
  /** Page path to redirect unauthenticated requests to. */
  loginPath: string
  /** Where a signed-in member lands when a page is outside their role. */
  homePath?: string
  /**
   * Prefixes answered with `401` / `403 application/json` instead of a
   * redirect — a 307 redirect would make a non-GET API fetch replay into a page
   * route. Matches the legacy `createAdminMiddleware` contract. Default `['/api/']`.
   */
  apiPathPrefixes?: string[]
}

/**
 * Supabase-session equivalent of `@vismay/admin-core`'s `createAdminMiddleware`,
 * and the first of the two places the route policy (lib/access/routePolicy.ts)
 * is applied (the second is `isAuthed()` inside each handler):
 *
 *   - no session                → 401 (API) / redirect to `loginPath?next=…`
 *   - a session with no access  → the same, with `error=not-admin` on the page
 *     redirect (this project's auth is shared with the consumer apps, so a
 *     valid session is not membership)
 *   - a member outside their role → 403 (API) / redirect to `homePath?denied=…`
 *
 * On success the response carries any refreshed session cookies.
 */
export async function supabaseSessionGuard(
  req: NextRequest,
  { loginPath, homePath = '/', apiPathPrefixes = ['/api/'] }: SessionGuardOptions,
): Promise<NextResponse> {
  const { pathname, searchParams } = req.nextUrl

  // The response must exist before the client so refreshed cookies land on it.
  const res = NextResponse.next({ request: req })
  const rule = classifyRoute(req.method, pathname, searchParams)
  if (rule.kind === 'open') return res

  const isApi = apiPathPrefixes.some((p) => pathname === p || pathname.startsWith(p))
  const json = (status: number, error: string, reason: string) =>
    new NextResponse(JSON.stringify({ error, reason }), { status, headers: { 'content-type': 'application/json' } })

  const supabase = createMiddlewareSupabase(req, res)
  const { data, error } = await supabase.auth.getUser()
  const signedIn = !error && !!data.user
  const user = signedIn ? await resolveAdminUser(data.user!) : null

  if (!user) {
    if (isApi) return json(401, 'unauthorized', signedIn ? 'this account has no admin access' : 'invalid session')
    const url = req.nextUrl.clone()
    url.pathname = loginPath
    url.search = ''
    url.searchParams.set('next', pathname)
    if (signedIn) url.searchParams.set('error', 'not-admin')
    return NextResponse.redirect(url)
  }

  if (await authorizeRoute(user, rule, policyDeps)) return res

  if (isApi) return json(403, 'forbidden', 'your role does not cover this')
  const url = req.nextUrl.clone()
  url.pathname = homePath
  url.search = ''
  url.searchParams.set('denied', pathname)
  return NextResponse.redirect(url)
}
