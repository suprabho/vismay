import { z } from 'zod';
import { dayOf, isKnockout, played, type RawFixture, type RawGoal, type TeamIndex } from './build';
import { formatDay } from './layout';
import { competitionName, ordinal, shortName } from './names';
import {
  HEADLINE_MAX_CHARS,
  MOMENT_MAX_CHARS,
  MOMENTS_MAX,
  STORY_HARD_MAX_WORDS,
  STORY_MAX_WORDS,
  type CompetitionPreviewData,
  type LeaguePreviewData,
  type PreviewEditorial,
  type PreviewKind,
  type PreviewSubject,
  type TableRow,
  type TeamPreviewData,
} from './types';

/**
 * The AI half of a preview: what the model is told, what it may answer, and
 * the checks its answer has to pass before it is stored.
 *
 * The model never supplies a number that is drawn. It picks the story stat
 * from candidates worked out here and the moments from matches listed in the
 * brief; what it writes (headline, story, moment lines) is checked against the
 * brief, so a figure or a name that isn't in the data doesn't reach a page.
 */

export interface StatCandidate {
  id: string;
  /** Split at the first space when drawn: `30 pts`, `18th → 6th`. */
  value: string;
  label: string;
}

export interface MomentCandidate {
  fixtureId: string;
  date: string;
  /** One line for the brief: "2026-10-04 Premier League, home v Chelsea, won 3-1 (Saka 12', Rice 67'); 2nd after it". */
  line: string;
}

export interface EditorialBrief {
  kind: PreviewKind;
  subject: PreviewSubject;
  seasonLabel: string;
  asOf: string;
  stats: StatCandidate[];
  moments: MomentCandidate[];
  /** The facts, as plain text. Everything the model may state is in here. */
  facts: string;
}

// ── helpers ────────────────────────────────────────────────────────────────

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "the Premier League", "the Bundesliga", but "Serie A", "La Liga", "Ligue 1". */
const theLeague = (name: string) => (/^(Serie A|La Liga|Ligue 1)$/.test(name) ? name : `the ${name}`);

/** The longest run of results at the end of a list that all pass `keep`. */
function tailRun<T>(items: T[], keep: (t: T) => boolean): number {
  let n = 0;
  for (let i = items.length - 1; i >= 0 && keep(items[i]!); i--) n++;
  return n;
}

/**
 * A match's scorers for the brief, or nothing. Goal events are only held for
 * some matches and can be partial, so they are named only when they account
 * for the score exactly: `expected` goals for the side asked for (or in all).
 */
function goalsLine(goals: RawGoal[] | undefined, side: 'home' | 'away' | null, expected: number): string {
  const mine = (goals ?? []).filter((g) => g.player_name && (side == null || g.side === side));
  if (!mine.length || mine.length !== expected) return '';
  return mine
    .sort((a, b) => a.minute - b.minute)
    .map((g) => `${g.player_name} ${g.minute}'${/own/i.test(g.detail ?? '') ? ' og' : /pen/i.test(g.detail ?? '') ? ' pen' : ''}`)
    .join(', ');
}

function tableLines(rows: TableRow[], limit = rows.length): string[] {
  return rows.slice(0, limit).map((r) => `${r.pos}. ${r.club.name}: played ${r.played}, ${r.won}W ${r.drawn}D ${r.lost}L, goals ${r.gf}:${r.ga}, ${r.pts} points${r.results.length ? `, last five ${r.results.slice(-5).join('')}` : ''}`);
}

// ── team ───────────────────────────────────────────────────────────────────

export function teamBrief(input: {
  subject: PreviewSubject;
  seasonLabel: string;
  asOf: string;
  data: TeamPreviewData;
  goals: Map<string, RawGoal[]>;
  /** The league table, for the gap to the top and the clubs around. */
  nextFixture: { date: string; competition: string; home: boolean; opponent: string } | null;
}): EditorialBrief {
  const { subject, seasonLabel, asOf, data, goals, nextFixture } = input;
  const leagueGames = data.games.filter((g) => g.competitionKind === 'league');
  const row = data.neighbours.find((r) => r.club.id === subject.id) ?? null;
  const league = data.league;
  const stats: StatCandidate[] = [];
  const facts: string[] = [];

  facts.push(`Subject: ${subject.name} (${subject.shortName}), ${subject.country ?? 'club'}. Season ${seasonLabel}, as of ${asOf}.`);
  if (league && row) {
    facts.push(`League: ${league.name}, ${league.teams} clubs. ${subject.shortName} are ${ordinal(row.pos)} with ${row.pts} points from ${row.played} games (${row.won}W ${row.drawn}D ${row.lost}L, goals ${row.gf}:${row.ga}, goal difference ${row.gd >= 0 ? '+' : ''}${row.gd}).`);
    facts.push('Table around them:', ...tableLines(data.neighbours));
    const above = data.neighbours.find((r) => r.pos === row.pos - 1);
    const below = data.neighbours.find((r) => r.pos === row.pos + 1);
    if (row.pos === 1 && below) {
      const lead = row.pts - below.pts;
      facts.push(`They lead ${below.club.name} by ${plural(lead, 'point')}.`);
      if (lead > 0) stats.push({ id: 'lead', value: `${lead} ${lead === 1 ? 'point' : 'points'}`, label: `Clear of ${below.club.name} at the top` });
    } else if (above) {
      facts.push(`They are ${plural(above.pts - row.pts, 'point')} behind ${above.club.name} in ${ordinal(above.pos)}.`);
    }
    stats.push({ id: 'points', value: `${row.pts} pts`, label: `From ${plural(row.played, 'league game')}` });
    stats.push({ id: 'position', value: ordinal(row.pos), label: `In ${theLeague(league.name)} after ${plural(row.played, 'game')}` });
    stats.push({ id: 'record', value: `${row.won}-${row.drawn}-${row.lost}`, label: 'League wins, draws, losses' });
    stats.push({ id: 'goals-for', value: `${row.gf} goals`, label: `Scored in ${plural(row.played, 'league game')}` });
    stats.push({ id: 'goals-against', value: `${row.ga} conceded`, label: `In ${plural(row.played, 'league game')}` });
    stats.push({ id: 'goal-difference', value: `${row.gd >= 0 ? '+' : ''}${row.gd}`, label: 'League goal difference' });
  }
  if (data.climb.length > 1) {
    const first = data.climb[0]!;
    const last = data.climb[data.climb.length - 1]!;
    const low = data.climb.reduce((a, b) => (b.pos > a.pos ? b : a));
    const high = data.climb.reduce((a, b) => (b.pos < a.pos ? b : a));
    facts.push(`League position by game: ${data.climb.map((c) => `${c.n}:${c.pos}`).join(' ')} (game number : position). Lowest ${ordinal(low.pos)} after game ${low.n} (${low.date}); highest ${ordinal(high.pos)} after game ${high.n} (${high.date}).`);
    if (low.pos - last.pos >= 3) stats.push({ id: 'climb', value: `${ordinal(low.pos)} → ${ordinal(last.pos)}`, label: `League position since ${formatDay(low.date)}` });
    if (last.pos - high.pos >= 3) stats.push({ id: 'slide', value: `${ordinal(high.pos)} → ${ordinal(last.pos)}`, label: `League position since ${formatDay(high.date)}` });
    if (first.pos !== last.pos) facts.push(`They were ${ordinal(first.pos)} after their first game and are ${ordinal(last.pos)} now.`);
  }

  const unbeaten = tailRun(leagueGames, (g) => g.result !== 'L');
  const wins = tailRun(leagueGames, (g) => g.result === 'W');
  const winless = tailRun(leagueGames, (g) => g.result !== 'W');
  const cleanSheets = leagueGames.filter((g) => g.ga === 0).length;
  if (leagueGames.length) {
    facts.push(`League form, oldest first: ${leagueGames.map((g) => g.result).join('')}. Current runs: unbeaten ${unbeaten}, winning ${wins}, winless ${winless}. Clean sheets: ${cleanSheets}.`);
    if (unbeaten >= 4) stats.push({ id: 'unbeaten', value: `${unbeaten} unbeaten`, label: 'League games without defeat' });
    if (wins >= 3) stats.push({ id: 'win-run', value: `${wins} wins`, label: 'In a row in the league' });
    if (winless >= 4) stats.push({ id: 'winless', value: `${winless} winless`, label: 'League games without a win' });
    if (cleanSheets >= 3) stats.push({ id: 'clean-sheets', value: `${cleanSheets} clean sheets`, label: `In ${plural(leagueGames.length, 'league game')}` });
  }
  if (data.split) {
    const { home, away } = data.split;
    facts.push(`League at home: ${home.won}W ${home.drawn}D ${home.lost}L, goals ${home.gf}:${home.ga}. Away: ${away.won}W ${away.drawn}D ${away.lost}L, goals ${away.gf}:${away.ga}.`);
    if (home.played >= 4 && home.lost === 0) stats.push({ id: 'home-unbeaten', value: `${home.played} unbeaten`, label: 'League games at home' });
    if (away.played >= 4 && away.won >= away.played - 1) stats.push({ id: 'away-wins', value: `${away.won} of ${away.played}`, label: 'Away league games won' });
  }

  const europe = data.games.filter((g) => g.competitionKind !== 'league');
  if (europe.length) {
    const w = europe.filter((g) => g.result === 'W').length;
    const d = europe.filter((g) => g.result === 'D').length;
    facts.push(`${league ? 'Outside the league' : 'All games'} (${[...new Set(europe.map((g) => competitionName(g.competition)))].join(', ')}): ${plural(europe.length, 'game')}, ${w}W ${d}D ${europe.length - w - d}L.`);
  }
  if (!row) {
    const w = data.games.filter((g) => g.result === 'W').length;
    const d = data.games.filter((g) => g.result === 'D').length;
    stats.push({ id: 'all-record', value: `${w}-${d}-${data.games.length - w - d}`, label: 'Wins, draws, losses this season' });
    stats.push({ id: 'all-goals', value: `${data.games.reduce((n, g) => n + g.gf, 0)} goals`, label: `Scored in ${plural(data.games.length, 'game')}` });
  }

  const posAfter = new Map(data.climb.map((c) => [c.date, c.pos]));
  const moments: MomentCandidate[] = data.games.map((g) => {
    // An own goal is credited to the side it counted for, so the side's events are its goals.
    const scorers = goalsLine(goals.get(g.id), g.home ? 'home' : 'away', g.gf);
    const after = g.competitionKind === 'league' && posAfter.has(g.date) ? `; ${ordinal(posAfter.get(g.date)!)} after it` : '';
    const verb = g.result === 'W' ? 'won' : g.result === 'L' ? 'lost' : 'drew';
    return {
      fixtureId: g.id,
      date: g.date,
      line: `${g.date} ${competitionName(g.competition)}, ${g.home ? 'home' : 'away'} v ${g.opponent.name}, ${verb} ${g.gf}-${g.ga}${scorers ? ` (their scorers: ${scorers})` : ''}${after}`,
    };
  });
  facts.push('Every game this season, oldest first (id in brackets):', ...moments.map((m) => `[${m.fixtureId}] ${m.line}`));
  if (nextFixture) facts.push(`Next: ${nextFixture.date} ${nextFixture.competition}, ${nextFixture.home ? 'home' : 'away'} v ${nextFixture.opponent}.`);

  return { kind: 'team', subject, seasonLabel, asOf, stats, moments, facts: facts.join('\n') };
}

// ── league and competition ─────────────────────────────────────────────────

/** Matches a league's story is likely to turn on: meetings of the top clubs, and the widest margins. */
function notableMatches(fixtures: RawFixture[], topIds: Set<string>, teams: TeamIndex, goals: Map<string, RawGoal[]>, limit: number): MomentCandidate[] {
  const done = played(fixtures);
  const scored = done.map((m) => {
    const margin = Math.abs(m.home_score - m.away_score);
    const top = (m.home_team_id && topIds.has(m.home_team_id) ? 1 : 0) + (m.away_team_id && topIds.has(m.away_team_id) ? 1 : 0);
    return { m, weight: top * 3 + margin + (isKnockout(m) ? 4 : 0) + (m.home_score + m.away_score) / 4 };
  });
  const picked = scored.sort((a, b) => b.weight - a.weight).slice(0, limit).map((s) => s.m);
  // The latest round always makes the list: it is what changed since the last edition.
  const latestDay = done.length ? dayOf(done[done.length - 1]!.kickoff_at) : null;
  for (const m of done) if (latestDay && dayOf(m.kickoff_at) === latestDay && !picked.includes(m)) picked.push(m);
  const name = (id: string | null, raw: string | null) => {
    const t = id ? teams.get(id) : undefined;
    return t ? shortName(t.name, t.slug) : shortName(raw ?? 'Unknown');
  };
  return picked
    .sort((a, b) => (a.kickoff_at < b.kickoff_at ? -1 : 1))
    .map((m) => {
      const scorers = goalsLine(goals.get(m.id), null, m.home_score + m.away_score);
      return {
        fixtureId: m.id,
        date: dayOf(m.kickoff_at),
        line: `${dayOf(m.kickoff_at)}${m.stage && isKnockout(m) ? ` ${m.stage.replace(/_/g, ' ').toLowerCase()}` : ''}: ${name(m.home_team_id, m.home_team_name)} ${m.home_score}-${m.away_score} ${name(m.away_team_id, m.away_team_name)}${scorers ? ` (scorers: ${scorers})` : ''}`,
      };
    });
}

export function leagueBrief(input: {
  subject: PreviewSubject;
  seasonLabel: string;
  asOf: string;
  data: LeaguePreviewData;
  fixtures: RawFixture[];
  teams: TeamIndex;
  goals: Map<string, RawGoal[]>;
}): EditorialBrief {
  const { subject, seasonLabel, asOf, data, fixtures, teams, goals } = input;
  const done = played(fixtures);
  const stats: StatCandidate[] = [];
  const facts: string[] = [];
  const [first, second] = data.table;
  const last = data.table[data.table.length - 1];

  facts.push(`Subject: ${subject.name}, ${subject.country ?? 'league'}. Season ${seasonLabel}, as of ${asOf}. ${data.table.length} clubs, ${data.rounds} games each.`);
  facts.push('Table:', ...tableLines(data.table));
  if (first && second) {
    const gap = first.pts - second.pts;
    facts.push(`${first.club.name} lead ${second.club.name} by ${plural(gap, 'point')}${first.played !== second.played ? ` having played ${first.played} to ${second.played}` : ''}.`);
    stats.push({ id: 'leader-points', value: `${first.pts} pts`, label: `${first.club.name}, top after ${plural(first.played, 'game')}` });
    if (gap > 0) stats.push({ id: 'gap', value: `${gap} ${gap === 1 ? 'point' : 'points'}`, label: `${first.club.name}’s lead over ${second.club.name}` });
    if (gap === 0) stats.push({ id: 'level', value: `${first.pts} each`, label: `${first.club.name} and ${second.club.name}, level on points` });
  }
  const unbeatenClubs = data.table.filter((r) => r.played >= 5 && r.lost === 0);
  for (const r of unbeatenClubs) {
    facts.push(`${r.club.name} are unbeaten after ${plural(r.played, 'game')}.`);
    stats.push({ id: `unbeaten-${r.club.code}`, value: `${r.played} unbeaten`, label: `${r.club.name}, yet to lose in the league` });
  }
  const winless = data.table.filter((r) => r.played >= 5 && r.won === 0);
  for (const r of winless) {
    facts.push(`${r.club.name} are winless after ${plural(r.played, 'game')}.`);
    stats.push({ id: `winless-${r.club.code}`, value: `${r.played} winless`, label: `${r.club.name}, yet to win in the league` });
  }
  if (data.leaders.length) {
    facts.push(`Match days at the top of the table: ${data.leaders.map((l) => `${l.club.name} ${l.days}`).join(', ')} (of ${data.lead.length} match days).`);
    stats.push({ id: 'leaders', value: `${data.leaders.length} ${data.leaders.length === 1 ? 'leader' : 'leaders'}`, label: `Clubs top at the end of a match day, of ${data.lead.length}` });
    const top = data.leaders[0]!;
    if (data.lead.length >= 6) stats.push({ id: 'days-top', value: `${top.days} of ${data.lead.length}`, label: `Match days ${top.club.name} have ended on top` });
  }
  const goalsTotal = done.reduce((n, m) => n + m.home_score + m.away_score, 0);
  if (done.length) {
    const perGame = (goalsTotal / done.length).toFixed(2);
    const homeWins = done.filter((m) => m.home_score > m.away_score).length;
    const draws = done.filter((m) => m.home_score === m.away_score).length;
    facts.push(`${done.length} games played: ${goalsTotal} goals (${perGame} a game), ${homeWins} home wins, ${draws} draws, ${done.length - homeWins - draws} away wins.`);
    stats.push({ id: 'goals-per-game', value: `${perGame} goals`, label: `A game across ${plural(done.length, 'match', 'matches')}` });
  }
  if (first && last && data.table.length > 6) {
    facts.push(`${last.club.name} are bottom with ${plural(last.pts, 'point')}.`);
    stats.push({ id: 'spread', value: `${first.pts - last.pts} points`, label: `Between ${first.club.name} and ${last.club.name}, top to bottom` });
  }

  const topIds = new Set(data.table.slice(0, 6).map((r) => r.club.id));
  const moments = notableMatches(fixtures, topIds, teams, goals, 14);
  facts.push('Matches you may cite as moments (id in brackets):', ...moments.map((m) => `[${m.fixtureId}] ${m.line}`));
  return { kind: 'league', subject, seasonLabel, asOf, stats, moments, facts: facts.join('\n') };
}

export function competitionBrief(input: {
  subject: PreviewSubject;
  seasonLabel: string;
  asOf: string;
  data: CompetitionPreviewData;
  fixtures: RawFixture[];
  teams: TeamIndex;
  goals: Map<string, RawGoal[]>;
}): EditorialBrief {
  const { subject, seasonLabel, asOf, data, fixtures, teams, goals } = input;
  const done = played(fixtures);
  const stats: StatCandidate[] = [];
  const facts: string[] = [];
  facts.push(`Subject: ${subject.name}. Season ${seasonLabel}, as of ${asOf}.`);

  const main = data.tables.length === 1 ? data.tables[0]! : null;
  if (main) {
    const games = Math.max(...main.rows.map((r) => r.played), 0);
    const total = Math.max(games, Math.round((fixtures.filter((f) => !isKnockout(f) && f.status !== 'cancelled').length * 2) / Math.max(1, main.rows.length)));
    facts.push(`${main.label}: ${main.rows.length} clubs, ${games} of ${total} games played each.`, ...tableLines(main.rows));
    if (main.zones.length) facts.push(`What the places mean: ${main.zones.map((z) => z.label).join('; ')}.`);
    const perfect = main.rows.filter((r) => r.played >= 3 && r.won === r.played);
    if (perfect.length) {
      facts.push(`Clubs who have won every game: ${perfect.map((r) => r.club.name).join(', ')}.`);
      const one = perfect.length === 1 ? perfect[0]! : null;
      stats.push(
        one
          ? { id: 'perfect', value: `${one.played} from ${one.played}`, label: `${one.club.name}, the only club to win every game` }
          : { id: 'perfect', value: `${perfect.length} perfect`, label: `Clubs with ${plural(perfect[0]!.played, 'win')} from ${perfect[0]!.played}` },
      );
    }
    const top = main.rows[0];
    if (top) stats.push({ id: 'leader-points', value: `${top.pts} pts`, label: `${top.club.name}, top after ${plural(top.played, 'game')}` });
    const pointless = main.rows.filter((r) => r.played >= 3 && r.pts === 0);
    if (pointless.length) {
      facts.push(`Clubs without a point: ${pointless.map((r) => r.club.name).join(', ')}.`);
      stats.push({ id: 'pointless', value: `${pointless.length} pointless`, label: `${pointless.length === 1 ? 'Club' : 'Clubs'} yet to take a point` });
    }
    const cut = main.zones[main.zones.length - 1];
    if (cut && main.rows[cut.after - 1] && main.rows[cut.after]) {
      const inside = main.rows[cut.after - 1]!;
      const outside = main.rows[cut.after]!;
      facts.push(`The last qualifying place (${ordinal(cut.after)}) is held by ${inside.club.name} on ${plural(inside.pts, 'point')}; ${outside.club.name} are ${ordinal(cut.after + 1)} on ${outside.pts}.`);
      stats.push({ id: 'cut', value: `${inside.pts} pts`, label: `Holds ${ordinal(cut.after)}, the last qualifying place` });
    }
  } else {
    for (const t of data.tables) facts.push(`${t.label}:`, ...tableLines(t.rows));
  }
  for (const r of data.rounds) {
    facts.push(`${r.label}:`, ...r.ties.map((t) => `${t.home.name} v ${t.away.name}: ${t.legs.map((l) => (l.home == null ? `${l.date} to play` : `${l.home}-${l.away}`)).join(', ')}${t.aggregate && t.legs.length > 1 ? ` (aggregate ${t.aggregate[0]}-${t.aggregate[1]})` : ''}`));
  }
  if (data.field.length > 1) facts.push(`Clubs by country: ${data.field.map((f) => `${f.country} ${f.clubs}`).join(', ')}.`);
  const goalsTotal = done.reduce((n, m) => n + m.home_score + m.away_score, 0);
  if (done.length) {
    const perGame = (goalsTotal / done.length).toFixed(2);
    facts.push(`${done.length} games played, ${goalsTotal} goals (${perGame} a game).`);
    stats.push({ id: 'goals-per-game', value: `${perGame} goals`, label: `A game across ${plural(done.length, 'match', 'matches')}` });
    stats.push({ id: 'goals', value: `${goalsTotal} goals`, label: `In ${plural(done.length, 'match', 'matches')}` });
  }
  const topIds = new Set((main?.rows ?? []).slice(0, 8).map((r) => r.club.id));
  const moments = notableMatches(fixtures, topIds, teams, goals, 14);
  facts.push('Matches you may cite as moments (id in brackets):', ...moments.map((m) => `[${m.fixtureId}] ${m.line}`));
  return { kind: 'competition', subject, seasonLabel, asOf, stats, moments, facts: facts.join('\n') };
}

// ── prompt ─────────────────────────────────────────────────────────────────

export const EDITORIAL_SYSTEM = `You write the editorial block of a season spread for Footshorts, a football app: the few words that sit above a page of charts about one club, league or competition.

The block has four parts.

headline: the claim the season supports so far, at most ${HEADLINE_MAX_CHARS} characters including spaces. It is set in heavy capitals over two lines, so write two to five plain words that carry a point of view, the way a season book titles a chapter. No club or league name unless the claim needs it (the page already names the subject), no season or year, no colon, no full stop, no quotation marks.

statId: the one statistic that proves the headline, chosen from the candidates by id. Pick the figure a reader would repeat to a friend, and make the headline and story about it.

story: at most ${STORY_MAX_WORDS} words, one or two sentences, that tell the season so far and why the stat matters. Plain, specific, present tense where it fits. Every number, score, position, date and name must come from the facts.

moments: up to ${MOMENTS_MAX} matches that turned the season, each by its id from the facts, with a line of at most ${MOMENT_MAX_CHARS} characters saying what happened and why it mattered. Spread them across the season rather than taking the last four games; fewer is fine when fewer matter. Do not repeat the date, it is printed beside the line.

Rules that are checked after you answer:
- Use only what the facts state. No transfer talk, injuries, managers, quotes or history from memory, and no player unless the facts name them as a scorer.
- Write numbers as digits and use the same names for clubs as the facts do.
- British English, football usage ("the league", "clean sheet", "drew"). A club is plural: "Arsenal are top".
- No hype words (stunning, incredible, sensational), no questions, no exclamation marks, no dashes used as punctuation.`;

export function editorialPrompt(brief: EditorialBrief, problems?: string[]): string {
  const lines = [
    `Write the editorial block for this ${brief.kind} page.`,
    '',
    'FACTS',
    brief.facts,
    '',
    'STORY STAT CANDIDATES (answer with one id)',
    ...brief.stats.map((s) => `${s.id}: "${s.value}", labelled "${s.label}"`),
  ];
  if (problems?.length) {
    lines.push('', 'Your previous answer was rejected. Fix every one of these and answer again in full:', ...problems.map((p) => `- ${p}`));
  }
  return lines.join('\n');
}

/** What the model answers with. Loose bounds here; `checkEditorial` applies the house limits and names what broke. */
export const EditorialAnswerSchema = z.object({
  headline: z.string(),
  statId: z.string(),
  story: z.string(),
  moments: z.array(z.object({ fixtureId: z.string(), text: z.string() })),
});
export type EditorialAnswer = z.infer<typeof EditorialAnswerSchema>;

// ── checks ─────────────────────────────────────────────────────────────────

const NUMBER = /\d+(?:[.,]\d+)?/g;
/** Words that start a sentence or are ordinary capitalised English: never read as a name to verify. */
const COMMON = new Set([
  'the', 'a', 'an', 'and', 'but', 'they', 'their', 'it', 'its', 'no', 'not', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
  'only', 'still', 'now', 'since', 'after', 'before', 'with', 'without', 'from', 'in', 'on', 'at', 'for', 'to', 'of', 'by', 'as', 'top', 'bottom', 'home', 'away',
  'beat', 'won', 'lost', 'drew', 'unbeaten', 'every', 'all', 'nobody', 'nothing', 'first', 'second', 'third', 'last', 'back', 'up', 'down', 'out', 'europe', 'european',
  'january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december',
  'league', 'cup', 'champions', 'christmas', 'season', 'points', 'goals', 'wins', 'games', 'title', 'race', 'lead', 'leaders', 'table', 'derby', 'this', 'that', 'these', 'those', 'he', 'she', 'we', 'who', 'what', 'when', 'where', 'why', 'how', 'is', 'are', 'was', 'were', 'be', 'been', 'have', 'has', 'had',
]);

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Figures a text states: digit runs, with a decimal kept whole (`2.87`), ordinals reduced to their number. */
function numbersIn(text: string): string[] {
  return (text.match(NUMBER) ?? []).map((n) => n.replace(',', '.'));
}

export type CheckedEditorial =
  | { editorial: PreviewEditorial; problems: []; notes: string[] }
  | { editorial: null; problems: string[]; notes: string[] };

/**
 * Applies the house limits and checks the answer against the brief. Returns
 * the editorial when it holds, otherwise what to tell the model to fix.
 * `notes` are soft misses (a story a few words long): worth one more try, but
 * the editorial still stands if that try does no better.
 */
export function checkEditorial(answer: EditorialAnswer, brief: EditorialBrief): CheckedEditorial {
  const problems: string[] = [];
  const notes: string[] = [];
  const headline = answer.headline.trim().replace(/[.!]+$/, '').replace(/\s+/g, ' ');
  const story = answer.story.trim().replace(/\s+/g, ' ');

  if (!headline) problems.push('The headline is empty.');
  if (headline.length > HEADLINE_MAX_CHARS) problems.push(`The headline is ${headline.length} characters; the limit is ${HEADLINE_MAX_CHARS}.`);
  if (/[:"“”?!]/.test(headline)) problems.push('The headline has a colon, a quotation mark or a question or exclamation mark.');
  const words = story.split(' ').filter(Boolean).length;
  if (!story) problems.push('The story is empty.');
  if (words > STORY_HARD_MAX_WORDS) problems.push(`The story is ${words} words; the limit is ${STORY_MAX_WORDS}.`);
  else if (words > STORY_MAX_WORDS) notes.push(`The story is ${words} words; the limit is ${STORY_MAX_WORDS}.`);

  const stat = brief.stats.find((s) => s.id === answer.statId);
  if (!stat) problems.push(`statId "${answer.statId}" is not one of the candidates: ${brief.stats.map((s) => s.id).join(', ')}.`);

  const seen = new Set<string>();
  const moments: PreviewEditorial['moments'] = [];
  for (const m of answer.moments.slice(0, MOMENTS_MAX)) {
    const candidate = brief.moments.find((c) => c.fixtureId === m.fixtureId);
    const text = m.text.trim().replace(/[.]+$/, '').replace(/\s+/g, ' ');
    if (!candidate) { problems.push(`Moment id "${m.fixtureId}" is not a match in the facts.`); continue; }
    if (seen.has(candidate.fixtureId)) continue;
    if (text.length > MOMENT_MAX_CHARS) { problems.push(`The moment "${text.slice(0, 30)}…" is ${text.length} characters; the limit is ${MOMENT_MAX_CHARS}.`); continue; }
    seen.add(candidate.fixtureId);
    moments.push({ date: candidate.date, fixtureId: candidate.fixtureId, text });
  }
  moments.sort((a, b) => (a.date < b.date ? -1 : 1));

  // Every figure written has to be in the brief (the facts, the candidates) or be the chosen stat's own.
  const source = [brief.facts, ...brief.stats.map((s) => `${s.value} ${s.label}`)].join('\n');
  const known = new Set(numbersIn(source));
  const written = [headline, story, ...moments.map((m) => m.text)];
  const strange = [...new Set(written.flatMap(numbersIn).filter((n) => !known.has(n)))];
  if (strange.length) problems.push(`These figures are not in the facts: ${strange.join(', ')}. Use only numbers the facts state.`);

  // Every capitalised name written has to appear in the brief: a club or a listed scorer.
  const vocabulary = new Set(fold(source).split(/[^a-z0-9'’]+/).filter(Boolean));
  const names = new Set<string>();
  for (const text of [story, ...moments.map((m) => m.text)]) {
    // A sentence's first word is capitalised whatever it is, so it tells us nothing; names are checked mid-sentence.
    const midSentence = text.replace(/(^|[.?!]\s+)[\p{L}'’-]+/gu, '$1');
    for (const w of midSentence.split(/[^\p{L}'’-]+/u)) {
      if (!/^\p{Lu}/u.test(w)) continue;
      for (const part of fold(w).split(/['’-]/)) {
        if (part.length < 3 || COMMON.has(part) || vocabulary.has(part)) continue;
        names.add(w);
      }
    }
  }
  if (names.size) problems.push(`These names are not in the facts: ${[...names].join(', ')}. Name only clubs and scorers the facts name.`);

  if (/[—–]/.test(`${headline} ${story}`)) problems.push('Do not use dashes as punctuation in the headline or story.');

  if (problems.length || !stat) return { editorial: null, problems, notes };
  return { editorial: { headline, storyStat: { id: stat.id, value: stat.value, label: stat.label }, story, moments }, problems: [], notes };
}
