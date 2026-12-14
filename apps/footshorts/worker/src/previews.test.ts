/**
 * Page previews: the data builders, the editorial checks, and the edition
 * lifecycle (due / claim / store) against an in-memory database.
 *
 *   pnpm --filter @footshorts/worker previews:test
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  buildLeagueData,
  buildTeamData,
  editionDue,
  summariseScope,
  type RawEntity,
  type RawFixture,
  type TeamIndex,
} from '@footshorts/shared/previews/build';
import { checkEditorial, leagueBrief, teamBrief, type EditorialAnswer } from '@footshorts/shared/previews/editorial';
import { ensurePreview, type GenerateEditorial } from '@footshorts/shared/previews/server';
import { calendarMonth, clubCode, contrast, leadRuns, shortName, statParts, PreviewContentSchema } from '@footshorts/shared/previews';
import { groundOf, previewPalette } from '@footshorts/shared/previews/palette';

// ── a small league ─────────────────────────────────────────────────────────

const LEAGUE: RawEntity = { id: 'L', type: 'league', slug: 'premier-league', name: 'Premier League', country: 'England', league_slug: null, crest_url: null, primary_color: '#3D195B' };
const club = (id: string, name: string, colour: string): RawEntity => ({ id, type: 'team', slug: name.toLowerCase().replace(/ /g, '-'), name: `${name} FC`, country: 'England', league_slug: 'premier-league', crest_url: null, primary_color: colour });
const CLUBS = [club('A', 'Arsenal', '#CE1143'), club('B', 'Brighton', '#0057B8'), club('C', 'Chelsea', '#034594'), club('D', 'Derby', '#111111')];
const TEAMS: TeamIndex = new Map(CLUBS.map((c) => [c.id, c]));

let seq = 0;
function fixture(day: string, home: string, away: string, score: [number, number] | null, extra: Partial<RawFixture> = {}): RawFixture {
  return {
    id: `f${++seq}`,
    competition_slug: 'premier-league',
    season: '26-27',
    matchday: null,
    stage: 'REGULAR_SEASON',
    phase: 'league',
    kickoff_at: `${day}T15:00:00+00:00`,
    status: score ? 'finished' : 'scheduled',
    home_score: score?.[0] ?? null,
    away_score: score?.[1] ?? null,
    home_team_id: home,
    away_team_id: away,
    home_team_name: null,
    away_team_name: null,
    ...extra,
  };
}

/** Three rounds played, one to come. Arsenal win all three; Derby lose all three. */
function season(): RawFixture[] {
  seq = 0;
  return [
    fixture('2026-08-15', 'A', 'B', [2, 0]),
    fixture('2026-08-15', 'C', 'D', [1, 0]),
    fixture('2026-08-22', 'B', 'C', [1, 1]),
    fixture('2026-08-22', 'D', 'A', [0, 3]),
    fixture('2026-08-29', 'A', 'C', [1, 0]),
    fixture('2026-08-29', 'B', 'D', [4, 1]),
    fixture('2026-09-12', 'C', 'A', null),
    fixture('2026-09-12', 'D', 'B', null),
  ];
}

test('names: registered names become what a fan says', () => {
  assert.equal(shortName('Arsenal FC', 'arsenal'), 'Arsenal');
  assert.equal(shortName('FC Internazionale Milano', 'internazionale-milano'), 'Inter');
  assert.equal(shortName('1. FSV Mainz 05'), 'Mainz');
  assert.equal(shortName('ŠK Slovan Bratislava'), 'Slovan Bratislava');
  assert.equal(clubCode('Manchester City FC', 'manchester-city'), 'MCI');
  assert.equal(clubCode('West Bromwich Albion'), 'WBA');
  assert.equal(clubCode('Everton FC'), 'EVE');
});

test('league data: table, race, lead and record come from the matches', () => {
  const data = buildLeagueData({ slug: 'premier-league', ground: previewPalette(null, 'premier-league').ground, fixtures: season(), standings: [], teams: TEAMS });
  assert.deepEqual(data.table.map((r) => [r.club.name, r.pts]), [['Arsenal', 9], ['Brighton', 4], ['Chelsea', 4], ['Derby', 0]]);
  assert.deepEqual(data.table[0]!.results, ['W', 'W', 'W']);
  assert.deepEqual(data.race[0]!.points, [3, 6, 9]);
  // Chelsea and Arsenal both won on day one; Arsenal lead on goal difference, and on every day after.
  assert.deepEqual(data.lead.map((l) => l.clubId), ['A', 'A', 'A']);
  assert.deepEqual(data.leaders.map((l) => [l.club.name, l.days]), [['Arsenal', 3]]);
  assert.equal(data.rounds, 4);
  assert.equal(data.record[0]!.value, '6');
  assert.equal(data.record[0]!.label, 'Games of 8');
  assert.equal(leadRuns(data.lead).length, 1);
});

test('league data: the official standings win over the worked-out table', () => {
  // A points deduction the matches can't know about: Arsenal docked to third.
  const standings = [
    { team_id: 'B', position: 1, played: 3, won: 1, draw: 1, lost: 1, goals_for: 5, goals_against: 4, goal_difference: 1, points: 4, phase: 'league', group_label: '' },
    { team_id: 'C', position: 2, played: 3, won: 1, draw: 1, lost: 1, goals_for: 2, goals_against: 2, goal_difference: 0, points: 4, phase: 'league', group_label: '' },
    { team_id: 'A', position: 3, played: 3, won: 3, draw: 0, lost: 0, goals_for: 6, goals_against: 0, goal_difference: 6, points: 3, phase: 'league', group_label: '' },
    { team_id: 'D', position: 4, played: 3, won: 0, draw: 0, lost: 3, goals_for: 1, goals_against: 8, goal_difference: -7, points: 0, phase: 'league', group_label: '' },
  ];
  const data = buildLeagueData({ slug: 'premier-league', ground: '#3B1C6B', fixtures: season(), standings, teams: TEAMS });
  assert.deepEqual(data.table.map((r) => r.club.name), ['Brighton', 'Chelsea', 'Arsenal', 'Derby']);
  assert.deepEqual(data.table[2]!.results, ['W', 'W', 'W']);
  const team = buildTeamData({ team: CLUBS[0]!, league: LEAGUE, leagueFixtures: season(), teamFixtures: season().filter((f) => f.home_team_id === 'A' || f.away_team_id === 'A'), standings, teams: TEAMS });
  // The climb ends where the league places them, not where three wins would.
  assert.equal(team.climb[team.climb.length - 1]!.pos, 3);
  assert.equal(team.record[0]!.value, '3rd');
});

test('team data: climb, calendar, record and split', () => {
  const all = season();
  const mine = all.filter((f) => f.home_team_id === 'D' || f.away_team_id === 'D');
  const data = buildTeamData({ team: CLUBS[3]!, league: LEAGUE, leagueFixtures: all, teamFixtures: mine, standings: [], teams: TEAMS });
  assert.deepEqual(data.climb.map((c) => c.pos), [3, 4, 4]);
  assert.deepEqual(data.games.map((g) => `${g.home ? 'H' : 'A'} ${g.opponent.name} ${g.gf}-${g.ga} ${g.result}`), ['A Chelsea 0-1 L', 'H Arsenal 0-3 L', 'A Brighton 1-4 L']);
  assert.deepEqual(data.months, ['2026-08', '2026-09']);
  assert.equal(data.upcoming.length, 1);
  assert.deepEqual(data.record.map((r) => r.value), ['4th', '0', '1:8', '0-0-3']);
  assert.deepEqual(data.split?.away, { played: 2, won: 0, drawn: 0, lost: 2, gf: 1, ga: 5 });
  assert.deepEqual(data.neighbours.map((r) => r.club.name), ['Arsenal', 'Brighton', 'Chelsea', 'Derby']);
});

test('an edition is due once the subject has played again and nothing is in play', () => {
  const all = season();
  const after = new Date('2026-09-01T10:00:00Z');
  const scope = summariseScope('league', '26-27', all, after);
  assert.equal(scope.matchesPlayed, 6);
  assert.equal(scope.asOf, '2026-08-29T15:00:00+00:00');
  assert.equal(editionDue(null, scope), true);
  assert.equal(editionDue({ season: '26-27', matchesPlayed: 6 }, scope), false);
  assert.equal(editionDue({ season: '26-27', matchesPlayed: 4 }, scope), true);
  assert.equal(editionDue({ season: '25-26', matchesPlayed: 380 }, scope), true);

  // During the next round: a league waits for the slate, and for a match that has kicked off but not finished.
  const before = summariseScope('league', '26-27', all, new Date('2026-09-12T13:30:00Z'));
  assert.equal(before.unsettled, true);
  const during = summariseScope('league', '26-27', all, new Date('2026-09-12T16:00:00Z'));
  assert.equal(during.unsettled, true);
  assert.equal(editionDue({ season: '26-27', matchesPlayed: 4 }, during), false);
  // A page with no edition at all gets its first one even then.
  assert.equal(editionDue(null, during), true);
  // A club's own page only waits for the club's own match.
  const derby = all.filter((f) => f.home_team_id === 'D' || f.away_team_id === 'D');
  assert.equal(summariseScope('team', '26-27', derby, new Date('2026-09-12T13:30:00Z')).unsettled, false);
  assert.equal(summariseScope('team', '26-27', derby, new Date('2026-09-12T16:00:00Z')).unsettled, true);
  // Nothing played, nothing to preview.
  assert.equal(editionDue(null, summariseScope('league', '26-27', all.filter((f) => f.status !== 'finished'), after)), false);
});

// ── the editorial checks ───────────────────────────────────────────────────

function arsenalBrief() {
  const all = season();
  const mine = all.filter((f) => f.home_team_id === 'A' || f.away_team_id === 'A');
  const data = buildTeamData({ team: CLUBS[0]!, league: LEAGUE, leagueFixtures: all, teamFixtures: mine, standings: [], teams: TEAMS });
  const goals = new Map([[mine[0]!.id, [
    { fixture_id: mine[0]!.id, side: 'home' as const, minute: 12, extra_minute: null, detail: 'Normal Goal', player_name: 'B. Saka' },
    { fixture_id: mine[0]!.id, side: 'home' as const, minute: 70, extra_minute: null, detail: 'Penalty', player_name: 'M. Ødegaard' },
  ]]]);
  const subject = { id: 'A', type: 'team' as const, slug: 'arsenal', name: 'Arsenal FC', shortName: 'Arsenal', code: 'ARS', crestUrl: null, country: 'England' };
  return { brief: teamBrief({ subject, seasonLabel: '2026/27', asOf: '2026-08-29', data, goals, nextFixture: null }), mine };
}

test('the brief names scorers only when the events account for the score', () => {
  const { brief, mine } = arsenalBrief();
  assert.match(brief.facts, /B\. Saka 12', M\. Ødegaard 70' pen/);
  assert.ok(brief.stats.some((s) => s.id === 'points' && s.value === '9 pts'));
  assert.ok(brief.stats.some((s) => s.id === 'lead' && s.value === '5 points'));
  // One goal event for a 3-0 win: partial coverage, so nobody is named for that match.
  const partial = new Map([[mine[1]!.id, [{ fixture_id: mine[1]!.id, side: 'away' as const, minute: 5, extra_minute: null, detail: null, player_name: 'K. Havertz' }]]]);
  const data = buildTeamData({ team: CLUBS[0]!, league: LEAGUE, leagueFixtures: season(), teamFixtures: mine, standings: [], teams: TEAMS });
  const second = teamBrief({ subject: brief.subject, seasonLabel: '2026/27', asOf: '2026-08-29', data, goals: partial, nextFixture: null });
  assert.doesNotMatch(second.facts, /Havertz/);
});

test('an answer that holds to the brief becomes the editorial', () => {
  const { brief, mine } = arsenalBrief();
  const answer: EditorialAnswer = {
    headline: 'Three From Three.',
    statId: 'points',
    story: 'Arsenal have won all 3 league games without conceding and lead Brighton by 5 points.',
    moments: [
      { fixtureId: mine[1]!.id, text: 'Won 3-0 at Derby to stay 1st.' },
      { fixtureId: mine[0]!.id, text: 'B. Saka and M. Ødegaard scored in a 2-0 win over Brighton' },
    ],
  };
  const checked = checkEditorial(answer, brief);
  assert.deepEqual(checked.problems, []);
  assert.equal(checked.editorial?.headline, 'Three From Three');
  assert.deepEqual(checked.editorial?.storyStat, { id: 'points', value: '9 pts', label: 'From 3 league games' });
  // Moments come back in date order, dated from the fixture, not from the model.
  assert.deepEqual(checked.editorial?.moments.map((m) => m.date), ['2026-08-15', '2026-08-22']);
});

test('an answer that strays from the brief is sent back with what broke', () => {
  const { brief, mine } = arsenalBrief();
  const base: EditorialAnswer = { headline: 'Three From Three', statId: 'points', story: 'Arsenal have won all 3 league games.', moments: [] };
  const problems = (patch: Partial<EditorialAnswer>) => checkEditorial({ ...base, ...patch }, brief).problems.join(' ');

  assert.match(problems({ story: 'Arsenal have 40 points and lead by 17.' }), /not in the facts: 40, 17/);
  assert.match(problems({ story: 'Arsenal have won all 3 games thanks to Declan Rice.' }), /names are not in the facts: Declan, Rice/);
  assert.match(problems({ statId: 'xg' }), /not one of the candidates/);
  assert.match(problems({ headline: 'The Longest Possible Headline That Does Not Fit Two Lines' }), /limit is 40/);
  assert.match(problems({ headline: 'Arsenal: Perfect' }), /colon/);
  assert.match(problems({ story: Array.from({ length: 41 }, () => 'won').join(' ') }), /41 words/);
  assert.match(problems({ moments: [{ fixtureId: 'nope', text: 'Something happened' }] }), /not a match in the facts/);
  assert.match(problems({ moments: [{ fixtureId: mine[0]!.id, text: 'x'.repeat(80) }] }), /limit is 72/);
  assert.match(problems({ story: 'Arsenal have won all 3 games — a perfect start.' }), /dashes/);
  // A sentence's first word is capitalised whatever it is; it isn't mistaken for a name.
  assert.equal(problems({ story: 'Nobody has scored against them. Brighton are 2nd.' }), '');
});

test('a story a few words long is a soft miss: kept, with a note to tighten it', () => {
  const { brief } = arsenalBrief();
  const story = Array.from({ length: 33 }, () => 'won').join(' ');
  const checked = checkEditorial({ headline: 'Three From Three', statId: 'points', story, moments: [] }, brief);
  assert.deepEqual(checked.problems, []);
  assert.equal(checked.editorial?.story, story);
  assert.match(checked.notes.join(' '), /33 words; the limit is 30/);
});

test('league brief: the gap, the leaders and the matches to cite', () => {
  const all = season();
  const data = buildLeagueData({ slug: 'premier-league', ground: '#3B1C6B', fixtures: all, standings: [], teams: TEAMS });
  const subject = { id: 'L', type: 'league' as const, slug: 'premier-league', name: 'Premier League', shortName: 'Premier League', code: 'PL', crestUrl: null, country: 'England' };
  const brief = leagueBrief({ subject, seasonLabel: '2026/27', asOf: '2026-08-29', data, fixtures: all, teams: TEAMS, goals: new Map() });
  assert.match(brief.facts, /Arsenal lead Brighton by 5 points/);
  assert.ok(brief.stats.some((s) => s.id === 'gap' && s.value === '5 points'));
  assert.equal(brief.moments.length, 6);
});

// ── layout and colour ──────────────────────────────────────────────────────

test('layout helpers', () => {
  assert.deepEqual(statParts('30 pts'), ['30', 'pts']);
  assert.deepEqual(statParts('18th → 6th'), ['18th', '→ 6th']);
  assert.deepEqual(statParts('+13'), ['+13', '']);
  const dec = calendarMonth('2026-12');
  assert.equal(dec.label, 'DEC');
  assert.equal(dec.days.length, 31);
  // 1 December 2026 is a Tuesday: second column of a Monday-first week.
  assert.deepEqual(dec.days[0], { date: '2026-12-01', col: 1, row: 0 });
  assert.deepEqual(leadRuns([{ date: 'a', clubId: 'x' }, { date: 'b', clubId: 'x' }, { date: 'c', clubId: 'y' }]).map((r) => [r.clubId, r.from, r.to]), [['x', 0, 1], ['y', 2, 2]]);
});

test('every ground carries white text, whatever colour the crest gave', () => {
  for (const colour of ['#CE1143', '#03021F', '#A4ADBC', '#888D96', '#FDB913', '#00D26A', '#FFFFFF', '#000000', '#F47C20', 'not-a-colour', null]) {
    const ground = groundOf(colour);
    assert.ok(contrast(ground, '#FFFFFF') >= 4.5, `${colour} → ${ground}`);
    const p = previewPalette(colour);
    assert.ok(contrast(p.ground, p.highlight) >= 3, `${colour} highlight on ${p.ground}`);
  }
  // A near-black crest colour stays charcoal rather than being lifted into a vivid version of its nominal hue.
  assert.equal(groundOf('#03021F'), '#1D1D30');
});

// ── the edition lifecycle ──────────────────────────────────────────────────

type Row = Record<string, unknown>;

/** The slice of the Supabase query builder the preview server uses, over arrays. Enforces the editions' unique key. */
function fakeDb(tables: Record<string, Row[]>): SupabaseClient {
  let ids = 0;
  const from = (table: string) => {
    const rows = (tables[table] ??= []);
    const filters: Array<(r: Row) => boolean> = [];
    let op: 'select' | 'insert' | 'update' | 'delete' = 'select';
    let payload: Row = {};
    let shape: 'many' | 'single' | 'maybe' = 'many';
    let limit = Infinity;
    let range: [number, number] | null = null;
    let order: Array<[string, boolean]> = [];
    let head = false;
    const q = {
      select(_cols?: string, opts?: { head?: boolean }) { head = !!opts?.head; return q; },
      insert(row: Row) { op = 'insert'; payload = row; return q; },
      update(patch: Row) { op = 'update'; payload = patch; return q; },
      delete() { op = 'delete'; return q; },
      eq(c: string, v: unknown) { filters.push((r) => r[c] === v); return q; },
      gt(c: string, v: string) { filters.push((r) => String(r[c]) > v); return q; },
      gte(c: string, v: string) { filters.push((r) => String(r[c]) >= v); return q; },
      in(c: string, vs: unknown[]) { filters.push((r) => vs.includes(r[c])); return q; },
      match(m: Row) { for (const [c, v] of Object.entries(m)) filters.push((r) => r[c] === v); return q; },
      or(expr: string) {
        const parts = expr.split(',').map((p) => p.split('.eq.') as [string, string]);
        filters.push((r) => parts.some(([c, v]) => r[c] === v));
        return q;
      },
      order(c: string, o?: { ascending?: boolean }) { order.push([c, o?.ascending !== false]); return q; },
      limit(n: number) { limit = n; return q; },
      range(a: number, b: number) { range = [a, b]; return q; },
      single() { shape = 'single'; return q; },
      maybeSingle() { shape = 'maybe'; return q; },
      then<R>(resolve: (v: { data: unknown; error: { code?: string; message: string } | null; count?: number }) => R) {
        const hit = () => rows.filter((r) => filters.every((f) => f(r)));
        if (op === 'insert') {
          const key = (r: Row) => `${r.entity_id}|${r.season}|${r.matches_played}`;
          if (table === 'entity_previews' && rows.some((r) => key(r) === key(payload))) {
            return resolve({ data: null, error: { code: '23505', message: 'duplicate key' } });
          }
          const row = { id: `p${++ids}`, ...payload };
          rows.push(row);
          return resolve({ data: shape === 'many' ? [row] : row, error: null });
        }
        if (op === 'update') {
          const found = hit();
          for (const r of found) Object.assign(r, payload);
          return resolve({ data: found, error: null });
        }
        if (op === 'delete') {
          const found = new Set(hit());
          tables[table] = rows.filter((r) => !found.has(r));
          return resolve({ data: null, error: null });
        }
        let out = hit();
        for (const [c, asc] of [...order].reverse()) out = [...out].sort((a, b) => (String(a[c]) < String(b[c]) ? -1 : String(a[c]) > String(b[c]) ? 1 : 0) * (asc ? 1 : -1));
        if (head) return resolve({ data: null, error: null, count: out.length });
        if (range) out = out.slice(range[0], range[1] + 1);
        out = out.slice(0, limit);
        if (shape !== 'many') return resolve({ data: out[0] ?? null, error: null });
        return resolve({ data: out, error: null });
      },
    };
    return q;
  };
  return { from } as unknown as SupabaseClient;
}

function world() {
  const tables: Record<string, Row[]> = {
    entities: [LEAGUE, ...CLUBS] as unknown as Row[],
    fixtures: season() as unknown as Row[],
    standings: [],
    fixture_events: [],
    entity_previews: [],
  };
  const calls: string[] = [];
  const good: GenerateEditorial = async (opts) => {
    calls.push(opts.prompt);
    return { result: { headline: 'Three From Three', statId: 'points', story: 'Arsenal have won all 3 league games.', moments: [] }, modelUsed: 'test/model', usage: { input: 10, output: 5, total: 15 } };
  };
  return { tables, calls, good, db: fakeDb(tables) };
}

const ARSENAL = { type: 'team', slug: 'arsenal' } as const;
const at = (iso: string) => () => new Date(iso);

test('first open writes an edition; the next open reads it', async () => {
  const w = world();
  const first = await ensurePreview({ db: w.db, generateText: w.good, now: at('2026-09-01T10:00:00Z') }, ARSENAL);
  assert.equal(first.state, 'generated');
  assert.equal(w.calls.length, 1);
  const content = PreviewContentSchema.parse(first.preview!.content);
  assert.equal(content.kind, 'team');
  assert.equal(content.matchesPlayed, 3);
  assert.equal(content.asOf, '2026-08-29');
  assert.equal(content.editorial.storyStat.value, '9 pts');
  assert.equal(w.tables.entity_previews!.length, 1);
  assert.equal(w.tables.entity_previews![0]!.status, 'ready');
  assert.equal(w.tables.entity_previews![0]!.model, 'test/model');

  const second = await ensurePreview({ db: w.db, generateText: w.good, now: at('2026-09-02T10:00:00Z') }, ARSENAL);
  assert.equal(second.state, 'fresh');
  assert.equal(second.preview!.id, first.preview!.id);
  assert.equal(w.calls.length, 1, 'no model call for a current edition');
});

test('a new result brings a new edition and keeps the old one', async () => {
  const w = world();
  const first = await ensurePreview({ db: w.db, generateText: w.good, now: at('2026-09-01T10:00:00Z') }, ARSENAL);
  const next = w.tables.fixtures!.find((f) => f.kickoff_at === '2026-09-12T15:00:00+00:00' && f.away_team_id === 'A')!;
  Object.assign(next, { status: 'finished', home_score: 1, away_score: 1 });
  const second = await ensurePreview({ db: w.db, generateText: w.good, now: at('2026-09-13T10:00:00Z') }, ARSENAL);
  assert.equal(second.state, 'generated');
  assert.notEqual(second.preview!.id, first.preview!.id);
  assert.equal(second.preview!.content.matchesPlayed, 4);
  assert.deepEqual(w.tables.entity_previews!.map((r) => [r.matches_played, r.status]), [[3, 'ready'], [4, 'ready']]);
  // The first edition is exactly as it was written.
  assert.equal((w.tables.entity_previews![0]!.content as { matchesPlayed: number }).matchesPlayed, 3);
});

test('two openers: one writes, the other is told it is pending', async () => {
  const w = world();
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const slow: GenerateEditorial = async (opts) => { await gate; return w.good(opts); };
  const a = ensurePreview({ db: w.db, generateText: slow, now: at('2026-09-01T10:00:00Z') }, ARSENAL);
  // Let the first opener take its claim before the second arrives.
  await new Promise((r) => setTimeout(r, 20));
  const b = await ensurePreview({ db: w.db, generateText: w.good, now: at('2026-09-01T10:00:01Z') }, ARSENAL);
  assert.equal(b.state, 'pending');
  assert.equal(b.preview, null);
  release();
  assert.equal((await a).state, 'generated');
  assert.equal(w.calls.length, 1);
  assert.equal(w.tables.entity_previews!.length, 1);
});

test('a claim left by a dead writer is taken over', async () => {
  const w = world();
  w.tables.entity_previews!.push({ id: 'dead', entity_id: 'A', kind: 'team', season: '26-27', matches_played: 3, as_of: '2026-08-29T15:00:00+00:00', status: 'generating', claimed_at: '2026-09-01T09:00:00.000Z', content: null, generated_at: null });
  const soon = await ensurePreview({ db: w.db, generateText: w.good, now: at('2026-09-01T09:02:00Z') }, ARSENAL);
  assert.equal(soon.state, 'pending');
  const later = await ensurePreview({ db: w.db, generateText: w.good, now: at('2026-09-01T09:10:00Z') }, ARSENAL);
  assert.equal(later.state, 'generated');
  assert.equal(later.preview!.id, 'dead');
  assert.equal(w.tables.entity_previews!.length, 1);
});

test('an answer that fails its checks is retried once with the reasons, then given up', async () => {
  const w = world();
  const prompts: string[] = [];
  const wrongThenRight: GenerateEditorial = async (opts) => {
    prompts.push(opts.prompt);
    const story = prompts.length === 1 ? 'Arsenal have 40 points.' : 'Arsenal have won all 3 league games.';
    return { result: { headline: 'Three From Three', statId: 'points', story, moments: [] }, modelUsed: 'test/model', usage: null };
  };
  const ok = await ensurePreview({ db: w.db, generateText: wrongThenRight, now: at('2026-09-01T10:00:00Z') }, ARSENAL);
  assert.equal(ok.state, 'generated');
  assert.equal(prompts.length, 2);
  assert.match(prompts[1]!, /previous answer was rejected[\s\S]*not in the facts: 40/);

  const w2 = world();
  const alwaysWrong: GenerateEditorial = async () => ({ result: { headline: 'Three From Three', statId: 'points', story: 'Arsenal have 40 points.', moments: [] }, modelUsed: 'test/model', usage: null });
  const failed = await ensurePreview({ db: w2.db, generateText: alwaysWrong, now: at('2026-09-01T10:00:00Z') }, ARSENAL);
  assert.equal(failed.state, 'unavailable');
  assert.equal(failed.preview, null);
  assert.equal(w2.tables.entity_previews!.length, 0, 'the claim is given back so the next opener can try');
});

test('a story still a little long after the retry is kept, not given up', async () => {
  const w = world();
  const prompts: string[] = [];
  const long = `Arsenal have won all 3 league games ${Array.from({ length: 26 }, () => 'and').join(' ')}`;
  const alwaysLong: GenerateEditorial = async (opts) => {
    prompts.push(opts.prompt);
    return { result: { headline: 'Three From Three', statId: 'points', story: long, moments: [] }, modelUsed: 'test/model', usage: null };
  };
  const res = await ensurePreview({ db: w.db, generateText: alwaysLong, now: at('2026-09-01T10:00:00Z') }, ARSENAL);
  assert.equal(res.state, 'generated');
  assert.equal(res.preview?.content.editorial.story, long);
  assert.equal(prompts.length, 2, 'asked once to tighten it');
  assert.match(prompts[1]!, /33 words; the limit is 30/);
});

test('nothing is written past the daily cap, for a page that has not played, or for an unknown page', async () => {
  const w = world();
  const capped = await ensurePreview({ db: w.db, generateText: w.good, dailyCap: 0, now: at('2026-09-01T10:00:00Z') }, ARSENAL);
  assert.equal(capped.state, 'unavailable');

  const unknown = await ensurePreview({ db: w.db, generateText: w.good }, { type: 'team', slug: 'nobody' });
  assert.deepEqual(unknown, { state: 'none', preview: null });

  w.tables.fixtures = (w.tables.fixtures as unknown as RawFixture[]).map((f) => ({ ...f, status: 'scheduled', home_score: null, away_score: null })) as unknown as Row[];
  const w3 = { ...w, db: fakeDb(w.tables) };
  const unplayed = await ensurePreview({ db: w3.db, generateText: w.good, now: at('2026-08-01T10:00:00Z') }, ARSENAL);
  assert.deepEqual(unplayed, { state: 'none', preview: null });
  assert.equal(w.calls.length, 0);
});

test('a league page gets the league spread', async () => {
  const w = world();
  const res = await ensurePreview({ db: w.db, generateText: async (opts) => ({ ...(await w.good(opts)), result: { headline: 'Five Clear Already', statId: 'gap', story: 'Arsenal lead Brighton by 5 points after 3 games.', moments: [] } }), now: at('2026-09-01T10:00:00Z') }, { type: 'league', slug: 'premier-league' });
  assert.equal(res.state, 'generated');
  const c = res.preview!.content;
  assert.equal(c.kind, 'league');
  assert.equal(c.subject.code, 'PL');
  assert.equal(c.matchesPlayed, 6);
  assert.equal(c.kind === 'league' && c.data.table.length, 4);
});
