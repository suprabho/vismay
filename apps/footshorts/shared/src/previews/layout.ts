import type { LeaguePreviewData, RaceClub, TeamPreviewData } from './types';

/**
 * Chart geometry shared by the web (SVG) and mobile (react-native-svg)
 * renderers, so a preview is the same drawing on both: each function turns a
 * widget's stored data into points and path strings in a viewBox the renderer
 * names. Pure; no platform imports.
 */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-12-14" → "14 Dec". */
export function formatDay(day: string): string {
  const [, m, d] = day.split('-').map(Number);
  if (!m || !d) return '';
  return `${d} ${MONTHS[m - 1]}`;
}

/** "2026-12-14" → "14 Dec 2026". */
export function formatDayLong(day: string): string {
  return `${formatDay(day)} ${day.slice(0, 4)}`;
}

/** A story stat's first word is set large, the rest beside it: `30 pts`, `18th → 6th`, `17 of 38`. */
export function statParts(value: string): [big: string, rest: string] {
  const at = value.indexOf(' ');
  return at < 0 ? [value, ''] : [value.slice(0, at), value.slice(at + 1)];
}

const r1 = (n: number) => Math.round(n * 10) / 10;

function linePath(points: Array<{ x: number; y: number }>): string {
  return points.map((p, i) => `${i ? 'L' : 'M'}${r1(p.x)} ${r1(p.y)}`).join(' ');
}

// ── the climb: league position by game ─────────────────────────────────────

export interface ClimbLayout {
  path: string;
  /** First, lowest and latest points, marked and labelled. */
  marks: Array<{ x: number; y: number; n: number; pos: number; date: string; anchor: 'start' | 'middle' | 'end'; role: 'first' | 'low' | 'high' | 'last' }>;
  /** Horizontal guides at first, middle and last place. */
  guides: Array<{ y: number; label: string }>;
  plot: { x0: number; x1: number; y0: number; y1: number };
}

export function climbLayout(climb: TeamPreviewData['climb'], clubs: number, width: number, height: number): ClimbLayout {
  const plot = { x0: 22, x1: width - 6, y0: 10, y1: height - 22 };
  const places = Math.max(clubs, ...climb.map((c) => c.pos), 2);
  const last = Math.max(climb.length, 2);
  const x = (n: number) => plot.x0 + ((n - 1) / (last - 1)) * (plot.x1 - plot.x0);
  const y = (pos: number) => plot.y0 + ((pos - 1) / (places - 1)) * (plot.y1 - plot.y0);
  const points = climb.map((c) => ({ x: x(c.n), y: y(c.pos) }));
  const guides = [1, Math.round((places + 1) / 2), places].map((p) => ({ y: y(p), label: String(p) }));
  const marks: ClimbLayout['marks'] = [];
  if (climb.length) {
    const first = climb[0]!;
    const end = climb[climb.length - 1]!;
    const low = climb.reduce((a, b) => (b.pos > a.pos ? b : a));
    const high = climb.reduce((a, b) => (b.pos < a.pos ? b : a));
    marks.push({ x: x(first.n), y: y(first.pos), ...first, anchor: 'start', role: 'first' });
    // The turning point worth a label: the low for a club that has climbed since, the high for one that has slid.
    // Only when it is a real turn (two places or more from where they are now) and its label has room between
    // the first and last ones; a club that has sat in the top two all season has no turn to mark.
    const turn = low.pos - end.pos >= end.pos - high.pos ? low : high;
    const tx = x(turn.n);
    const span = plot.x1 - plot.x0;
    if (turn !== first && turn !== end && Math.abs(turn.pos - end.pos) >= 2 && tx > plot.x0 + span * 0.3 && tx < plot.x1 - span * 0.3) {
      marks.push({ x: tx, y: y(turn.pos), ...turn, anchor: 'middle', role: turn === low ? 'low' : 'high' });
    }
    if (end !== first) marks.push({ x: x(end.n), y: y(end.pos), ...end, anchor: 'end', role: 'last' });
  }
  return { path: linePath(points), marks, guides, plot };
}

// ── the race: points by game ───────────────────────────────────────────────

export interface RaceLayout {
  lines: Array<{ club: RaceClub['club']; colour: string; path: string; end: { x: number; y: number }; labelY: number; points: number }>;
  /** The rest of the league, drawn faint. */
  field: string[];
  /** Guides at round thirds of the points scale. */
  guides: Array<{ y: number; label: string }>;
  plot: { x0: number; x1: number; y0: number; y1: number };
  /** Games on the x axis: the most any club has played. */
  rounds: number;
}

export function raceLayout(data: Pick<LeaguePreviewData, 'race' | 'field' | 'rounds'>, width: number, height: number, labelGutter = 46): RaceLayout {
  const plot = { x0: 20, x1: width - labelGutter, y0: 8, y1: height - 16 };
  const playedMax = Math.max(1, ...data.race.map((r) => r.points.length), ...data.field.map((f) => f.length));
  // The x axis runs to the games played, not the season's length: a full axis would squash a young season into a corner.
  const rounds = Math.min(data.rounds, playedMax);
  const top = Math.max(3, ...data.race.map((r) => r.points[r.points.length - 1] ?? 0));
  const scale = Math.ceil(top / 10) * 10;
  const x = (n: number) => plot.x0 + (n / rounds) * (plot.x1 - plot.x0);
  const y = (pts: number) => plot.y1 - (pts / scale) * (plot.y1 - plot.y0);
  const path = (pts: number[]) => linePath([{ x: x(0), y: y(0) }, ...pts.map((p, i) => ({ x: x(i + 1), y: y(p) }))]);

  const lines = data.race.map((r) => {
    const pts = r.points[r.points.length - 1] ?? 0;
    const end = { x: x(r.points.length), y: y(pts) };
    return { club: r.club, colour: r.colour, path: path(r.points), end, labelY: end.y, points: pts };
  });
  // End labels can't overlap: walk down the leaders and push each label at least a line below the one above.
  const gap = 10.5;
  const ordered = [...lines].sort((a, b) => a.labelY - b.labelY);
  for (let i = 1; i < ordered.length; i++) ordered[i]!.labelY = Math.max(ordered[i]!.labelY, ordered[i - 1]!.labelY + gap);
  const overflow = (ordered[ordered.length - 1]?.labelY ?? 0) - plot.y1;
  if (overflow > 0) for (const l of ordered) l.labelY -= overflow;

  const step = scale / 2;
  const guides = [0, step, scale].map((p) => ({ y: y(p), label: String(p) }));
  return { lines, field: data.field.map(path), guides, plot, rounds };
}

// ── the lead: who was top after each match day ─────────────────────────────

export interface LeadRun {
  clubId: string;
  /** Index of the first and last match day of the run. */
  from: number;
  to: number;
  fromDate: string;
  toDate: string;
}

/** Consecutive match days under the same leader, merged into runs. */
export function leadRuns(lead: LeaguePreviewData['lead']): LeadRun[] {
  const runs: LeadRun[] = [];
  lead.forEach((l, i) => {
    const run = runs[runs.length - 1];
    if (run && run.clubId === l.clubId) {
      run.to = i;
      run.toDate = l.date;
    } else runs.push({ clubId: l.clubId, from: i, to: i, fromDate: l.date, toDate: l.date });
  });
  return runs;
}

// ── the calendar: a month of day cells ─────────────────────────────────────

export interface CalendarMonth {
  key: string;
  label: string;
  /** Day cells in a Monday-first week grid. */
  days: Array<{ date: string; col: number; row: number }>;
  rows: number;
}

export function calendarMonth(month: string): CalendarMonth {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const first = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
  const days = Array.from({ length: count }, (_, d) => {
    const idx = first + d;
    return { date: `${month}-${String(d + 1).padStart(2, '0')}`, col: idx % 7, row: Math.floor(idx / 7) };
  });
  return { key: month, label: (MONTHS[m - 1] ?? '').toUpperCase(), days, rows: Math.ceil((first + count) / 7) };
}
