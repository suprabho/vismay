import type { FixtureRow, FixtureEvent } from '@vismay/footshorts-viz/types';

/**
 * The match page in words: its <title>, meta description and the summary line
 * under the scoreboard. Dates are UTC so the server and browser agree.
 */

const SHORT_DAY = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const LONG_DAY = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

function sides(f: FixtureRow) {
  return {
    home: f.home?.name ?? f.home_team_name ?? 'TBD',
    away: f.away?.name ?? f.away_team_name ?? 'TBD',
  };
}

function finalScore(f: FixtureRow): { home: number; away: number } | null {
  if (f.status !== 'finished' || f.home_score == null || f.away_score == null) return null;
  return { home: f.home_score, away: f.away_score };
}

/** "Torino FC 1–2 AC Milan" once finished, "Torino FC vs AC Milan" before. */
export function matchHeading(f: FixtureRow): string {
  const { home, away } = sides(f);
  const score = finalScore(f);
  return score ? `${home} ${score.home}–${score.away} ${away}` : `${home} vs ${away}`;
}

export function matchTitle(f: FixtureRow, competition: string): string {
  const day = SHORT_DAY.format(new Date(f.kickoff_at));
  return `${matchHeading(f)}: ${competition} ${finalScore(f) ? 'result' : 'fixture'} (${day})`;
}

function scorers(events: FixtureEvent[]): string {
  return events
    .filter((e) => e.type === 'goal' && e.player_name)
    .map((e) => {
      const minute = e.extra_minute != null ? `${e.minute}+${e.extra_minute}'` : `${e.minute}'`;
      const note = /own/i.test(e.detail ?? '') ? ', own goal' : /penalty/i.test(e.detail ?? '') ? ', pen' : '';
      return `${e.player_name} (${minute}${note})`;
    })
    .join(', ');
}

/** "AC Milan beat Torino FC 2–1 on 23 August 2026 (Serie A, matchday 1)." plus the scorers we hold. */
export function matchSummary(f: FixtureRow, events: FixtureEvent[], competition: string): string {
  const { home, away } = sides(f);
  const kickoff = new Date(f.kickoff_at);
  const day = LONG_DAY.format(kickoff);
  const round = `(${competition}${f.matchday != null ? `, matchday ${f.matchday}` : ''})`;
  const score = finalScore(f);
  if (score) {
    const result =
      score.home === score.away
        ? `${home} and ${away} drew ${score.home}–${score.away}`
        : score.home > score.away
          ? `${home} beat ${away} ${score.home}–${score.away}`
          : `${away} beat ${home} ${score.away}–${score.home}`;
    const goals = scorers(events);
    return `${result} on ${day} ${round}.${goals ? ` Goals: ${goals}.` : ''}`;
  }
  const fixture = `${home} vs ${away} on ${day} ${round}`;
  if (f.status === 'postponed') return `${fixture} has been postponed.`;
  if (f.status === 'cancelled') return `${fixture} has been cancelled.`;
  if (f.status === 'live') return `${fixture} is under way.`;
  if (f.status === 'scheduled') return `${fixture}, kick-off ${kickoff.toISOString().slice(11, 16)} UTC.`;
  return `${fixture}.`;
}
