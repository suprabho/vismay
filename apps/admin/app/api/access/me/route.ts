import { NextResponse } from 'next/server'
import { getAdminUser } from '@/lib/adminAuth'

export const dynamic = 'force-dynamic'

/** Who is signed in and what roles they hold, for client components that hide what a role cannot do. */
export async function GET() {
  const user = await getAdminUser()
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  return NextResponse.json(
    { id: user.id, email: user.email, memberships: user.memberships, isSuperAdmin: user.isSuperAdmin, source: user.source },
    { headers: { 'cache-control': 'private, no-store' } },
  )
}
