/** Shapes the HTML-story context pickers read from the admin data APIs. */

/** A driver in an ingested telemetry session (for the race picker). */
export interface TelemetryDriver {
  number: number
  abbr: string
  name: string
  team: string
  teamId: string
  teamColour: string
}
/** A constructor derived from a session's driver roster. */
export interface TelemetryConstructor {
  name: string
  id: string
  colour: string
}
/** One ingested telemetry session, with its roster + constructors. */
export interface TelemetrySession {
  sessionKey: string
  label: string
  season: number
  round: number | null
  sessionType: string
  ready: boolean
  drivers: TelemetryDriver[]
  constructors: TelemetryConstructor[]
}

/** A (competition, season) pair with ingested football data (for the match
 *  picker). */
export interface MatchCompetition {
  slug: string
  name: string
  season: string
  /** 'espn': a cup from the private Cup fixtures import (HTML-stories brief only). */
  source?: 'espn'
}
/** One fixture in that competition, badged with what a match brief could
 *  actually carry for it. */
export interface MatchOption {
  id: string
  home: string
  away: string
  kickoffAt: string
  status: string
  homeScore: number | null
  awayScore: number | null
  matchday: number | null
  stage: string | null
  /** competition_slug — the scrape dispatch needs it, and a team's list spans competitions. */
  competition: string
  competitionName: string
  season: string
  /** `opta_match_facts` has at least one side for this fixture (ESPN cup rows: the match detail is extracted). */
  facts: boolean
  /** 'espn': an ESPN cup match (id = ESPN event id), from the Cup fixtures import. */
  source?: 'espn'
  /** Rows in `fixture_events` — 0 means no timeline. */
  events: number
  /** Opta INSIGHTS cards — the season-context lines, the strongest reason to
   *  pick one match over another. */
  insights: number
  /** A league fixture with private ESPN fallback detail stored (stats,
   *  timeline, line-ups, commentary; admin_espn_league_matches). Only the
   *  HTML-stories brief asks for it (`include=espn`): it is the only brief
   *  that carries that detail. */
  espnFallback?: boolean
}

/** A team as the picker's team search lists it. */
export interface MatchTeam {
  slug: string
  name: string
  crestUrl: string | null
}
