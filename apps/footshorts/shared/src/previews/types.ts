import { z } from 'zod';

/**
 * The stored shape of a page preview (`entity_previews.content`).
 *
 * A preview is a season spread for one league / team / competition page, in
 * the visual language of the season-book spreads (admin › Books): an
 * AI-written editorial block (headline, one story stat, a 30-word story, up to
 * four key moments) over a frozen copy of the data its widgets draw. Nothing
 * here is recomputed at render time: an edition shows the season as it stood
 * when it was written, which is why it carries its own palette and names.
 *
 * Bump `PREVIEW_VERSION` when a renderer could not draw an older edition any
 * more; renderers skip editions whose version they do not know.
 */
export const PREVIEW_VERSION = 1;

export const PreviewKindSchema = z.enum(['team', 'league', 'competition']);
export type PreviewKind = z.infer<typeof PreviewKindSchema>;

const ResultSchema = z.enum(['W', 'D', 'L']);
export type Result = z.infer<typeof ResultSchema>;

const hex = z.string().regex(/^#[0-9A-Fa-f]{6}$/);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** Roles follow the spread palette: the first block sits on `ground`, the second on `ground2`. */
export const PreviewPaletteSchema = z.object({
  ground: hex,
  ground2: hex,
  /** Kicker, story stat, section headers, wins. */
  highlight: hex,
  /** Losses and eliminations. */
  accent: hex,
  /** Draws and secondary marks. */
  draw: hex,
  text: hex,
});
export type PreviewPalette = z.infer<typeof PreviewPaletteSchema>;

export const PreviewSubjectSchema = z.object({
  id: z.string(),
  type: z.enum(['team', 'league']),
  slug: z.string(),
  name: z.string(),
  shortName: z.string(),
  /** Two to four capitals under the mark: ARS, PL, UCL. */
  code: z.string(),
  crestUrl: z.string().nullable(),
  country: z.string().nullable(),
});
export type PreviewSubject = z.infer<typeof PreviewSubjectSchema>;

// ── editorial ──────────────────────────────────────────────────────────────

export const HEADLINE_MAX_CHARS = 40;
export const STORY_MAX_WORDS = 30;
/** Past `STORY_MAX_WORDS` a story is sent back once to be tightened, but kept if it is still a little long; past this it is rejected. */
export const STORY_HARD_MAX_WORDS = 40;
export const MOMENT_MAX_CHARS = 72;
export const MOMENTS_MAX = 4;

export const PreviewMomentSchema = z.object({
  date: day,
  fixtureId: z.string(),
  text: z.string().max(MOMENT_MAX_CHARS + 8),
});
export type PreviewMoment = z.infer<typeof PreviewMomentSchema>;

export const PreviewEditorialSchema = z.object({
  /** The claim. Set in capitals over two lines. */
  headline: z.string().min(1).max(HEADLINE_MAX_CHARS + 4),
  /** `value` is split at its first space: the first word is set large (`30 pts`, `18th → 6th`). */
  storyStat: z.object({ id: z.string(), value: z.string(), label: z.string() }),
  story: z.string().min(1),
  moments: z.array(PreviewMomentSchema).max(MOMENTS_MAX),
});
export type PreviewEditorial = z.infer<typeof PreviewEditorialSchema>;

// ── widgets' data ──────────────────────────────────────────────────────────

const ClubRefSchema = z.object({
  id: z.string(),
  slug: z.string().nullable(),
  name: z.string(),
  code: z.string(),
  crestUrl: z.string().nullable(),
});
export type ClubRef = z.infer<typeof ClubRefSchema>;

/** Big figures in the season-record strip: `['3rd', 'Premier League']`. */
const RecordItemSchema = z.object({ value: z.string(), label: z.string() });
export type RecordItem = z.infer<typeof RecordItemSchema>;

const TableRowSchema = z.object({
  pos: z.number().int(),
  club: ClubRefSchema,
  played: z.number().int(),
  won: z.number().int(),
  drawn: z.number().int(),
  lost: z.number().int(),
  gf: z.number().int(),
  ga: z.number().int(),
  gd: z.number().int(),
  pts: z.number().int(),
  /** Every result so far, in order, drawn as pips. */
  results: z.array(ResultSchema),
});
export type TableRow = z.infer<typeof TableRowSchema>;

/** A line drawn under place `after`; `label` says what it divides ("Top 4: Champions League places"). */
const TableZoneSchema = z.object({ after: z.number().int(), label: z.string() });
export type TableZone = z.infer<typeof TableZoneSchema>;

const TeamGameSchema = z.object({
  id: z.string(),
  date: day,
  competition: z.string(),
  /** How the calendar draws it: a square (league), a circle (Europe), a diamond (cup). */
  competitionKind: z.enum(['league', 'europe', 'cup']),
  home: z.boolean(),
  opponent: z.object({ name: z.string(), code: z.string() }),
  gf: z.number().int(),
  ga: z.number().int(),
  result: ResultSchema,
});
export type TeamGame = z.infer<typeof TeamGameSchema>;

export const TeamPreviewDataSchema = z.object({
  league: z.object({ slug: z.string(), name: z.string(), code: z.string(), teams: z.number().int() }).nullable(),
  /** League position after each league game, in order. */
  climb: z.array(z.object({ n: z.number().int(), date: day, pos: z.number().int() })),
  /** The months the calendar shows, `YYYY-MM`, first to last. */
  months: z.array(z.string().regex(/^\d{4}-\d{2}$/)),
  /** Every finished game this season, all competitions, oldest first. */
  games: z.array(TeamGameSchema),
  /** Fixtures still to come, for the calendar's open rings. */
  upcoming: z.array(z.object({ date: day, competitionKind: z.enum(['league', 'europe', 'cup']) })),
  record: z.array(RecordItemSchema),
  /** Home and away league records, for the split bars. */
  split: z
    .object({
      home: z.object({ played: z.number().int(), won: z.number().int(), drawn: z.number().int(), lost: z.number().int(), gf: z.number().int(), ga: z.number().int() }),
      away: z.object({ played: z.number().int(), won: z.number().int(), drawn: z.number().int(), lost: z.number().int(), gf: z.number().int(), ga: z.number().int() }),
    })
    .nullable(),
  /** The league table around the club, with its own row marked. */
  neighbours: z.array(TableRowSchema),
});
export type TeamPreviewData = z.infer<typeof TeamPreviewDataSchema>;

const RaceClubSchema = z.object({
  club: ClubRefSchema,
  colour: hex,
  /** Points after each of the club's games. */
  points: z.array(z.number().int()),
});
export type RaceClub = z.infer<typeof RaceClubSchema>;

export const LeaguePreviewDataSchema = z.object({
  /** Games a full season has per club. */
  rounds: z.number().int(),
  /** The clubs drawn in colour in the race, leader first. */
  race: z.array(RaceClubSchema),
  /** Every other club's points line, drawn faint behind the race. */
  field: z.array(z.array(z.number().int())),
  /** Who was top at the end of each match day. */
  lead: z.array(z.object({ date: day, clubId: z.string() })),
  /** Clubs that have led, with the match days they held the lead, most first. */
  leaders: z.array(z.object({ club: ClubRefSchema, colour: hex, days: z.number().int() })),
  record: z.array(RecordItemSchema),
  table: z.array(TableRowSchema),
  zones: z.array(TableZoneSchema),
});
export type LeaguePreviewData = z.infer<typeof LeaguePreviewDataSchema>;

const TieSchema = z.object({
  home: z.object({ name: z.string(), code: z.string(), crestUrl: z.string().nullable() }),
  away: z.object({ name: z.string(), code: z.string(), crestUrl: z.string().nullable() }),
  /** Legs in order, scores from the first leg's home side's point of view. */
  legs: z.array(z.object({ date: day, home: z.number().int().nullable(), away: z.number().int().nullable() })),
  /** Aggregate over the legs played, or null before the first. */
  aggregate: z.tuple([z.number().int(), z.number().int()]).nullable(),
});
export type Tie = z.infer<typeof TieSchema>;

export const CompetitionPreviewDataSchema = z.object({
  /** The table phase: one league table, or groups. Empty for a straight knockout. */
  tables: z.array(z.object({ label: z.string(), rows: z.array(TableRowSchema), zones: z.array(TableZoneSchema) })),
  /** Knockout rounds reached so far, earliest first. */
  rounds: z.array(z.object({ stage: z.string(), label: z.string(), ties: z.array(TieSchema) })),
  /** Clubs per country, most first. */
  field: z.array(z.object({ country: z.string(), clubs: z.number().int() })),
  record: z.array(RecordItemSchema),
});
export type CompetitionPreviewData = z.infer<typeof CompetitionPreviewDataSchema>;

// ── the edition ────────────────────────────────────────────────────────────

const base = {
  version: z.literal(PREVIEW_VERSION),
  subject: PreviewSubjectSchema,
  /** `fixtures.season` of the subject's competition, e.g. `26-27`. */
  season: z.string(),
  /** Display form: `2026/27`. */
  seasonLabel: z.string(),
  /** Day of the latest finished match the edition covers. */
  asOf: day,
  matchesPlayed: z.number().int(),
  palette: PreviewPaletteSchema,
  editorial: PreviewEditorialSchema,
};

export const PreviewContentSchema = z.discriminatedUnion('kind', [
  z.object({ ...base, kind: z.literal('team'), data: TeamPreviewDataSchema }),
  z.object({ ...base, kind: z.literal('league'), data: LeaguePreviewDataSchema }),
  z.object({ ...base, kind: z.literal('competition'), data: CompetitionPreviewDataSchema }),
]);
export type PreviewContent = z.infer<typeof PreviewContentSchema>;
export type TeamPreview = Extract<PreviewContent, { kind: 'team' }>;
export type LeaguePreview = Extract<PreviewContent, { kind: 'league' }>;
export type CompetitionPreview = Extract<PreviewContent, { kind: 'competition' }>;

/** A stored edition as a page reads it. */
export interface PreviewEdition {
  id: string;
  generatedAt: string;
  content: PreviewContent;
}

/** One line of a page's edition list. */
export interface PreviewEditionRef {
  id: string;
  asOf: string;
  matchesPlayed: number;
  generatedAt: string;
}

/**
 * What GET /api/previews answers.
 *
 * `fresh`: the edition returned is current. `generated`: it was written by
 * this request. `pending`: another request is writing the next edition; the
 * one returned (if any) is the previous one, and the page should look again
 * shortly. `none`: the subject has nothing to preview yet (no finished match
 * this season). `unavailable`: a new edition is due but could not be written;
 * the previous one is returned.
 */
export type PreviewState = 'fresh' | 'generated' | 'pending' | 'none' | 'unavailable';

export interface PreviewResponse {
  state: PreviewState;
  preview: PreviewEdition | null;
}
