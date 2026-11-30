import Link from 'next/link'
import { LandingPage } from '@/components/landing/LandingPage'
import { getAdminUser, type AdminUser } from '@/lib/adminAuth'
import { roleFor } from '@vismay/content-source/accessRoles'
import { listUnassignedStories } from '@vismay/content-source/apps'
import { APP_BY_SLUG } from '@vismay/verticals/data'
import DraftsList from '@/components/vizmaya/DraftsList'

interface AppEntry {
  href: string
  name: string
  description: string
  status: 'available' | 'coming-soon'
  /** Registry slug in @vismay/verticals APPS — drives the brand mark. Note
   *  vizmaya's registry slug is 'vizmaya-fyi'; experiments/storytime-ovo have
   *  no registry entry, so the lookup stays optional. */
  slug?: string
  /** A currentColor brand mark for an app with no registry entry. */
  logoSvg?: string
}

/** The VizNBA ball (apps/viznba/web/components/Logo.tsx) as a currentColor outline. */
const VIZNBA_LOGO_SVG =
  '<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2.2" xmlns="http://www.w3.org/2000/svg"><circle cx="16" cy="16" r="14"/><path d="M16 2v28M2 16h28M6.5 6c3.7 2.8 5.5 6.1 5.5 10s-1.8 7.2-5.5 10M25.5 6c-3.7 2.8-5.5 6.1-5.5 10s1.8 7.2 5.5 10"/></svg>'

const APPS: AppEntry[] = [
  {
    href: '/vizmaya',
    slug: 'vizmaya-fyi',
    name: 'Vizmaya FYI',
    description: 'Stories, epics, demos, charts, social, narration.',
    status: 'available',
  },
  {
    href: '/vizf1',
    slug: 'vizf1',
    name: 'VizF1',
    description: 'F1 stories and epics tagged to the vizf1 app.',
    status: 'available',
  },
  {
    href: '/footshorts',
    slug: 'footshorts',
    name: 'Footshorts',
    description: 'Football stories and epics tagged to the footshorts app.',
    status: 'available',
  },
  {
    href: '/viznba',
    name: 'VizNBA',
    description: 'NBA news pipeline, HTML stories briefed with ESPN box scores, and the NBA Desk randomizer.',
    status: 'available',
    logoSvg: VIZNBA_LOGO_SVG,
  },
  {
    href: '/umami',
    slug: 'umami',
    name: 'Searching for Umami',
    description: 'Food stories and the TasteAtlas cuisine corpus, tagged to the umami app.',
    status: 'available',
  },
  {
    href: '/travel',
    slug: 'travel',
    name: 'Travel',
    description: 'Password-gated trip journeys and scrapbook stories; media curation lives on the travel app.',
    status: 'available',
  },
  {
    href: '/nashta',
    name: 'Nashta',
    description: 'AI meal planner (breakfast/lunch/dinner) over the food recipe corpus — combos, shopping list, Hindi videos.',
    status: 'available',
  },
  {
    href: '/storytime-ovo',
    name: 'Storytime with Ovo',
    description: 'Stories and epics tagged to the storytime-ovo app.',
    status: 'available',
  },
  {
    href: '/experiments',
    name: 'Experiments',
    description: 'Experimental stories and epics.',
    status: 'available',
  },
]

/** The app slug a card's section belongs to: its registry slug, else its URL segment. */
function appSlugOf(app: AppEntry): string {
  return app.slug ?? app.href.replace(/^\//, '')
}

export default async function HomePage({ searchParams }: { searchParams: Promise<{ denied?: string }> }) {
  const user = await getAdminUser()
  if (!user) return <LandingPage />
  const { denied } = await searchParams
  return <Dashboard user={user} denied={denied} />
}

async function Dashboard({ user, denied }: { user: AdminUser; denied?: string }) {
  // Only the apps this person has a role in.
  const apps = APPS.filter((app) => roleFor(user.memberships, appSlugOf(app)) !== null)
  // Unassigned stories (db mode only; fs mode is single-app and returns []):
  // they belong to no app, so only super admins sort them out.
  const drafts = user.isSuperAdmin ? await listUnassignedStories().catch(() => []) : []
  return (
    <div className="flex-1 overflow-y-auto p-6">
      <div className="mx-auto w-full max-w-3xl space-y-6">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold">Vismay admin</h1>
          <p className="text-sm text-neutral-400">
            Central panel for managing content across Vismay apps.
          </p>
        </div>
        {denied && (
          <p className="text-sm text-amber-200 border border-amber-400/30 bg-amber-400/5 rounded-lg px-3 py-2">
            Your role doesn&rsquo;t cover <code>{denied}</code>. Your roles are on the{' '}
            <Link href="/access" className="underline">
              Access
            </Link>{' '}
            page; an admin can change them.
          </p>
        )}
        <ul className="grid gap-3">
          {apps.map((app) => (
            <AppCard key={app.href} app={app} />
          ))}
        </ul>
        {apps.length === 0 && <p className="text-sm text-neutral-500">You have no role in any app yet.</p>}
        <DraftsList stories={drafts} />
      </div>
    </div>
  )
}

function AppCard({ app }: { app: AppEntry }) {
  const disabled = app.status === 'coming-soon'
  const baseClass =
    'block rounded-lg border border-white/10 bg-white/5 p-4 transition-colors'
  const hoverClass = disabled
    ? 'cursor-not-allowed opacity-60'
    : 'hover:bg-white/10 hover:border-white/20'

  // Brand mark from the verticals registry (currentColor SVG string); apps
  // without a registry entry / logo just render the neutral card.
  const logoSvg = app.logoSvg ?? (app.slug ? APP_BY_SLUG.get(app.slug)?.branding.logoSvg : undefined)

  const body = (
    <div className="flex items-baseline justify-between gap-4">
      <div className="space-y-1 min-w-0">
        <div className="flex items-center gap-2.5 font-medium">
          {logoSvg && (
            <span
              aria-hidden
              className="shrink-0 text-neutral-300 [&>svg]:h-5 [&>svg]:w-auto"
              dangerouslySetInnerHTML={{ __html: logoSvg }}
            />
          )}
          {app.name}
        </div>
        <div className="text-sm text-neutral-400">{app.description}</div>
      </div>
      {disabled && (
        <span className="shrink-0 text-xs uppercase tracking-wider text-neutral-500">
          coming soon
        </span>
      )}
    </div>
  )

  if (disabled) {
    return (
      <li>
        <div className={`${baseClass} ${hoverClass}`}>{body}</div>
      </li>
    )
  }

  return (
    <li>
      <Link href={app.href} className={`${baseClass} ${hoverClass}`}>
        {body}
      </Link>
    </li>
  )
}
