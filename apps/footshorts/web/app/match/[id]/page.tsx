import { cache } from 'react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getCompetitionDisplayName } from '@vismay/footshorts-viz/web';
import { fetchFixtureDetail } from '@/lib/fixtureDetail';
import { matchSummary, matchTitle } from '@/lib/matchText';
import { createPublicSupabase } from '@/lib/supabasePublic';
import MatchView from './MatchView';

interface RouteParams {
  params: Promise<{ id: string }>;
}

/**
 * Rendered on the server so the match is in the HTML: a crawler that gives up
 * on scripts early used to see only a spinner, and an unknown match answered
 * 200. Now an unknown id is a real 404, and a database outage is a 500 (a
 * retry for search engines) rather than a "not found".
 */
export const revalidate = 60;

// No match is built ahead of time; each is rendered on first visit, then cached.
export function generateStaticParams() {
  return [];
}

const loadMatch = cache((id: string) => fetchFixtureDetail(createPublicSupabase(), id));

export async function generateMetadata({ params }: RouteParams): Promise<Metadata> {
  const { id } = await params;
  const match = await loadMatch(id);
  if (!match) return { title: 'Match not found' };
  const { fixture, events } = match;
  const competition = getCompetitionDisplayName(fixture.competition_slug);
  const title = matchTitle(fixture, competition);
  const description = matchSummary(fixture, events, competition);
  const url = `/match/${fixture.id}`;
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { type: 'article', siteName: 'Footshorts', url, title, description },
  };
}

export default async function MatchPage({ params }: RouteParams) {
  const { id } = await params;
  const match = await loadMatch(id);
  if (!match) notFound();
  return <MatchView initial={match} />;
}
