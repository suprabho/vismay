'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { MatchRow, MatchTimeline, getCompetitionDisplayName } from '@vismay/footshorts-viz/web';
import type { EventTypeFilter } from '@vismay/footshorts-viz/web';
import type { FixtureDetail } from '@/lib/fixtureDetail';
import { matchHeading, matchSummary } from '@/lib/matchText';
import { useFixtureDetail } from '@/lib/useFixtureDetail';

// Timeline filter tabs (value → label). Values mirror FixtureEventType; 'subst'
// is the type value even though the tab reads "Subs".
const FILTER_TABS: ReadonlyArray<[EventTypeFilter, string]> = [
  ['all', 'All'],
  ['goal', 'Goals'],
  ['card', 'Cards'],
  ['subst', 'Subs'],
];

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-6">
      <h2 className="mb-3 text-base font-semibold text-text">{title}</h2>
      {children}
    </section>
  );
}

function kickoffLine(iso: string): string {
  const d = new Date(iso);
  // UTC, deterministic for SSR — MatchRow localizes the hero time itself.
  return `${d.toISOString().slice(0, 10)} · ${d.toISOString().slice(11, 16)} UTC`;
}

// Filter-aware empty copy: "No goals in this match" reads better than the generic
// "No event data" when the match has events but none of the filtered type.
function timelineEmptyText(isFinished: boolean, filter: EventTypeFilter): string {
  if (!isFinished) return 'Events appear once the match is finished.';
  if (filter === 'goal') return 'No goals in this match.';
  if (filter === 'card') return 'No cards in this match.';
  if (filter === 'subst') return 'No substitutions in this match.';
  return 'No event data for this match yet.';
}

/**
 * The match page's content. Rendered on the server with the match already
 * loaded (./page), then kept fresh in the browser.
 */
export default function MatchView({ initial }: { initial: FixtureDetail }) {
  const router = useRouter();
  const [filter, setFilter] = useState<EventTypeFilter>('all');
  const { data } = useFixtureDetail(initial.fixture.id, initial);
  // A refresh that finds nothing keeps the match we already have on screen.
  const { fixture, events } = data ?? initial;
  const competition = getCompetitionDisplayName(fixture.competition_slug);
  const meta = [
    competition,
    fixture.matchday != null ? `Matchday ${fixture.matchday}` : null,
    kickoffLine(fixture.kickoff_at),
  ]
    .filter(Boolean)
    .join(' · ');

  const isFinished = fixture.status === 'finished';

  return (
    <main className="mx-auto max-w-2xl px-5 py-6">
      <button
        type="button"
        onClick={() => router.back()}
        className="mb-4 text-sm text-accent transition-opacity hover:opacity-80"
      >
        ← Back
      </button>
      <header className="mb-4">
        <Link href={`/league/${fixture.competition_slug}`} className="text-xs text-accent">
          {competition}
        </Link>
        <h1 className="mt-1 text-lg font-semibold text-text">{matchHeading(fixture)}</h1>
        <p className="mt-1 text-xs text-muted">{meta}</p>
      </header>

      {/* Scoreboard hero — reuses the expanded MatchRow (stacked crests + score). */}
      <div className="overflow-hidden rounded-xl border border-border bg-surface">
        <MatchRow fixture={fixture} variant="expanded" />
      </div>
      <p className="mt-3 text-sm leading-relaxed text-muted">{matchSummary(fixture, events, competition)}</p>

      <Section title="Timeline">
        <div className="mb-3 flex gap-2">
          {FILTER_TABS.map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setFilter(value)}
              className={`rounded-md px-3 py-1 text-xs transition-colors ${
                filter === value
                  ? 'bg-accent text-surface'
                  : 'border border-border text-text hover:bg-border'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="rounded-xl border border-border bg-surface px-4 py-2">
          <MatchTimeline
            events={events}
            filter={filter}
            emptyText={timelineEmptyText(isFinished, filter)}
          />
        </div>
      </Section>
    </main>
  );
}
