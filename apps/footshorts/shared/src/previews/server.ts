import type { SupabaseClient } from '@supabase/supabase-js';
import {
  buildCompetitionData,
  buildLeagueData,
  buildTeamData,
  dayOf,
  editionDue,
  played,
  summariseScope,
  type PreviewScope,
  type RawEntity,
  type RawFixture,
  type RawGoal,
  type RawStanding,
  type TeamIndex,
} from './build';
import {
  checkEditorial,
  competitionBrief,
  EDITORIAL_SYSTEM,
  EditorialAnswerSchema,
  editorialPrompt,
  leagueBrief,
  teamBrief,
  type EditorialAnswer,
  type EditorialBrief,
} from './editorial';
import { clubCode, competitionCode, competitionName, isCupCompetition, seasonLabel, shortName } from './names';
import { previewPalette } from './palette';
import {
  PREVIEW_VERSION,
  PreviewContentSchema,
  type PreviewContent,
  type PreviewEdition,
  type PreviewEditorial,
  type PreviewKind,
  type PreviewResponse,
  type PreviewSubject,
} from './types';

/**
 * Server side of page previews: read a subject's season, decide whether a new
 * edition is due, have the model write it, store it. Runs in the web app's
 * GET /api/previews and in the worker's `previews` script; both pass a
 * service-role Supabase client and the AI gateway's `generateText`.
 *
 * Never import this from client code: it needs the service role to write.
 */

export interface GenerateEditorial {
  (opts: {
    model: string;
    system: string;
    prompt: string;
    schema: typeof EditorialAnswerSchema;
    maxOutputTokens?: number;
    metadata?: Record<string, string>;
  }): Promise<{ result: EditorialAnswer; modelUsed: string; usage: { input: number; output: number; total: number } | null }>;
}

export interface PreviewDeps {
  db: SupabaseClient;
  generateText: GenerateEditorial;
  /** Gateway alias or id for the editorial. Editorial prose: the standard tier. */
  model?: string;
  now?: () => Date;
  /** Editions the whole app may write in 24 hours; a runaway crawler stops here. */
  dailyCap?: number;
  log?: (message: string) => void;
}

export type PreviewTarget = { type: 'team' | 'league'; slug: string };

const DEFAULT_MODEL = 'text.sonnet';
const DEFAULT_DAILY_CAP = 600;
/** A claim older than this belonged to a writer that died; the next opener takes it over. */
const CLAIM_TTL_MS = 4 * 60 * 1000;
const TABLE = 'entity_previews';

const ENTITY_COLS = 'id, type, slug, name, country, league_slug, crest_url, primary_color';
const FIXTURE_COLS =
  'id, competition_slug, season, matchday, stage, phase, kickoff_at, status, home_score, away_score, home_team_id, away_team_id, home_team_name, away_team_name';
const STANDING_COLS = 'team_id, position, played, won, draw, lost, goals_for, goals_against, goal_difference, points, phase, group_label';
const GOAL_COLS = 'fixture_id, side, minute, extra_minute, detail, player_name';

// ── reads ──────────────────────────────────────────────────────────────────

type Query<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>;

/** PostgREST caps a response at 1,000 rows; a league season is 380 to 560 fixtures and more goals than that. */
async function all<T>(page: (from: number, to: number) => Query<T>): Promise<T[]> {
  const out: T[] = [];
  const size = 1000;
  for (let from = 0; ; from += size) {
    const { data, error } = await page(from, from + size - 1);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if ((data?.length ?? 0) < size) return out;
  }
}

export async function loadEntity(db: SupabaseClient, target: PreviewTarget): Promise<RawEntity | null> {
  const { data, error } = await db.from('entities').select(ENTITY_COLS).eq('type', target.type).eq('slug', target.slug).maybeSingle();
  if (error) throw new Error(error.message);
  return (data as RawEntity | null) ?? null;
}

/** The season a competition is in: the season of its furthest-out fixture (same rule as the pages' fixture hooks). */
async function currentSeason(db: SupabaseClient, competitionSlug: string): Promise<string | null> {
  const { data, error } = await db.from('fixtures').select('season').eq('competition_slug', competitionSlug).order('kickoff_at', { ascending: false }).limit(1);
  if (error) throw new Error(error.message);
  return (data?.[0]?.season as string | undefined) ?? null;
}

function competitionFixtures(db: SupabaseClient, slug: string, season: string): Promise<RawFixture[]> {
  return all<RawFixture>((from, to) =>
    db.from('fixtures').select(FIXTURE_COLS).eq('competition_slug', slug).eq('season', season).order('kickoff_at').order('id').range(from, to) as unknown as Query<RawFixture>,
  );
}

async function competitionStandings(db: SupabaseClient, slug: string, season: string): Promise<RawStanding[]> {
  const { data, error } = await db.from('standings').select(STANDING_COLS).eq('competition_slug', slug).eq('season', season);
  if (error) throw new Error(error.message);
  return (data ?? []) as RawStanding[];
}

async function teamIndex(db: SupabaseClient, fixtures: RawFixture[], extra: RawEntity[] = []): Promise<TeamIndex> {
  const ids = [...new Set(fixtures.flatMap((f) => [f.home_team_id, f.away_team_id]).filter((id): id is string => !!id))];
  const index: TeamIndex = new Map(extra.map((e) => [e.id, e]));
  for (let i = 0; i < ids.length; i += 80) {
    const { data, error } = await db.from('entities').select(ENTITY_COLS).in('id', ids.slice(i, i + 80));
    if (error) throw new Error(error.message);
    for (const e of (data ?? []) as RawEntity[]) index.set(e.id, e);
  }
  return index;
}

/** Goals by fixture, for the brief's scorer notes. Coverage is partial; a match without events just has no scorers named. */
async function goalsFor(db: SupabaseClient, fixtureIds: string[]): Promise<Map<string, RawGoal[]>> {
  const out = new Map<string, RawGoal[]>();
  for (let i = 0; i < fixtureIds.length; i += 60) {
    const { data, error } = await db.from('fixture_events').select(GOAL_COLS).eq('type', 'goal').in('fixture_id', fixtureIds.slice(i, i + 60));
    if (error) throw new Error(error.message);
    for (const g of (data ?? []) as RawGoal[]) out.set(g.fixture_id, [...(out.get(g.fixture_id) ?? []), g]);
  }
  return out;
}

// ── the snapshot: everything about an edition except its words ─────────────

export interface PreviewSnapshot {
  entity: RawEntity;
  scope: PreviewScope;
  /** The edition minus its editorial. Null when the subject has nothing to preview. */
  draft: Omit<PreviewContent, 'editorial'> | null;
  brief: EditorialBrief | null;
}

function subjectOf(entity: RawEntity, kind: PreviewKind): PreviewSubject {
  const league = kind !== 'team';
  return {
    id: entity.id,
    type: league ? 'league' : 'team',
    slug: entity.slug,
    name: league ? competitionName(entity.slug, entity.name) : entity.name,
    shortName: league ? competitionName(entity.slug, entity.name) : shortName(entity.name, entity.slug),
    code: league ? competitionCode(entity.slug) : clubCode(entity.name, entity.slug),
    crestUrl: entity.crest_url,
    country: entity.country,
  };
}

/** June 1 (UTC) of the season the date falls in: where a club's season starts when it has no league to date it by. */
function footballYearStart(now: Date): string {
  const year = now.getUTCMonth() >= 5 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
  return new Date(Date.UTC(year, 5, 1)).toISOString();
}

export async function loadSnapshot(db: SupabaseClient, entity: RawEntity, now: Date): Promise<PreviewSnapshot> {
  if (entity.type === 'league') return loadCompetitionSnapshot(db, entity, now);
  return loadTeamSnapshot(db, entity, now);
}

async function loadCompetitionSnapshot(db: SupabaseClient, entity: RawEntity, now: Date): Promise<PreviewSnapshot> {
  const kind: PreviewKind = isCupCompetition(entity.slug) ? 'competition' : 'league';
  const season = await currentSeason(db, entity.slug);
  if (!season) return { entity, scope: { kind, season: '', matchesPlayed: 0, asOf: null, unsettled: false }, draft: null, brief: null };
  const [fixtures, standings] = await Promise.all([competitionFixtures(db, entity.slug, season), competitionStandings(db, entity.slug, season)]);
  const scope = summariseScope(kind, season, fixtures, now);
  if (!scope.asOf) return { entity, scope, draft: null, brief: null };

  const teams = await teamIndex(db, fixtures);
  const subject = subjectOf(entity, kind);
  const palette = previewPalette(entity.primary_color, entity.slug);
  const head = { version: PREVIEW_VERSION, subject, season, seasonLabel: seasonLabel(season), asOf: dayOf(scope.asOf), matchesPlayed: scope.matchesPlayed, palette } as const;

  if (kind === 'league') {
    const data = buildLeagueData({ slug: entity.slug, ground: palette.ground, fixtures, standings, teams });
    // Scorers are only needed for the matches the brief lists, so the brief is built twice: once to pick them.
    const first = leagueBrief({ subject, seasonLabel: head.seasonLabel, asOf: head.asOf, data, fixtures, teams, goals: new Map() });
    const goals = await goalsFor(db, first.moments.map((m) => m.fixtureId));
    const brief = leagueBrief({ subject, seasonLabel: head.seasonLabel, asOf: head.asOf, data, fixtures, teams, goals });
    return { entity, scope, draft: { ...head, kind: 'league', data }, brief };
  }
  const data = buildCompetitionData({ slug: entity.slug, fixtures, standings, teams });
  const first = competitionBrief({ subject, seasonLabel: head.seasonLabel, asOf: head.asOf, data, fixtures, teams, goals: new Map() });
  const goals = await goalsFor(db, first.moments.map((m) => m.fixtureId));
  const brief = competitionBrief({ subject, seasonLabel: head.seasonLabel, asOf: head.asOf, data, fixtures, teams, goals });
  return { entity, scope, draft: { ...head, kind: 'competition', data }, brief };
}

async function loadTeamSnapshot(db: SupabaseClient, entity: RawEntity, now: Date): Promise<PreviewSnapshot> {
  const league = entity.league_slug ? await loadEntity(db, { type: 'league', slug: entity.league_slug }) : null;
  const leagueSeason = league ? await currentSeason(db, league.slug) : null;
  const leagueFixtures = league && leagueSeason ? await competitionFixtures(db, league.slug, leagueSeason) : [];
  const standings = league && leagueSeason ? await competitionStandings(db, league.slug, leagueSeason) : [];

  // A club's games span competitions whose season labels differ ("26-27" in the league, "2026" in a cup), so they
  // are scoped by date: from a little before the league's first fixture, or from June 1 for a club with no league here.
  const firstLeague = leagueFixtures[0]?.kickoff_at;
  const since = firstLeague ? new Date(new Date(firstLeague).getTime() - 60 * 86_400_000).toISOString() : footballYearStart(now);
  const teamFixtures = await all<RawFixture>((from, to) =>
    db
      .from('fixtures')
      .select(FIXTURE_COLS)
      .or(`home_team_id.eq.${entity.id},away_team_id.eq.${entity.id}`)
      .gte('kickoff_at', since)
      .order('kickoff_at')
      .order('id')
      .range(from, to) as unknown as Query<RawFixture>,
  );
  const season = leagueSeason ?? teamFixtures[teamFixtures.length - 1]?.season ?? '';
  const scope = summariseScope('team', season, teamFixtures, now);
  if (!scope.asOf) return { entity, scope, draft: null, brief: null };

  const teams = await teamIndex(db, [...leagueFixtures, ...teamFixtures], [entity]);
  const subject = subjectOf(entity, 'team');
  const data = buildTeamData({ team: entity, league, leagueFixtures, teamFixtures, standings, teams });
  const goals = await goalsFor(db, played(teamFixtures).map((f) => f.id));
  const next = teamFixtures.find((f) => f.status === 'scheduled' && new Date(f.kickoff_at) > now);
  const nextHome = next?.home_team_id === entity.id;
  const nextOpp = next ? teams.get((nextHome ? next.away_team_id : next.home_team_id) ?? '') : undefined;
  const head = {
    version: PREVIEW_VERSION,
    subject,
    season,
    seasonLabel: seasonLabel(season),
    asOf: dayOf(scope.asOf),
    matchesPlayed: scope.matchesPlayed,
    palette: previewPalette(entity.primary_color),
  } as const;
  const brief = teamBrief({
    subject,
    seasonLabel: head.seasonLabel,
    asOf: head.asOf,
    data,
    goals,
    nextFixture: next
      ? {
          date: dayOf(next.kickoff_at),
          competition: competitionName(next.competition_slug),
          home: nextHome,
          opponent: nextOpp ? shortName(nextOpp.name, nextOpp.slug) : shortName((nextHome ? next.away_team_name : next.home_team_name) ?? 'Unknown'),
        }
      : null,
  });
  return { entity, scope, draft: { ...head, kind: 'team', data }, brief };
}

// ── the editorial ──────────────────────────────────────────────────────────

/** Attempts the model gets: the first answer, then one correction with the failed checks spelled out. */
const ATTEMPTS = 2;

export async function writeEditorial(
  deps: Pick<PreviewDeps, 'generateText' | 'model' | 'log'>,
  brief: EditorialBrief,
): Promise<{ editorial: PreviewEditorial; model: string; usage: { input: number; output: number; total: number } | null }> {
  if (!brief.stats.length) throw new Error('No story stat candidates for this subject');
  let problems: string[] | undefined;
  /** The best answer so far that only missed soft limits: used if no later attempt does better. */
  let fallback: { editorial: PreviewEditorial; model: string } | null = null;
  const usage = { input: 0, output: 0, total: 0 };
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    const res = await deps.generateText({
      model: deps.model ?? DEFAULT_MODEL,
      system: EDITORIAL_SYSTEM,
      prompt: editorialPrompt(brief, problems),
      schema: EditorialAnswerSchema,
      maxOutputTokens: 1500,
      metadata: { 'x-feature': 'footshorts-page-preview' },
    });
    if (res.usage) { usage.input += res.usage.input; usage.output += res.usage.output; usage.total += res.usage.total; }
    const checked = checkEditorial(res.result, brief);
    if (checked.editorial && !checked.notes.length) return { editorial: checked.editorial, model: res.modelUsed, usage: usage.total ? usage : null };
    if (checked.editorial) {
      fallback = { editorial: checked.editorial, model: res.modelUsed };
      problems = checked.notes;
      deps.log?.(`[previews] ${brief.subject.slug}: attempt ${attempt} kept, asking to tighten: ${problems.join(' | ')}`);
    } else {
      problems = [...checked.problems, ...checked.notes];
      deps.log?.(`[previews] ${brief.subject.slug}: attempt ${attempt} rejected: ${problems.join(' | ')}`);
    }
  }
  if (fallback) {
    deps.log?.(`[previews] ${brief.subject.slug}: keeping an answer over a soft limit: ${problems?.join(' | ')}`);
    return { ...fallback, usage: usage.total ? usage : null };
  }
  throw new Error(`Editorial failed its checks: ${problems?.join(' | ')}`);
}

// ── editions ───────────────────────────────────────────────────────────────

interface EditionRow {
  id: string;
  season: string;
  matches_played: number;
  as_of: string;
  generated_at: string | null;
  content: unknown;
}

function toEdition(row: EditionRow | null): PreviewEdition | null {
  if (!row?.generated_at) return null;
  const parsed = PreviewContentSchema.safeParse(row.content);
  return parsed.success ? { id: row.id, generatedAt: row.generated_at, content: parsed.data } : null;
}

async function latestEdition(db: SupabaseClient, entityId: string): Promise<EditionRow | null> {
  const { data, error } = await db
    .from(TABLE)
    .select('id, season, matches_played, as_of, generated_at, content')
    .eq('entity_id', entityId)
    .eq('status', 'ready')
    .order('generated_at', { ascending: false })
    .limit(1);
  if (error) throw new Error(error.message);
  return ((data ?? [])[0] as EditionRow | undefined) ?? null;
}

/**
 * Take the claim for one edition. The unique key (page, season, games played)
 * lets exactly one writer through; a second opener gets `null` and is told the
 * edition is pending. A claim abandoned by a dead writer is taken over.
 */
async function claim(db: SupabaseClient, snap: PreviewSnapshot, now: Date): Promise<{ id: string } | { ready: EditionRow } | null> {
  const key = { entity_id: snap.entity.id, season: snap.scope.season, matches_played: snap.scope.matchesPlayed };
  const { data, error } = await db
    .from(TABLE)
    .insert({ ...key, kind: snap.scope.kind, as_of: snap.scope.asOf, status: 'generating', claimed_at: now.toISOString() })
    .select('id')
    .single();
  if (!error && data) return { id: data.id as string };
  if (error && error.code !== '23505') throw new Error(error.message);

  const { data: rows, error: readError } = await db.from(TABLE).select('id, status, claimed_at, season, matches_played, as_of, generated_at, content').match(key).limit(1);
  if (readError) throw new Error(readError.message);
  const existing = rows?.[0] as (EditionRow & { status: string; claimed_at: string }) | undefined;
  if (!existing) return null;
  if (existing.status === 'ready') return { ready: existing };
  if (now.getTime() - new Date(existing.claimed_at).getTime() < CLAIM_TTL_MS) return null;
  const { data: taken, error: takeError } = await db
    .from(TABLE)
    .update({ claimed_at: now.toISOString() })
    .eq('id', existing.id)
    .eq('status', 'generating')
    .eq('claimed_at', existing.claimed_at)
    .select('id');
  if (takeError) throw new Error(takeError.message);
  return taken?.length ? { id: existing.id } : null;
}

/**
 * Whether the subject has a finished match later than the one an edition
 * closes on. One small query, and the answer for nearly every page open: no.
 * (A result filled in late for an earlier match is picked up with the next
 * match; nothing is lost, the edition after it counts it.)
 */
async function playedSince(db: SupabaseClient, entity: RawEntity, asOf: string): Promise<boolean> {
  const base = db.from('fixtures').select('id').eq('status', 'finished').gt('kickoff_at', asOf);
  const scoped = entity.type === 'league' ? base.eq('competition_slug', entity.slug) : base.or(`home_team_id.eq.${entity.id},away_team_id.eq.${entity.id}`);
  const { data, error } = await scoped.limit(1);
  if (error) throw new Error(error.message);
  return (data?.length ?? 0) > 0;
}

async function claimsToday(db: SupabaseClient, now: Date): Promise<number> {
  const since = new Date(now.getTime() - 86_400_000).toISOString();
  const { count, error } = await db.from(TABLE).select('id', { count: 'exact', head: true }).gte('claimed_at', since);
  if (error) throw new Error(error.message);
  return count ?? 0;
}

/**
 * The page's preview: the latest edition if it is current, otherwise a new one
 * written now. Safe to call on every page open; it only reaches the model when
 * the subject has played since the latest edition.
 */
export async function ensurePreview(deps: PreviewDeps, target: PreviewTarget): Promise<PreviewResponse> {
  const { db } = deps;
  const now = deps.now?.() ?? new Date();
  const entity = await loadEntity(db, target);
  if (!entity) return { state: 'none', preview: null };

  const latestRow = await latestEdition(db, entity.id);
  const latest = toEdition(latestRow);
  // The common case: there is an edition and nothing has been played since. Answer without reading the season.
  if (latestRow && latest && !(await playedSince(db, entity, latestRow.as_of))) return { state: 'fresh', preview: latest };

  const snap = await loadSnapshot(db, entity, now);
  if (!snap.draft || !snap.brief) return { state: latest ? 'fresh' : 'none', preview: latest };
  const due = editionDue(latestRow ? { season: latestRow.season, matchesPlayed: latestRow.matches_played } : null, snap.scope);
  if (!due) return { state: latest ? 'fresh' : 'none', preview: latest };

  if ((await claimsToday(db, now)) >= (deps.dailyCap ?? DEFAULT_DAILY_CAP)) {
    deps.log?.(`[previews] daily cap reached; ${entity.slug} keeps its last edition`);
    return { state: 'unavailable', preview: latest };
  }
  const claimed = await claim(db, snap, now);
  if (!claimed) return { state: 'pending', preview: latest };
  if ('ready' in claimed) return { state: 'fresh', preview: toEdition(claimed.ready) ?? latest };

  try {
    const written = await writeEditorial(deps, snap.brief);
    const content = PreviewContentSchema.parse({ ...snap.draft, editorial: written.editorial });
    const generatedAt = new Date().toISOString();
    const { data, error } = await db
      .from(TABLE)
      .update({ status: 'ready', content, model: written.model, usage: written.usage, generated_at: generatedAt })
      .eq('id', claimed.id)
      .eq('status', 'generating')
      .select('id');
    if (error) throw new Error(error.message);
    if (!data?.length) throw new Error('The claim was taken over before the edition was stored');
    deps.log?.(`[previews] ${entity.slug}: edition after ${snap.scope.matchesPlayed} games (${written.model})`);
    return { state: 'generated', preview: { id: claimed.id, generatedAt, content } };
  } catch (err) {
    // Give the claim back so the next opener can try; a ready row is never touched.
    await db.from(TABLE).delete().eq('id', claimed.id).eq('status', 'generating');
    deps.log?.(`[previews] ${entity.slug}: ${err instanceof Error ? err.message : String(err)}`);
    return { state: 'unavailable', preview: latest };
  }
}
