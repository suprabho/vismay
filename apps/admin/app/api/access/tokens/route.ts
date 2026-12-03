import { NextResponse } from 'next/server'
import { createApiToken, listApiTokens } from '@vismay/content-source/access'
import { getAdminUser } from '@/lib/adminAuth'
import { accessError, crossOrigin, sameOrigin } from '@/lib/access/accessApi'

/**
 * The caller's personal API tokens (admin_api_tokens, migration 109): the
 * per-person stand-in for a site's shared HTML_STORIES_TOKEN. A token acts as
 * its owner on every site they have a role in (packages/html-stories/src/tokenAuth.ts).
 *
 *   GET            their tokens, newest first (never the token itself)
 *   POST { name }  mint one; the response is the only time it is shown
 *
 * Any member; a token can do no more than the person who minted it.
 */
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const NO_STORE = { 'cache-control': 'private, no-store' }
const NEEDS_IDENTITY = 'personal tokens need Supabase auth: this deployment is on the shared password'
const MAX_LIVE_TOKENS = 20

export async function GET() {
  const user = await getAdminUser()
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  if (!user.id) return NextResponse.json({ tokens: [], unavailable: NEEDS_IDENTITY }, { headers: NO_STORE })
  try {
    return NextResponse.json({ tokens: await listApiTokens(user.id) }, { headers: NO_STORE })
  } catch (e) {
    return accessError(e)
  }
}

export async function POST(req: Request) {
  if (!sameOrigin(req)) return crossOrigin()
  const user = await getAdminUser()
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  if (!user.id) return NextResponse.json({ error: NEEDS_IDENTITY }, { status: 400 })
  // A token resolves its owner's memberships when used, and the allowlist is
  // not a membership: grant a role first.
  if (user.source === 'allowlist') {
    return NextResponse.json(
      { error: 'grant yourself a role first: tokens act with your roles, and none have been granted yet' },
      { status: 409 },
    )
  }
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null
  const name = typeof b?.name === 'string' ? b.name.trim() : ''
  if (!name) return NextResponse.json({ error: 'name the token (what will use it)' }, { status: 400 })
  try {
    const live = (await listApiTokens(user.id)).filter((t) => !t.revokedAt)
    if (live.length >= MAX_LIVE_TOKENS) {
      return NextResponse.json({ error: `you have ${MAX_LIVE_TOKENS} live tokens: revoke one first` }, { status: 409 })
    }
    const { token, record } = await createApiToken(user.id, name)
    return NextResponse.json({ ok: true, token, record }, { status: 201, headers: NO_STORE })
  } catch (e) {
    return accessError(e)
  }
}
