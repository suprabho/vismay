'use client';

import { useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import {
  MatchRow,
  StandingsTable,
  formatSeason,
  groupFixturesByRound,
} from '@vismay/footshorts-viz/web';
import { EntityShareCards } from '@/components/EntityShareCards';
import { EntityPreview } from '@/components/preview/EntityPreview';
import { useEntity } from '@/lib/useEntity';
import { useCurrentSeason, useLeagueFixtures, type FixtureRow } from '@/lib/useFixtures';
import { useStandings, groupStandings } from '@/lib/useStandings';

type Tab = 'recent' | 'standings' | 'schedule';

const TAB_LABEL: Record<Tab, string> = {
  recent: 'Recent',
  standings: 'Standings',
  schedule: 'Schedule',
};

function Spinner() {
  return (
    <div className="flex items-center justify-center py-6">
      <div className="h-5 w-5 animate-spin rounded-full border-2 border-accent border-t-transparent" />
    </div>
  );
}

function SubHeading({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-muted">{children}</h3>
  );
}

function FixtureList({
  loading,
  data,
  emptyText,
}: {
  loading: boolean;
  data: FixtureRow[];
  emptyText: string;
}) {
  if (loading) return <Spinner />;
  if (data.length === 0) return <p className="text-sm text-muted">{emptyText}</p>;
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-surface">
      {data.map((f) => (
        <MatchRow key={f.id} fixture={f} />
      ))}
    </div>
  );
}

function TabBar({
  tabs,
  active,
  onChange,
}: {
  tabs: Tab[];
  active: Tab;
  onChange: (t: Tab) => void;
}) {
  return (
    <div className="mt-5 flex gap-1 border-b border-border">
      {tabs.map((t) => {
        const isActive = t === active;
        return (
          <button
            key={t}
            type="button"
            onClick={() => onChange(t)}
            className={`-mb-px whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-semibold transition-colors ${
              isActive
                ? 'border-accent text-text'
                : 'border-transparent text-muted hover:text-text'
            }`}
          >
            {TAB_LABEL[t]}
          </button>
        );
      })}
    </div>
  );
}

export default function LeaguePage() {
  const { slug } = useParams<{ slug: string }>();
  const [tab, setTab] = useState<Tab>('recent');

  const league = useEntity('league', slug);
  const standings = useStandings(slug);
  // Every fixture query below is scoped to the competition's current season —
  // the fixtures table keeps previous seasons, and an unscoped read serves them
  // as if they were live (last season's final under "Recent results", three
  // seasons of Matchday 1 stacked into one round under "Schedule").
  const season = useCurrentSeason(slug);
  const pastFixtures = useLeagueFixtures(slug, 'past', 10);
  const upcomingFixtures = useLeagueFixtures(slug, 'upcoming', 10);
  // Full schedule for the current season — feeds the Schedule tab. A complete
  // domestic season is ~380 fixtures, so cap well above that.
  const scheduleFixtures = useLeagueFixtures(slug, 'all', 500);

  const standingGroups = useMemo(
    () => (standings.data ? groupStandings(standings.data) : []),
    [standings.data],
  );
  const scheduleRounds = useMemo(
    () => groupFixturesByRound(scheduleFixtures.data ?? []),
    [scheduleFixtures.data],
  );

  // Tabs surface only when their data exists. Recent is always available and is
  // the default. (Knockout brackets are authored in admin as editorial assets
  // rather than auto-derived here — football-data's free feed carries no draw
  // linkage, so the tree can't be reconstructed reliably from fixtures.)
  const availableTabs = useMemo<Tab[]>(
    () => [
      'recent',
      ...(standingGroups.length > 0 ? (['standings'] as const) : []),
      ...(scheduleRounds.length > 0 ? (['schedule'] as const) : []),
    ],
    [standingGroups.length, scheduleRounds.length],
  );
  const activeTab: Tab = availableTabs.includes(tab) ? tab : 'recent';

  // "England · 2026/27" — naming the season on the page is half the fix: the
  // data was never wrong, it just wasn't saying which campaign it belonged to.
  const subtitle = [league.data?.country, season.data ? formatSeason(season.data) : null]
    .filter(Boolean)
    .join(' · ');

  if (league.isLoading) return <Spinner />;

  if (!league.data) {
    return (
      <main className="mx-auto max-w-2xl px-5 py-12 text-center">
        <p className="text-base text-text">League not found</p>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-2xl px-5 py-6">
      <header className="flex items-center gap-3">
        {league.data.crest_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={league.data.crest_url}
            alt=""
            className="h-11 w-11 object-contain"
          />
        ) : null}
        <div>
          <h1 className="text-2xl font-bold text-text">{league.data.name}</h1>
          {subtitle ? <p className="mt-0.5 text-xs text-muted">{subtitle}</p> : null}
        </div>
      </header>

      <EntityPreview type="league" slug={slug} entityId={league.data.id} />

      <EntityShareCards entityId={league.data.id} />

      <TabBar tabs={availableTabs} active={activeTab} onChange={setTab} />

      <div className="mt-6">
        {activeTab === 'recent' ? (
          <div className="space-y-6">
            <section>
              <SubHeading>Recent results</SubHeading>
              <FixtureList
                loading={pastFixtures.isLoading}
                data={pastFixtures.data ?? []}
                emptyText="No results yet this season."
              />
            </section>
            <section>
              <SubHeading>Upcoming</SubHeading>
              <FixtureList
                loading={upcomingFixtures.isLoading}
                data={upcomingFixtures.data ?? []}
                emptyText="No upcoming fixtures this season."
              />
            </section>
          </div>
        ) : null}

        {activeTab === 'standings' ? (
          standings.isLoading ? (
            <Spinner />
          ) : standingGroups.length > 0 ? (
            <div className="space-y-5">
              {standingGroups.map((group) => (
                <div key={group.label || 'overall'}>
                  {group.label ? <SubHeading>{group.label}</SubHeading> : null}
                  <StandingsTable rows={group.rows} />
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted">No standings yet.</p>
          )
        ) : null}

        {activeTab === 'schedule' ? (
          scheduleFixtures.isLoading ? (
            <Spinner />
          ) : scheduleRounds.length > 0 ? (
            <div className="space-y-5">
              {scheduleRounds.map((round) => (
                <div key={round.key}>
                  <SubHeading>{round.label}</SubHeading>
                  <div className="overflow-hidden rounded-xl border border-border bg-surface">
                    {round.fixtures.map((f) => (
                      <MatchRow key={f.id} fixture={f} />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted">No fixtures scheduled yet.</p>
          )
        ) : null}
      </div>
    </main>
  );
}
