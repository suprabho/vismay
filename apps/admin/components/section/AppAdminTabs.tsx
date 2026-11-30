'use client'

import { AdminTabs as Tabs, type AdminTab } from '@vismay/admin-core'
import { STORY_PERMISSIONS, type AccessRole } from '@vismay/content-source/accessRoles'

interface Props {
  appSlug: string
  /**
   * The signed-in person's role in this app. Publishers and editors only get
   * the story tabs (the rest is admin-only: lib/access/routePolicy.ts), and
   * only a role that can create stories gets Compose.
   */
  role?: AccessRole
}

/** The apps whose section has an HTML stories tab. */
const HTML_STORY_SECTIONS = new Set(['footshorts', 'vizf1', 'viznba', 'travel'])

export function AppAdminTabs({ appSlug, role = 'admin' }: Props) {
  if (role !== 'admin') {
    const tabs: AdminTab[] = [{ href: `/${appSlug}`, label: 'Stories', exact: true }]
    if (STORY_PERMISSIONS[role].create) tabs.push({ href: `/${appSlug}/compose`, label: 'Compose' })
    if (HTML_STORY_SECTIONS.has(appSlug)) tabs.push({ href: `/${appSlug}/html-stories`, label: 'HTML stories' })
    return <Tabs tabs={tabs} />
  }
  const tabs: AdminTab[] = [
    { href: `/${appSlug}`, label: 'Stories', exact: true },
    { href: `/${appSlug}/compose`, label: 'Compose' },
    { href: `/${appSlug}/epics`, label: 'Epics' },
  ]
  // Ingest pipeline stats + match-day recaps + the on-brand share-card creator
  // are footshorts-only.
  if (appSlug === 'footshorts') {
    tabs.push({ href: `/${appSlug}/pipeline`, label: 'Pipeline' })
    tabs.push({ href: `/${appSlug}/recaps`, label: 'Recaps' })
    tabs.push({ href: `/${appSlug}/power-rankings`, label: 'Power rankings' })
    tabs.push({ href: `/${appSlug}/match-facts`, label: 'Match facts' })
    // Agent-authored pages hosted at footshorts.com/s/<slug> (packages/html-stories).
    tabs.push({ href: `/${appSlug}/html-stories`, label: 'HTML stories' })
    // The Football Desk randomizer: topics for those pages (packages/randomizer).
    tabs.push({ href: `/${appSlug}/randomizer`, label: 'Randomizer' })
    tabs.push({ href: `/${appSlug}/cup-fixtures`, label: 'Cup fixtures' })
    // Fact-checking the football-seasons book's events (vizmaya-data/football-seasons).
    tabs.push({ href: `/${appSlug}/season-events`, label: 'Season events' })
    // The season-book series: beats, flatplan and spread cards per season,
    // on the football-seasons match data (admin_season_books, private).
    tabs.push({ href: `/${appSlug}/books`, label: 'Books' })
    tabs.push({ href: `/${appSlug}/share-cards`, label: 'Share cards' })
    tabs.push({ href: `/${appSlug}/asset-studio`, label: 'Asset studio' })
  }
  // Agent-authored pages hosted at vizf1.com/s/<slug> (packages/html-stories),
  // briefed with a race context: sessions, drivers' telemetry and standings.
  if (appSlug === 'vizf1') {
    tabs.push({ href: `/${appSlug}/html-stories`, label: 'HTML stories' })
  }
  // VizNBA: the news worker's health (viznba_ tables), agent-authored pages
  // hosted at viznba's /s/<slug> briefed with ESPN box scores, and the NBA
  // Desk randomizer that picks their topics.
  if (appSlug === 'viznba') {
    tabs.push({ href: `/${appSlug}/pipeline`, label: 'Pipeline' })
    tabs.push({ href: `/${appSlug}/html-stories`, label: 'HTML stories' })
    tabs.push({ href: `/${appSlug}/randomizer`, label: 'Randomizer' })
  }
  // Agent-authored pages hosted at the travel site's /s/<slug>, each private to
  // one trip (its password gates it), briefed with the trip's itinerary and
  // curated photos.
  if (appSlug === 'travel') {
    tabs.push({ href: `/${appSlug}/html-stories`, label: 'HTML stories' })
  }
  // Recipe-corpora coverage (migration 070) + the history review queue
  // (migration 071) are the food vertical's — umami-only. Social frames is the
  // umami compose-frames creator (vizmaya layer composer in umami mode).
  if (appSlug === 'umami') {
    tabs.push({ href: `/${appSlug}/recipes`, label: 'Recipes' })
    tabs.push({ href: `/${appSlug}/history`, label: 'History' })
    tabs.push({ href: `/${appSlug}/share-cards`, label: 'Social frames' })
  }
  return <Tabs tabs={tabs} />
}
