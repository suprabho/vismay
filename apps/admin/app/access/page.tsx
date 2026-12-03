import { redirect } from 'next/navigation'
import { listApps } from '@vismay/content-source/apps'
import { getAdminUser } from '@/lib/adminAuth'
import { managedApps } from '@/lib/access/accessApi'
import AccessClient from '@/components/access/AccessClient'

export const dynamic = 'force-dynamic'

/**
 * Access: everyone's own roles and personal API tokens, and for admins the
 * people who can use admin (per app: admin, publisher or editor). Storage is
 * migration 109; the API is /api/access/*.
 */
export default async function AccessPage() {
  const user = await getAdminUser()
  if (!user) redirect('/login?next=/access')

  const managed = managedApps(user)
  // The apps a role can be granted in: the registry, narrowed to the ones this admin manages.
  const registry = await listApps().catch(() => [])
  const apps = registry
    .filter((a) => a.status === 'active' && (managed === 'all' || managed.includes(a.slug)))
    .map((a) => ({ slug: a.slug, name: a.name }))
  if (managed !== 'all') {
    for (const slug of managed) if (!apps.some((a) => a.slug === slug)) apps.push({ slug, name: slug })
  }

  return (
    <AccessClient
      me={{
        id: user.id,
        email: user.email,
        memberships: user.memberships,
        isSuperAdmin: user.isSuperAdmin,
        source: user.source,
      }}
      apps={apps}
      appNames={Object.fromEntries(registry.map((a) => [a.slug, a.name]))}
      canManage={managed === 'all' || managed.length > 0}
    />
  )
}
