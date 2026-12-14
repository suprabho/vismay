'use client';

import type { ReactNode } from 'react';
import type { Icon } from '@phosphor-icons/react';
import {
  calendarMonth,
  climbLayout,
  formatDay,
  leadRuns,
  ordinal,
  raceLayout,
  resultColours,
  type CompetitionPreviewData,
  type LeaguePreviewData,
  type PreviewMoment,
  type PreviewPalette,
  type RecordItem,
  type Result,
  type TableRow,
  type TableZone,
  type TeamPreviewData,
} from '@footshorts/shared/previews';

/**
 * A preview's widgets, in the season-book spread's language: a caps header in
 * the highlight colour with an outline icon, thin white rules, tabular
 * figures, results as small marks (highlight win, grey draw, accent loss).
 * Each takes the stored data for its module and the edition's palette, and
 * draws at any width from a phone column up.
 */

type P = PreviewPalette;
type Ground = 'ground' | 'ground2';

export function SectionHeader({ icon: IconCmp, title, palette, aside }: { icon: Icon; title: string; palette: P; aside?: ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <h3 className="flex min-w-0 items-center gap-2 text-[11px] font-bold uppercase leading-none tracking-[0.04em]" style={{ color: palette.highlight }}>
        <IconCmp size={16} weight="regular" aria-hidden className="shrink-0" />
        <span className="truncate">{title}</span>
      </h3>
      {aside}
    </div>
  );
}

export function Rule({ palette }: { palette: P }) {
  return <div aria-hidden className="h-px w-full" style={{ background: palette.text, opacity: 0.28 }} />;
}

// ── the climb ──────────────────────────────────────────────────────────────

export function Climb({ data, palette }: { data: TeamPreviewData; palette: P }) {
  const W = 320;
  const H = 150;
  const clubs = data.league?.teams ?? 20;
  const l = climbLayout(data.climb, clubs, W, H);
  const first = data.climb[0];
  const last = data.climb[data.climb.length - 1];
  const label = first && last ? `League position by game: ${ordinal(first.pos)} after game 1, ${ordinal(last.pos)} after game ${last.n}.` : 'League position by game';
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="block h-auto w-full">
      {l.guides.map((g) => (
        <g key={g.label}>
          <line x1={l.plot.x0} x2={l.plot.x1} y1={g.y} y2={g.y} stroke={palette.text} strokeOpacity={0.3} strokeWidth={0.6} />
          <text x={l.plot.x0 - 6} y={g.y + 3} fontSize={9} textAnchor="end" fill={palette.text} fillOpacity={0.85}>{g.label}</text>
        </g>
      ))}
      <path d={l.path} fill="none" stroke={palette.highlight} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      {l.marks.map((m) => (
        <g key={m.role}>
          <rect x={m.x - 3} y={m.y - 3} width={6} height={6} fill={palette.highlight} />
          <text x={m.anchor === 'start' ? l.plot.x0 : m.anchor === 'end' ? l.plot.x1 : m.x} y={H - 5} fontSize={9} textAnchor={m.anchor} fill={palette.text}>
            {m.role === 'low' || m.role === 'high' ? `G${m.n} · ${ordinal(m.pos)}, ${formatDay(m.date)}` : `G${m.n} · ${ordinal(m.pos)}`}
          </text>
        </g>
      ))}
    </svg>
  );
}

// ── the race ───────────────────────────────────────────────────────────────

export function Race({ data, palette }: { data: LeaguePreviewData; palette: P }) {
  const W = 320;
  const H = 200;
  const l = raceLayout(data, W, H);
  const label = `Points by game for the top ${l.lines.length}: ${l.lines.map((x) => `${x.club.name} ${x.points}`).join(', ')}.`;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="block h-auto w-full">
      {l.guides.map((g) => (
        <g key={g.label}>
          <line x1={l.plot.x0} x2={l.plot.x1} y1={g.y} y2={g.y} stroke={palette.text} strokeOpacity={0.3} strokeWidth={0.6} />
          <text x={l.plot.x0 - 5} y={g.y + 3} fontSize={9} textAnchor="end" fill={palette.text} fillOpacity={0.85}>{g.label}</text>
        </g>
      ))}
      {l.field.map((d, i) => <path key={i} d={d} fill="none" stroke={palette.text} strokeOpacity={0.16} strokeWidth={0.8} />)}
      {[...l.lines].reverse().map((line) => (
        <g key={line.club.id}>
          <path d={line.path} fill="none" stroke={line.colour} strokeWidth={line === l.lines[0] ? 2.4 : 1.6} strokeLinejoin="round" strokeLinecap="round" />
          <circle cx={line.end.x} cy={line.end.y} r={2.6} fill={line.colour} />
          <text x={line.end.x + 6} y={line.labelY + 3} fontSize={9} fontWeight={700} fill={line.colour}>
            {line.club.code}
            <tspan fontWeight={400} fill={palette.text} dx={3}>{line.points}</tspan>
          </text>
        </g>
      ))}
      <text x={l.plot.x0} y={H - 3} fontSize={9} fill={palette.text} fillOpacity={0.85}>Game 1</text>
      <text x={l.plot.x1} y={H - 3} fontSize={9} textAnchor="end" fill={palette.text} fillOpacity={0.85}>Game {l.rounds}</text>
    </svg>
  );
}

// ── the lead ───────────────────────────────────────────────────────────────

export function LeadStrip({ data, palette }: { data: LeaguePreviewData; palette: P }) {
  const runs = leadRuns(data.lead);
  const total = data.lead.length;
  const colour = (id: string) => data.leaders.find((l) => l.club.id === id)?.colour ?? palette.draw;
  if (!total) return null;
  return (
    <div>
      <div className="flex h-4 w-full gap-px overflow-hidden rounded-[2px]" role="img" aria-label={`Leaders by match day: ${data.leaders.map((l) => `${l.club.name} ${l.days}`).join(', ')}.`}>
        {runs.map((r) => (
          <div key={r.from} style={{ flexGrow: r.to - r.from + 1, flexBasis: 0, background: colour(r.clubId) }} title={`${formatDay(r.fromDate)} to ${formatDay(r.toDate)}`} />
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[10px] opacity-80">
        <span>{formatDay(data.lead[0]!.date)}</span>
        <span>{formatDay(data.lead[total - 1]!.date)}</span>
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px]">
        {data.leaders.map((l) => (
          <li key={l.club.id} className="flex items-center gap-1.5">
            <span aria-hidden className="h-2 w-2 rounded-[1px]" style={{ background: l.colour }} />
            <span className="font-semibold">{l.club.name}</span>
            <span className="tabular-nums opacity-80">{l.days} of {total} match days</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ── the calendar ───────────────────────────────────────────────────────────

type Shape = 'league' | 'europe' | 'cup';

function Mark({ shape, cx, cy, fill, stroke, size = 5.5 }: { shape: Shape; cx: number; cy: number; fill?: string; stroke?: string; size?: number }) {
  const h = size / 2;
  const common = { fill: fill ?? 'none', stroke, strokeWidth: stroke ? 0.8 : undefined };
  if (shape === 'europe') return <circle cx={cx} cy={cy} r={h} {...common} />;
  if (shape === 'cup') return <rect x={cx - h * 0.82} y={cy - h * 0.82} width={size * 0.82} height={size * 0.82} transform={`rotate(45 ${cx} ${cy})`} {...common} />;
  return <rect x={cx - h} y={cy - h} width={size} height={size} {...common} />;
}

export function Calendar({ data, moments, palette }: { data: TeamPreviewData; moments: PreviewMoment[]; palette: P }) {
  const rc = resultColours(palette, 'ground');
  const byDate = new Map(data.games.map((g) => [g.date, g]));
  const next = new Map(data.upcoming.map((u) => [u.date, u]));
  const ringed = new Set(moments.map((m) => m.date));
  const kinds = new Set<Shape>([...data.games.map((g) => g.competitionKind), ...data.upcoming.map((u) => u.competitionKind)]);
  const COL = 11;
  const ROW = 8.5;
  return (
    <div>
      <div className="grid grid-cols-4 gap-x-4 gap-y-3 sm:grid-cols-5">
        {data.months.map((m) => {
          const month = calendarMonth(m);
          return (
            <svg key={m} viewBox={`0 0 ${COL * 7} ${14 + 6 * ROW}`} className="block h-auto w-full" role="img" aria-label={`${month.label}: ${data.games.filter((g) => g.date.startsWith(m)).map((g) => `${g.result} ${g.gf}-${g.ga} v ${g.opponent.name}`).join(', ') || 'no games played'}`}>
              <text x={0} y={8} fontSize={8.5} fontWeight={700} fill={palette.text}>{month.label}</text>
              {month.days.map((d) => {
                const cx = d.col * COL + COL / 2;
                const cy = 14 + d.row * ROW + ROW / 2;
                const game = byDate.get(d.date);
                const coming = next.get(d.date);
                return (
                  <g key={d.date}>
                    {!game && !coming && <circle cx={cx} cy={cy} r={0.7} fill={palette.text} fillOpacity={0.3} />}
                    {coming && !game && <Mark shape={coming.competitionKind} cx={cx} cy={cy} stroke={palette.text} size={5} />}
                    {game && <Mark shape={game.competitionKind} cx={cx} cy={cy} fill={rc[game.result]} />}
                    {game && ringed.has(d.date) && <circle cx={cx} cy={cy} r={5} fill="none" stroke={palette.highlight} strokeWidth={0.8} />}
                  </g>
                );
              })}
            </svg>
          );
        })}
      </div>
      <ul className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] opacity-90">
        {(['W', 'D', 'L'] as const).map((r) => (
          <li key={r} className="flex items-center gap-1">
            <span aria-hidden className="h-[7px] w-[7px] rounded-full" style={{ background: rc[r] }} />
            {r === 'W' ? 'Win' : r === 'D' ? 'Draw' : 'Loss'}
          </li>
        ))}
        {kinds.size > 1 && (['league', 'europe', 'cup'] as const).filter((k) => kinds.has(k)).map((k) => (
          <li key={k} className="flex items-center gap-1">
            <svg viewBox="0 0 8 8" width={8} height={8} aria-hidden><Mark shape={k} cx={4} cy={4} fill={palette.text} size={6} /></svg>
            {k === 'league' ? 'League' : k === 'europe' ? 'Europe' : 'Cup'}
          </li>
        ))}
        {data.upcoming.length > 0 && (
          <li className="flex items-center gap-1">
            <svg viewBox="0 0 8 8" width={8} height={8} aria-hidden><Mark shape="league" cx={4} cy={4} stroke={palette.text} size={5.5} /></svg>
            To play
          </li>
        )}
        {ringed.size > 0 && (
          <li className="flex items-center gap-1">
            <svg viewBox="0 0 10 10" width={10} height={10} aria-hidden><circle cx={5} cy={5} r={4} fill="none" stroke={palette.highlight} strokeWidth={1} /></svg>
            Key moment
          </li>
        )}
      </ul>
    </div>
  );
}

// ── key moments ────────────────────────────────────────────────────────────

export function Moments({ moments, palette }: { moments: PreviewMoment[]; palette: P }) {
  if (!moments.length) return null;
  return (
    <ol className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
      {moments.map((m) => (
        <li key={m.fixtureId} className="border-t pt-2 text-[12px] leading-[1.35]" style={{ borderColor: palette.highlight }}>
          <span className="block text-[11px] font-bold" style={{ color: palette.highlight }}>{formatDay(m.date)}</span>
          {m.text}
        </li>
      ))}
    </ol>
  );
}

// ── season record ──────────────────────────────────────────────────────────

export function RecordStrip({ items }: { items: RecordItem[] }) {
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-4">
      {items.map((it) => (
        <div key={it.label} className="min-w-0">
          <dd className="text-[26px] font-extrabold leading-none tabular-nums">{it.value}</dd>
          <dt className="mt-1.5 text-[10px] uppercase leading-tight tracking-[0.04em] opacity-90">{it.label}</dt>
        </div>
      ))}
    </dl>
  );
}

// ── tables ─────────────────────────────────────────────────────────────────

function Pips({ results, colours }: { results: Result[]; colours: Record<Result, string> }) {
  return (
    <span className="flex min-w-0 flex-1 items-center gap-px" aria-hidden>
      {results.map((r, i) => (
        <span key={i} className="h-[6px] min-w-[2px] max-w-[6px] flex-1 rounded-[1px] sm:max-w-[9px]" style={{ background: colours[r] }} />
      ))}
    </span>
  );
}

export function Table({ rows, zones = [], ownId, palette, on = 'ground2' }: { rows: TableRow[]; zones?: TableZone[]; ownId?: string; palette: P; on?: Ground }) {
  const rc = resultColours(palette, on);
  const zoneAfter = new Map(zones.map((z) => [z.after, z.label]));
  return (
    <table className="w-full table-fixed border-collapse text-[12px] tabular-nums">
      <thead>
        <tr className="text-[10px] uppercase tracking-[0.04em] opacity-80">
          <th scope="col" className="w-6 pb-1.5 text-left font-medium"><span className="sr-only">Position</span></th>
          <th scope="col" className="w-[36%] pb-1.5 text-left font-medium">Club</th>
          <th scope="col" className="pb-1.5 text-left font-medium">Every result</th>
          <th scope="col" className="w-7 pb-1.5 text-right font-medium">P</th>
          <th scope="col" className="w-8 pb-1.5 text-right font-medium">GD</th>
          <th scope="col" className="w-8 pb-1.5 text-right font-medium">Pts</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => {
          const own = r.club.id === ownId;
          const zone = zoneAfter.get(r.pos);
          return (
            <tr key={r.club.id} className={zone ? 'border-b border-dashed' : ''} style={{ borderColor: zone ? `${palette.text}66` : undefined, color: own ? palette.highlight : undefined }} title={zone}>
              <td className="py-[5px] text-left opacity-80">{r.pos}</td>
              <th scope="row" className={`truncate py-[5px] pr-2 text-left ${own ? 'font-bold' : 'font-medium'}`}>
                <span className="inline-flex max-w-full items-center gap-1.5 align-middle">
                  {r.club.crestUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={r.club.crestUrl} alt="" className="h-3.5 w-3.5 shrink-0 object-contain" loading="lazy" />
                  ) : null}
                  <span className="truncate">{r.club.name}</span>
                </span>
              </th>
              <td className="py-[5px] pr-2"><span className="flex"><Pips results={r.results} colours={rc} /></span></td>
              <td className="py-[5px] text-right">{r.played}</td>
              <td className="py-[5px] text-right">{r.gd > 0 ? `+${r.gd}` : r.gd}</td>
              <td className="py-[5px] text-right font-bold">{r.pts}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

export function ZoneNotes({ zones }: { zones: TableZone[] }) {
  if (!zones.length) return null;
  return (
    <p className="mt-2 text-[10px] leading-snug opacity-80">Dashed lines: {zones.map((z) => z.label).join(' · ')}</p>
  );
}

// ── home and away ──────────────────────────────────────────────────────────

export function SplitBars({ data, palette }: { data: NonNullable<TeamPreviewData['split']>; palette: P }) {
  const rc = resultColours(palette, 'ground2');
  const row = (label: string, s: NonNullable<TeamPreviewData['split']>['home']) => (
    <div className="grid grid-cols-[3rem_1fr_auto] items-center gap-3 text-[12px]">
      <span className="text-[10px] font-medium uppercase tracking-[0.04em] opacity-90">{label}</span>
      <span className="flex h-3 gap-px overflow-hidden rounded-[2px]" role="img" aria-label={`${s.won} wins, ${s.drawn} draws, ${s.lost} losses`}>
        {s.won > 0 && <span style={{ flexGrow: s.won, flexBasis: 0, background: rc.W }} />}
        {s.drawn > 0 && <span style={{ flexGrow: s.drawn, flexBasis: 0, background: rc.D }} />}
        {s.lost > 0 && <span style={{ flexGrow: s.lost, flexBasis: 0, background: rc.L }} />}
      </span>
      <span className="tabular-nums">
        <span className="font-bold">{s.won}-{s.drawn}-{s.lost}</span>
        <span className="ml-2 opacity-80">{s.gf}:{s.ga}</span>
      </span>
    </div>
  );
  return (
    <div className="space-y-2">
      {row('Home', data.home)}
      {row('Away', data.away)}
    </div>
  );
}

// ── the field: clubs by country ────────────────────────────────────────────

export function Field({ data, palette }: { data: CompetitionPreviewData['field']; palette: P }) {
  // A row of squares per country with two clubs or more; the countries with one share a line.
  const shown = data.filter((f) => f.clubs > 1);
  const rest = data.filter((f) => f.clubs === 1);
  return (
    <ul className="space-y-[5px] text-[12px]">
      {shown.map((f) => (
        <li key={f.country} className="grid grid-cols-[6.5rem_1fr] items-center gap-2">
          <span className="truncate">{f.country}</span>
          <span className="flex items-center gap-[3px]" role="img" aria-label={`${f.clubs} clubs`}>
            {Array.from({ length: f.clubs }, (_, i) => <span key={i} className="h-2.5 w-2.5 rounded-[2px]" style={{ background: palette.highlight }} />)}
            <span className="ml-1 tabular-nums opacity-80">{f.clubs}</span>
          </span>
        </li>
      ))}
      {rest.length > 0 && (
        <li className="pt-0.5 text-[11px] leading-snug opacity-80">One each: {rest.map((f) => f.country).join(', ')}</li>
      )}
    </ul>
  );
}

// ── the knockouts ──────────────────────────────────────────────────────────

export function Rounds({ rounds, palette }: { rounds: CompetitionPreviewData['rounds']; palette: P }) {
  return (
    <div className="space-y-4">
      {rounds.map((r) => (
        <div key={r.stage}>
          <h4 className="mb-1.5 text-[10px] font-bold uppercase tracking-[0.04em] opacity-90">{r.label}</h4>
          <ul className="grid grid-cols-1 gap-x-6 gap-y-1 text-[12px] sm:grid-cols-2">
            {r.ties.map((t, i) => {
              const agg = t.aggregate;
              const homeUp = agg ? agg[0] > agg[1] : false;
              const awayUp = agg ? agg[1] > agg[0] : false;
              return (
                <li key={i} className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 border-b py-1" style={{ borderColor: `${palette.text}26` }}>
                  <span className={`truncate text-right ${homeUp ? 'font-bold' : ''}`} style={{ color: homeUp ? palette.highlight : undefined }}>{t.home.name}</span>
                  <span className="min-w-[3.25rem] text-center font-bold tabular-nums">
                    {agg ? `${agg[0]}–${agg[1]}` : formatDay(t.legs[0]?.date ?? '')}
                  </span>
                  <span className={`truncate ${awayUp ? 'font-bold' : ''}`} style={{ color: awayUp ? palette.highlight : undefined }}>{t.away.name}</span>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}
