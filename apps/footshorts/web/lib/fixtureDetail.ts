import type { SupabaseClient } from '@supabase/supabase-js';
import type { FixtureRow, FixtureEvent } from '@vismay/footshorts-viz/types';

// Same fixture projection useFixtures uses (team entities joined for crest/name),
// kept in sync so a fixture read here matches one read in a list.
const FIXTURE_COLS = `
  id, competition_slug, season, matchday, stage, phase, kickoff_at, status,
  home_score, away_score, home_team_name, away_team_name,
  home:entities!fixtures_home_team_id_fkey(id, slug, name, crest_url),
  away:entities!fixtures_away_team_id_fkey(id, slug, name, crest_url)
`;

const EVENT_COLS =
  'id, fixture_id, team_id, side, minute, extra_minute, type, detail, player_name, assist_name';

export type FixtureDetail = {
  fixture: FixtureRow;
  events: FixtureEvent[];
};

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Fixture ids are uuids; Postgres errors on anything else, so check first. */
export function isFixtureId(id: string): boolean {
  return UUID.test(id);
}

/**
 * A single fixture plus its event timeline (goals/cards/subs), by fixture id.
 * Null when there is no such fixture; throws when the database can't answer,
 * so callers never mistake an outage for a missing match. Used by the match
 * page on the server and by useFixtureDetail in the browser.
 */
export async function fetchFixtureDetail(
  db: SupabaseClient,
  fixtureId: string,
): Promise<FixtureDetail | null> {
  if (!isFixtureId(fixtureId)) return null;
  const [fixture, events] = await Promise.all([
    db.from('fixtures').select(FIXTURE_COLS).eq('id', fixtureId).maybeSingle(),
    db
      .from('fixture_events')
      .select(EVENT_COLS)
      .eq('fixture_id', fixtureId)
      .order('minute', { ascending: true }),
  ]);
  if (fixture.error) throw fixture.error;
  if (!fixture.data) return null;
  if (events.error) throw events.error;
  return {
    fixture: fixture.data as unknown as FixtureRow,
    events: (events.data ?? []) as FixtureEvent[],
  };
}
