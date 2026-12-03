'use client'

import { AdminTabs as Tabs, type AdminTab } from '@vismay/admin-core'
import { STORY_PERMISSIONS, type AccessRole } from '@vismay/content-source/accessRoles'

const TABS: AdminTab[] = [
  { href: '/vizmaya', label: 'Stories', exact: true },
  { href: '/vizmaya/compose', label: 'Compose' },
  { href: '/vizmaya/html-stories', label: 'HTML stories' },
  { href: '/vizmaya/randomizer', label: 'Randomizer' },
  { href: '/vizmaya/curious', label: 'Curious claims' },
  { href: '/vizmaya/epics', label: 'Epics' },
  { href: '/vizmaya/pipeline', label: 'Pipeline' },
  { href: '/vizmaya/recaps', label: 'Recaps' },
  { href: '/vizmaya/editions', label: 'Editions' },
  { href: '/vizmaya/authors', label: 'Authors' },
  { href: '/vizmaya/apps', label: 'Apps' },
  { href: '/vizmaya/demos', label: 'Demos' },
  { href: '/vizmaya/social', label: 'Social' },
  { href: '/vizmaya/share-cards', label: 'Share cards' },
  { href: '/vizmaya/video', label: 'Video' },
]

/** The tabs a publisher or editor may open: the story surfaces (lib/access/routePolicy.ts). */
const STORY_TABS = new Set(['/vizmaya', '/vizmaya/compose', '/vizmaya/html-stories'])

export function AdminTabs({ role = 'admin' }: { role?: AccessRole }) {
  if (role === 'admin') return <Tabs tabs={TABS} />
  const tabs = TABS.filter(
    (t) => STORY_TABS.has(t.href) && (t.href !== '/vizmaya/compose' || STORY_PERMISSIONS[role].create),
  )
  return <Tabs tabs={tabs} />
}
