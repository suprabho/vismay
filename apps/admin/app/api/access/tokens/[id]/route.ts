import { NextResponse } from 'next/server'
import { revokeApiToken } from '@vismay/content-source/access'
import { getAdminUser } from '@/lib/adminAuth'
import { accessError, crossOrigin, sameOrigin } from '@/lib/access/accessApi'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** Revoke one of the caller's own tokens. It stops working at once. */
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(req)) return crossOrigin()
  const user = await getAdminUser()
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  if (!user.id) return NextResponse.json({ error: 'no tokens on the shared password' }, { status: 400 })
  const { id } = await params
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: 'bad token id' }, { status: 400 })
  try {
    const revoked = await revokeApiToken(id, user.id)
    if (!revoked) return NextResponse.json({ error: 'not found' }, { status: 404 })
    return NextResponse.json({ ok: true })
  } catch (e) {
    return accessError(e)
  }
}
