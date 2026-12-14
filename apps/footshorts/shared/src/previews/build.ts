import { clubCode, competitionCode, competitionKind, competitionName, ordinal, shortName } from './names';
import { lineColour } from './palette';
import type {
  ClubRef,
  CompetitionPreviewData,
  LeaguePreviewData,
  PreviewKind,
  RecordItem,
  Result,
  TableRow,
  TableZone,
  TeamGame,
  TeamPreviewData,
  Tie,
} from './types';

/**
 * Pure builders: database rows in, the data a preview's widgets draw out.
 * No I/O and no clock (callers pass `now`), so they run the same in the web
 * route, the worker and the tests.
 */

// ── rows as the readers select them ────────────────────────────────────────

export interface RawEntity {
  id: string;
  type: 'team' | 'league' | 'player';
  slug: string;
  name: string;
  country: string | null;
  league_slug: string | null;
  crest_url: string | null;
  primary_color: string | null;
}

export interface RawFixture {
  id: string;
  competition_slug: string;
  season: string;
  matchday: number | null;
  stage: string | null;
  phase: string | null;
  kickoff_at: string;
  status: string;
  home_score: number | null;
  away_score: number | null;
  home_team_id: string | null;
  away_team_id: string | null;
  home_team_name: string | null;
  away_team_name: string | null;
}

export interface RawStanding {
  team_id: string;
  position: number;
  played: number;
  won: number;
  draw: number;
  lost: number;
  goals_for: number;
  goals_against: number;
  goal_difference: number;
  points: number;
  phase: string | null;
  group_label: string | null;
}

export interface RawGoal {
  fixture_id: string;
  side: 'home' | 'away' | null;
  minute: number;
  extra_minute: number | null;
  detail: string | null;
  player_name: string | null;
}

export type TeamIndex = Map<string, RawEntity>;

// ── basics ─────────────────────────────────────────────────────────────────

/** A finished match with a score: the only kind the widgets count. */
export type Played = RawFixture & { home_score: number; away_score: number };

export function isPlayed(f: RawFixture): f is Played {
  return f.status === 'finished' && f.home_score != null && f.away_score != null;
}

export const dayOf = (iso: string) => iso.slice(0, 10);

const byKickoff = (a: RawFixture, b: RawFixture) => (a.kickoff_at < b.kickoff_at ? -1 : a.kickoff_at > b.kickoff_at ? 1 : a.id < b.id ? -1 : 1);

export function played(fixtures: RawFixture[]): Played[] {
  return fixtures.filter(isPlayed).sort(byKickoff);
}

/** A side of a fixture as a stable key: the entity id, or the source label for an untracked club. */
function sideKey(f: RawFixture, side: 'home' | 'away'): string {
  return (side === 'home' ? f.home_team_id ?? f.home_team_name : f.away_team_id ?? f.away_team_name) ?? '?';
}

function sideName(f: RawFixture, side: 'home' | 'away', teams: TeamIndex): { name: string; slug: string | null; crestUrl: string | null } {
  const id = side === 'home' ? f.home_team_id : f.away_team_id;
  const t = id ? teams.get(id) : undefined;
  if (t) return { name: shortName(t.name, t.slug), slug: t.slug, crestUrl: t.crest_url };
  const raw = (side === 'home' ? f.home_team_name : f.away_team_name) ?? 'Unknown';
  return { name: shortName(raw), slug: null, crestUrl: null };
}

function clubRef(key: string, teams: TeamIndex, fallbackName?: string): ClubRef {
  const t = teams.get(key);
  if (t) return { id: t.id, slug: t.slug, name: shortName(t.name, t.slug), code: clubCode(t.name, t.slug), crestUrl: t.crest_url };
  const name = shortName(fallbackName ?? key);
  return { id: key, slug: null, name, code: clubCode(name), crestUrl: null };
}

// ── tables ─────────────────────────────────────────────────────────────────

interface Tally {
  key: string;
  name: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  gf: number;
  ga: number;
  pts: number;
  results: Result[];
  /** Points after each game. */
  points: number[];
}

/** Every side's running record over the matches given (already in kickoff order). 3/1/0, no deductions. */
function tally(matches: Played[]): Map<string, Tally> {
  const out = new Map<string, Tally>();
  const get = (key: string, name: string) => {
    let t = out.get(key);
    if (!t) {
      t = { key, name, played: 0, won: 0, drawn: 0, lost: 0, gf: 0, ga: 0, pts: 0, results: [], points: [] };
      out.set(key, t);
    }
    return t;
  };
  for (const m of matches) {
    const h = get(sideKey(m, 'home'), m.home_team_name ?? '');
    const a = get(sideKey(m, 'away'), m.away_team_name ?? '');
    const hr: Result = m.home_score > m.away_score ? 'W' : m.home_score < m.away_score ? 'L' : 'D';
    const ar: Result = hr === 'W' ? 'L' : hr === 'L' ? 'W' : 'D';
    for (const [t, r, gf, ga] of [[h, hr, m.home_score, m.away_score], [a, ar, m.away_score, m.home_score]] as const) {
      t.played++;
      t.gf += gf;
      t.ga += ga;
      if (r === 'W') { t.won++; t.pts += 3; } else if (r === 'D') { t.drawn++; t.pts += 1; } else t.lost++;
      t.results.push(r);
      t.points.push(t.pts);
    }
  }
  return out;
}

/** Points, then goal difference, goals scored, name: enough to place clubs mid-season. */
function rank(tallies: Iterable<Tally>): Tally[] {
  return [...tallies].sort((a, b) => b.pts - a.pts || b.gf - b.ga - (a.gf - a.ga) || b.gf - a.gf || a.name.localeCompare(b.name));
}

/**
 * A competition's table now: the official standings where we hold them (they
 * carry deductions and the league's own tie-breaks), every club's results in
 * order from the matches. Without standings the table is worked out from the
 * matches alone.
 */
export function buildTable(matches: Played[], standings: RawStanding[], teams: TeamIndex): TableRow[] {
  const tallies = tally(matches);
  if (standings.length) {
    return [...standings]
      .sort((a, b) => a.position - b.position)
      .map((s) => ({
        pos: s.position,
        club: clubRef(s.team_id, teams),
        played: s.played,
        won: s.won,
        drawn: s.draw,
        lost: s.lost,
        gf: s.goals_for,
        ga: s.goals_against,
        gd: s.goal_difference,
        pts: s.points,
        results: tallies.get(s.team_id)?.results ?? [],
      }));
  }
  return rank(tallies.values()).map((t, i) => ({
    pos: i + 1,
    club: clubRef(t.key, teams, t.name),
    played: t.played,
    won: t.won,
    drawn: t.drawn,
    lost: t.lost,
    gf: t.gf,
    ga: t.ga,
    gd: t.gf - t.ga,
    pts: t.pts,
    results: t.results,
  }));
}

/** Outcome lines for the tables we can state with confidence; none for a league whose rules we don't hold. */
function leagueZones(slug: string, teams: number): TableZone[] {
  const TOP: Record<string, number> = { 'premier-league': 4, 'primera-division': 4, 'serie-a': 4, bundesliga: 4, 'ligue-1': 4 };
  const DOWN: Record<string, number> = { 'premier-league': 3, 'primera-division': 3, 'serie-a': 3, bundesliga: 3, 'ligue-1': 3, championship: 3 };
  const zones: TableZone[] = [];
  if (TOP[slug]) zones.push({ after: TOP[slug]!, label: `Top ${TOP[slug]}: Champions League places` });
  if (slug === 'championship') zones.push({ after: 2, label: 'Top 2: automatic promotion' }, { after: 6, label: '3rd to 6th: play-offs' });
  if (DOWN[slug] && teams > DOWN[slug]!) zones.push({ after: teams - DOWN[slug]!, label: `Bottom ${DOWN[slug]}: ${slug === 'bundesliga' || slug === 'ligue-1' ? 'relegation and the play-off' : 'relegation'}` });
  return zones;
}

// ── season record ──────────────────────────────────────────────────────────

function biggestWin(matches: Played[], teams: TeamIndex): { score: string; note: string } | null {
  let best: Played | null = null;
  for (const m of matches) {
    const margin = Math.abs(m.home_score - m.away_score);
    if (!margin) continue;
    const bm = best ? Math.abs(best.home_score - best.away_score) : -1;
    if (margin > bm || (margin === bm && m.home_score + m.away_score > best!.home_score + best!.away_score)) best = m;
  }
  if (!best) return null;
  const winner = best.home_score > best.away_score ? 'home' : 'away';
  const loser = winner === 'home' ? 'away' : 'home';
  const hi = Math.max(best.home_score, best.away_score);
  const lo = Math.min(best.home_score, best.away_score);
  return { score: `${hi}–${lo}`, note: `${sideName(best, winner, teams).name} v ${sideName(best, loser, teams).name}` };
}

function competitionRecord(all: RawFixture[], matches: Played[], teams: TeamIndex): RecordItem[] {
  const goals = matches.reduce((n, m) => n + m.home_score + m.away_score, 0);
  const homeWins = matches.filter((m) => m.home_score > m.away_score).length;
  const total = all.filter((f) => f.status !== 'cancelled').length;
  const items: RecordItem[] = [
    { value: String(matches.length), label: total > matches.length ? `Games of ${total}` : 'Games' },
    { value: String(goals), label: 'Goals' },
    { value: matches.length ? (goals / matches.length).toFixed(2) : '0', label: 'Goals a game' },
  ];
  const big = biggestWin(matches, teams);
  if (big) items.push({ value: big.score, label: `Biggest win · ${big.note}` });
  else items.push({ value: matches.length ? `${Math.round((homeWins / matches.length) * 100)}%` : '0%', label: 'Home wins' });
  return items;
}

// ── league ─────────────────────────────────────────────────────────────────

/** How many clubs the race draws in colour. */
const RACE_CLUBS = 5;

export function buildLeagueData(input: {
  slug: string;
  ground: string;
  fixtures: RawFixture[];
  standings: RawStanding[];
  teams: TeamIndex;
}): LeaguePreviewData {
  const { slug, ground, fixtures, standings, teams } = input;
  const matches = played(fixtures);
  const table = buildTable(matches, standings.filter((s) => s.phase !== 'knockout'), teams);
  const tallies = tally(matches);

  const taken: string[] = [];
  const race = table.slice(0, RACE_CLUBS).map((row) => {
    const colour = lineColour(teams.get(row.club.id)?.primary_color, ground, taken);
    taken.push(colour);
    return { club: row.club, colour, points: tallies.get(row.club.id)?.points ?? [] };
  });
  const raced = new Set(race.map((r) => r.club.id));
  const field = table.filter((r) => !raced.has(r.club.id)).map((r) => tallies.get(r.club.id)?.points ?? []);

  // Who led when each match day closed: the table over every match up to that day.
  const lead: LeaguePreviewData['lead'] = [];
  const days = [...new Set(matches.map((m) => dayOf(m.kickoff_at)))];
  let upto = 0;
  const running: Played[] = [];
  for (const d of days) {
    while (upto < matches.length && dayOf(matches[upto]!.kickoff_at) <= d) running.push(matches[upto++]!);
    const top = rank(tally(running).values())[0];
    if (top) lead.push({ date: d, clubId: top.key });
  }
  const dayCount = new Map<string, number>();
  for (const l of lead) dayCount.set(l.clubId, (dayCount.get(l.clubId) ?? 0) + 1);
  const leaderTaken = [...taken];
  const leaders = [...dayCount.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([id, n]) => {
      const inRace = race.find((r) => r.club.id === id);
      const colour = inRace?.colour ?? lineColour(teams.get(id)?.primary_color, ground, leaderTaken);
      if (!inRace) leaderTaken.push(colour);
      return { club: clubRef(id, teams), colour, days: n };
    });

  const clubs = table.length || tallies.size;
  const perClub = clubs ? Math.round((fixtures.filter((f) => f.status !== 'cancelled').length * 2) / clubs) : 0;
  return {
    rounds: Math.max(perClub, ...table.map((r) => r.played), 1),
    race,
    field,
    lead,
    leaders,
    record: competitionRecord(fixtures, matches, teams),
    table,
    zones: leagueZones(slug, table.length),
  };
}

// ── team ───────────────────────────────────────────────────────────────────

function monthsBetween(first: string, last: string): string[] {
  const out: string[] = [];
  let [y, m] = [Number(first.slice(0, 4)), Number(first.slice(5, 7))];
  const [ly, lm] = [Number(last.slice(0, 4)), Number(last.slice(5, 7))];
  while ((y < ly || (y === ly && m <= lm)) && out.length < 12) {
    out.push(`${y}-${String(m).padStart(2, '0')}`);
    if (++m > 12) { m = 1; y++; }
  }
  return out;
}

export function buildTeamData(input: {
  team: RawEntity;
  league: RawEntity | null;
  /** Every fixture of the team's league this season (empty when it has none). */
  leagueFixtures: RawFixture[];
  /** Every fixture the team plays this season, all competitions. */
  teamFixtures: RawFixture[];
  standings: RawStanding[];
  teams: TeamIndex;
}): TeamPreviewData {
  const { team, league, leagueFixtures, teamFixtures, standings, teams } = input;
  const leagueMatches = played(leagueFixtures);
  const mine = played(teamFixtures);

  const games: TeamGame[] = mine.map((m) => {
    const home = m.home_team_id === team.id;
    const opp = sideName(m, home ? 'away' : 'home', teams);
    const gf = home ? m.home_score : m.away_score;
    const ga = home ? m.away_score : m.home_score;
    return {
      id: m.id,
      date: dayOf(m.kickoff_at),
      competition: m.competition_slug,
      competitionKind: competitionKind(m.competition_slug),
      home,
      opponent: { name: opp.name, code: clubCode(opp.name, opp.slug) },
      gf,
      ga,
      result: gf > ga ? 'W' : gf < ga ? 'L' : 'D',
    };
  });

  // Position after each league game: the table over every league match played by then.
  const climb: TeamPreviewData['climb'] = [];
  const myLeague = leagueMatches.filter((m) => m.home_team_id === team.id || m.away_team_id === team.id);
  let upto = 0;
  const running: Played[] = [];
  myLeague.forEach((g, i) => {
    while (upto < leagueMatches.length && leagueMatches[upto]!.kickoff_at <= g.kickoff_at) running.push(leagueMatches[upto++]!);
    const pos = rank(tally(running).values()).findIndex((t) => t.key === team.id) + 1;
    if (pos > 0) climb.push({ n: i + 1, date: dayOf(g.kickoff_at), pos });
  });

  const table = league ? buildTable(leagueMatches, standings.filter((s) => s.phase !== 'knockout'), teams) : [];
  const row = table.find((r) => r.club.id === team.id) ?? null;
  // The official table places the club where the league does (deductions, its tie-breaks): end the climb there.
  if (row && climb.length) climb[climb.length - 1]!.pos = row.pos;

  const leagueName = league ? competitionName(league.slug, league.name) : null;
  const leagueCode = league ? competitionCode(league.slug) : null;
  const record: RecordItem[] = row && leagueName
    ? [
        { value: ordinal(row.pos), label: leagueName },
        { value: String(row.pts), label: `${leagueCode} points` },
        { value: `${row.gf}:${row.ga}`, label: 'League goals' },
        { value: `${row.won}-${row.drawn}-${row.lost}`, label: 'League W-D-L' },
      ]
    : (() => {
        const w = games.filter((g) => g.result === 'W').length;
        const d = games.filter((g) => g.result === 'D').length;
        return [
          { value: String(games.length), label: 'Games' },
          { value: `${w}-${d}-${games.length - w - d}`, label: 'W-D-L' },
          { value: `${games.reduce((n, g) => n + g.gf, 0)}:${games.reduce((n, g) => n + g.ga, 0)}`, label: 'Goals' },
        ];
      })();

  const side = (home: boolean) => {
    const gs = games.filter((g) => g.competitionKind === 'league' && g.home === home);
    return {
      played: gs.length,
      won: gs.filter((g) => g.result === 'W').length,
      drawn: gs.filter((g) => g.result === 'D').length,
      lost: gs.filter((g) => g.result === 'L').length,
      gf: gs.reduce((n, g) => n + g.gf, 0),
      ga: gs.reduce((n, g) => n + g.ga, 0),
    };
  };

  let neighbours: TableRow[] = [];
  if (row) {
    const at = table.indexOf(row);
    const start = Math.max(0, Math.min(at - 2, table.length - 5));
    neighbours = table.slice(start, start + 5);
  }

  const dated = teamFixtures.filter((f) => f.status !== 'cancelled').map((f) => dayOf(f.kickoff_at)).sort();
  const months = dated.length ? monthsBetween(dated[0]!, dated[dated.length - 1]!) : [];
  const upcoming = teamFixtures
    .filter((f) => f.status === 'scheduled' || f.status === 'live')
    .sort(byKickoff)
    .map((f) => ({ date: dayOf(f.kickoff_at), competitionKind: competitionKind(f.competition_slug) }));

  return {
    league: league && leagueName && leagueCode ? { slug: league.slug, name: leagueName, code: leagueCode, teams: table.length } : null,
    climb,
    months,
    games,
    upcoming,
    record,
    split: league && myLeague.length ? { home: side(true), away: side(false) } : null,
    neighbours,
  };
}

// ── competition ────────────────────────────────────────────────────────────

const KNOCKOUT_STAGES: Array<[stage: string, label: string]> = [
  ['PRELIMINARY_ROUND', 'Preliminary round'],
  ['QUALIFICATION', 'Qualifying'],
  ['PLAYOFFS', 'Knockout play-offs'],
  ['KNOCKOUT_PLAYOFFS', 'Knockout play-offs'],
  ['LAST_64', 'Round of 64'],
  ['LAST_32', 'Round of 32'],
  ['LAST_16', 'Round of 16'],
  ['QUARTER_FINALS', 'Quarter-finals'],
  ['SEMI_FINALS', 'Semi-finals'],
  ['THIRD_PLACE', 'Third place'],
  ['FINAL', 'Final'],
];

export function isKnockout(f: RawFixture): boolean {
  return f.phase === 'knockout' || KNOCKOUT_STAGES.some(([s]) => s === f.stage);
}

function buildRounds(fixtures: RawFixture[], teams: TeamIndex): CompetitionPreviewData['rounds'] {
  const knock = fixtures.filter((f) => isKnockout(f) && f.status !== 'cancelled').sort(byKickoff);
  const byStage = new Map<string, RawFixture[]>();
  for (const f of knock) {
    const s = f.stage ?? 'KNOCKOUT';
    byStage.set(s, [...(byStage.get(s) ?? []), f]);
  }
  const order = (s: string) => {
    const i = KNOCKOUT_STAGES.findIndex(([k]) => k === s);
    return i < 0 ? KNOCKOUT_STAGES.length : i;
  };
  return [...byStage.entries()]
    .sort((a, b) => order(a[0]) - order(b[0]))
    .map(([stage, list]) => {
      const pairs = new Map<string, RawFixture[]>();
      for (const f of list) {
        const key = [sideKey(f, 'home'), sideKey(f, 'away')].sort().join('|');
        pairs.set(key, [...(pairs.get(key) ?? []), f]);
      }
      const ties: Tie[] = [...pairs.values()].map((legs) => {
        const first = legs[0]!;
        const h = sideName(first, 'home', teams);
        const a = sideName(first, 'away', teams);
        const firstHome = sideKey(first, 'home');
        let agg: [number, number] | null = null;
        const outLegs = legs.map((l) => {
          const same = sideKey(l, 'home') === firstHome;
          const hs = isPlayed(l) ? (same ? l.home_score : l.away_score) : null;
          const as = isPlayed(l) ? (same ? l.away_score : l.home_score) : null;
          if (hs != null && as != null) agg = [(agg?.[0] ?? 0) + hs, (agg?.[1] ?? 0) + as];
          return { date: dayOf(l.kickoff_at), home: hs, away: as };
        });
        return {
          home: { name: h.name, code: clubCode(h.name, h.slug), crestUrl: h.crestUrl },
          away: { name: a.name, code: clubCode(a.name, a.slug), crestUrl: a.crestUrl },
          legs: outLegs,
          aggregate: agg,
        };
      });
      return { stage, label: KNOCKOUT_STAGES.find(([k]) => k === stage)?.[1] ?? stage.replace(/_/g, ' ').toLowerCase(), ties };
    });
}

export function buildCompetitionData(input: {
  slug: string;
  fixtures: RawFixture[];
  standings: RawStanding[];
  teams: TeamIndex;
}): CompetitionPreviewData {
  const { slug, fixtures, standings, teams } = input;
  const matches = played(fixtures);
  const tableMatches = matches.filter((m) => !isKnockout(m));
  const tableStandings = standings.filter((s) => s.phase !== 'knockout');

  const tables: CompetitionPreviewData['tables'] = [];
  const labels = [...new Set(tableStandings.map((s) => s.group_label ?? ''))].sort();
  if (labels.length > 1) {
    // Group-stage formats: one table per group, results from that group's clubs' matches.
    for (const label of labels) {
      const rows = tableStandings.filter((s) => (s.group_label ?? '') === label);
      const ids = new Set(rows.map((r) => r.team_id));
      const groupMatches = tableMatches.filter((m) => ids.has(sideKey(m, 'home')) && ids.has(sideKey(m, 'away')));
      tables.push({ label, rows: buildTable(groupMatches, rows, teams), zones: [] });
    }
  } else if (tableStandings.length || tableMatches.length) {
    const rows = buildTable(tableMatches, tableStandings, teams);
    // The 36-club league phase: top eight straight to the last 16, the next sixteen to the play-offs.
    const zones: TableZone[] = rows.length === 36 && /champions-league|europa-league|conference-league/.test(slug)
      ? [{ after: 8, label: 'Top 8: round of 16' }, { after: 24, label: '9th to 24th: knockout play-offs' }]
      : [];
    tables.push({ label: rows.length === 36 ? 'League phase' : labels[0] && labels[0] !== 'Matchday' ? labels[0] : 'Table', rows, zones });
  }

  const countries = new Map<string, Set<string>>();
  for (const f of fixtures) {
    for (const id of [f.home_team_id, f.away_team_id]) {
      const t = id ? teams.get(id) : undefined;
      if (t?.country) countries.set(t.country, (countries.get(t.country) ?? new Set()).add(t.id));
    }
  }
  const byCountry = [...countries.entries()]
    .map(([country, ids]) => ({ country, clubs: ids.size }))
    .sort((a, b) => b.clubs - a.clubs || a.country.localeCompare(b.country));
  // Clubs by country says something in a club competition; in a tournament of nations it is one square each.
  const field = byCountry.some((f) => f.clubs > 1) ? byCountry : [];

  return { tables, rounds: buildRounds(fixtures, teams), field, record: competitionRecord(fixtures, matches, teams) };
}

// ── when is an edition due ─────────────────────────────────────────────────

/** How long after kickoff a match can still be in play (extra time, a slow score refresh). */
const IN_PLAY_MS = 150 * 60 * 1000;
/** A league waits for the day's later kickoffs: nothing due while another match starts within this. */
const SLATE_GAP_MS = 3 * 60 * 60 * 1000;

export interface PreviewScope {
  kind: PreviewKind;
  season: string;
  /** Finished matches in scope. */
  matchesPlayed: number;
  /** Kickoff of the latest finished match, or null before the first. */
  asOf: string | null;
  /** A match in scope is being played, or (league / competition) the day's slate isn't over. */
  unsettled: boolean;
}

export function summariseScope(kind: PreviewKind, season: string, fixtures: RawFixture[], now: Date): PreviewScope {
  const done = played(fixtures);
  const t = now.getTime();
  const unsettled = fixtures.some((f) => {
    if (f.status === 'finished' || f.status === 'postponed' || f.status === 'cancelled') return false;
    const k = new Date(f.kickoff_at).getTime();
    if (f.status === 'live') return true;
    if (k <= t && t - k < IN_PLAY_MS) return true;
    return kind !== 'team' && k > t && k - t < SLATE_GAP_MS;
  });
  return { kind, season, matchesPlayed: done.length, asOf: done.length ? done[done.length - 1]!.kickoff_at : null, unsettled };
}

/**
 * Whether a page needs a new edition: there is something to preview, the
 * subject has played since the latest edition was written, and no match in
 * scope is still running (an edition written at half-time would be stale by
 * full-time, and each one is kept forever).
 */
export function editionDue(latest: { season: string; matchesPlayed: number } | null, scope: PreviewScope): boolean {
  if (scope.matchesPlayed === 0) return false;
  if (!latest || latest.season !== scope.season) return !scope.unsettled || !latest;
  if (scope.matchesPlayed <= latest.matchesPlayed) return false;
  return !scope.unsettled;
}
