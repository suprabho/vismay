import type { ReactNode } from 'react';
import { Text, View, type TextStyle } from 'react-native';
import { Image } from 'expo-image';
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText, TSpan } from 'react-native-svg';
import type { Icon } from 'phosphor-react-native';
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
 * A preview's widgets on native: the same drawings as the web app's
 * (`web/components/preview/widgets.tsx`), from the same stored data and the
 * same geometry (`@footshorts/shared/previews` layout). Keep the two in step.
 *
 * React Native text doesn't inherit colour or family from its container, so
 * every string goes through `T`, which carries the spread face and the
 * edition's text colour.
 */

type P = PreviewPalette;
type Ground = 'ground' | 'ground2';

/** Archivo, one registered family per weight (see app/_layout.tsx). */
export const archivo = {
  regular: 'Archivo_400Regular',
  medium: 'Archivo_500Medium',
  bold: 'Archivo_700Bold',
  extraBold: 'Archivo_800ExtraBold',
} as const;

export function T({
  children,
  size = 12,
  weight = 'regular',
  color,
  opacity,
  caps,
  tabular,
  style,
  numberOfLines,
}: {
  children: ReactNode;
  size?: number;
  weight?: keyof typeof archivo;
  color: string;
  opacity?: number;
  caps?: boolean;
  tabular?: boolean;
  style?: TextStyle;
  numberOfLines?: number;
}) {
  return (
    <Text
      numberOfLines={numberOfLines}
      style={[
        { fontFamily: archivo[weight], fontSize: size, color, opacity },
        caps ? { textTransform: 'uppercase', letterSpacing: size * 0.04 } : null,
        tabular ? { fontVariant: ['tabular-nums'] } : null,
        style,
      ]}
    >
      {children}
    </Text>
  );
}

export function SectionHeader({ icon: IconCmp, title, palette }: { icon: Icon; title: string; palette: P }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 }} accessibilityRole="header">
      <IconCmp size={16} color={palette.highlight} />
      <T size={11} weight="bold" color={palette.highlight} caps numberOfLines={1} style={{ flexShrink: 1 }}>{title}</T>
    </View>
  );
}

export function Rule({ palette }: { palette: P }) {
  return <View style={{ height: 1, backgroundColor: palette.text, opacity: 0.28 }} />;
}

// ── the climb ──────────────────────────────────────────────────────────────

export function Climb({ data, palette }: { data: TeamPreviewData; palette: P }) {
  const W = 320;
  const H = 150;
  const l = climbLayout(data.climb, data.league?.teams ?? 20, W, H);
  const first = data.climb[0];
  const last = data.climb[data.climb.length - 1];
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={first && last ? `League position by game: ${ordinal(first.pos)} after game 1, ${ordinal(last.pos)} after game ${last.n}.` : 'League position by game'}>
      <Svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ aspectRatio: W / H }}>
        {l.guides.map((g) => (
          <G key={g.label}>
            <Line x1={l.plot.x0} x2={l.plot.x1} y1={g.y} y2={g.y} stroke={palette.text} strokeOpacity={0.3} strokeWidth={0.6} />
            <SvgText x={l.plot.x0 - 6} y={g.y + 3} fontSize={9} fontFamily={archivo.regular} textAnchor="end" fill={palette.text} fillOpacity={0.85}>{g.label}</SvgText>
          </G>
        ))}
        <Path d={l.path} fill="none" stroke={palette.highlight} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {l.marks.map((m) => (
          <G key={m.role}>
            <Rect x={m.x - 3} y={m.y - 3} width={6} height={6} fill={palette.highlight} />
            <SvgText x={m.anchor === 'start' ? l.plot.x0 : m.anchor === 'end' ? l.plot.x1 : m.x} y={H - 5} fontSize={9} fontFamily={archivo.regular} textAnchor={m.anchor} fill={palette.text}>
              {m.role === 'low' || m.role === 'high' ? `G${m.n} · ${ordinal(m.pos)}, ${formatDay(m.date)}` : `G${m.n} · ${ordinal(m.pos)}`}
            </SvgText>
          </G>
        ))}
      </Svg>
    </View>
  );
}

// ── the race ───────────────────────────────────────────────────────────────

export function Race({ data, palette }: { data: LeaguePreviewData; palette: P }) {
  const W = 320;
  const H = 200;
  const l = raceLayout(data, W, H);
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={`Points by game for the top ${l.lines.length}: ${l.lines.map((x) => `${x.club.name} ${x.points}`).join(', ')}.`}>
      <Svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ aspectRatio: W / H }}>
        {l.guides.map((g) => (
          <G key={g.label}>
            <Line x1={l.plot.x0} x2={l.plot.x1} y1={g.y} y2={g.y} stroke={palette.text} strokeOpacity={0.3} strokeWidth={0.6} />
            <SvgText x={l.plot.x0 - 5} y={g.y + 3} fontSize={9} fontFamily={archivo.regular} textAnchor="end" fill={palette.text} fillOpacity={0.85}>{g.label}</SvgText>
          </G>
        ))}
        {l.field.map((d, i) => <Path key={i} d={d} fill="none" stroke={palette.text} strokeOpacity={0.16} strokeWidth={0.8} />)}
        {[...l.lines].reverse().map((line) => (
          <G key={line.club.id}>
            <Path d={line.path} fill="none" stroke={line.colour} strokeWidth={line === l.lines[0] ? 2.4 : 1.6} strokeLinejoin="round" strokeLinecap="round" />
            <Circle cx={line.end.x} cy={line.end.y} r={2.6} fill={line.colour} />
            <SvgText x={line.end.x + 6} y={line.labelY + 3} fontSize={9} fontFamily={archivo.bold} fill={line.colour}>
              {line.club.code}
              <TSpan fontFamily={archivo.regular} fill={palette.text} dx={3}>{String(line.points)}</TSpan>
            </SvgText>
          </G>
        ))}
        <SvgText x={l.plot.x0} y={H - 3} fontSize={9} fontFamily={archivo.regular} fill={palette.text} fillOpacity={0.85}>Game 1</SvgText>
        <SvgText x={l.plot.x1} y={H - 3} fontSize={9} fontFamily={archivo.regular} textAnchor="end" fill={palette.text} fillOpacity={0.85}>{`Game ${l.rounds}`}</SvgText>
      </Svg>
    </View>
  );
}

// ── the lead ───────────────────────────────────────────────────────────────

export function LeadStrip({ data, palette }: { data: LeaguePreviewData; palette: P }) {
  const runs = leadRuns(data.lead);
  const total = data.lead.length;
  const colour = (id: string) => data.leaders.find((l) => l.club.id === id)?.colour ?? palette.draw;
  if (!total) return null;
  return (
    <View>
      <View
        style={{ flexDirection: 'row', height: 16, gap: 1, borderRadius: 2, overflow: 'hidden' }}
        accessible
        accessibilityRole="image"
        accessibilityLabel={`Leaders by match day: ${data.leaders.map((l) => `${l.club.name} ${l.days}`).join(', ')}.`}
      >
        {runs.map((r) => <View key={r.from} style={{ flexGrow: r.to - r.from + 1, flexBasis: 0, backgroundColor: colour(r.clubId) }} />)}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 }}>
        <T size={10} color={palette.text} opacity={0.8}>{formatDay(data.lead[0]!.date)}</T>
        <T size={10} color={palette.text} opacity={0.8}>{formatDay(data.lead[total - 1]!.date)}</T>
      </View>
      <View style={{ marginTop: 8, gap: 4 }}>
        {data.leaders.map((l) => (
          <View key={l.club.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <View style={{ width: 8, height: 8, borderRadius: 1, backgroundColor: l.colour }} />
            <T size={11} weight="bold" color={palette.text}>{l.club.name}</T>
            <T size={11} color={palette.text} opacity={0.8} tabular>{`${l.days} of ${total} match days`}</T>
          </View>
        ))}
      </View>
    </View>
  );
}

// ── the calendar ───────────────────────────────────────────────────────────

type Shape = 'league' | 'europe' | 'cup';

function Mark({ shape, cx, cy, fill, stroke, size = 5.5 }: { shape: Shape; cx: number; cy: number; fill?: string; stroke?: string; size?: number }) {
  const h = size / 2;
  const common = { fill: fill ?? 'none', stroke, strokeWidth: stroke ? 0.8 : undefined };
  if (shape === 'europe') return <Circle cx={cx} cy={cy} r={h} {...common} />;
  if (shape === 'cup') return <Rect x={cx - h * 0.82} y={cy - h * 0.82} width={size * 0.82} height={size * 0.82} rotation={45} originX={cx} originY={cy} {...common} />;
  return <Rect x={cx - h} y={cy - h} width={size} height={size} {...common} />;
}

function LegendItem({ children, label, palette }: { children: ReactNode; label: string; palette: P }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      {children}
      <T size={10} color={palette.text} opacity={0.9}>{label}</T>
    </View>
  );
}

export function Calendar({ data, moments, palette }: { data: TeamPreviewData; moments: PreviewMoment[]; palette: P }) {
  const rc = resultColours(palette, 'ground');
  const byDate = new Map(data.games.map((g) => [g.date, g]));
  const next = new Map(data.upcoming.map((u) => [u.date, u]));
  const ringed = new Set(moments.map((m) => m.date));
  const kinds = new Set<Shape>([...data.games.map((g) => g.competitionKind), ...data.upcoming.map((u) => u.competitionKind)]);
  const COL = 11;
  const ROW = 8.5;
  const VW = COL * 7;
  const VH = 14 + 6 * ROW;
  return (
    <View>
      {/* Four months to a row: at a phone's width a fifth makes the day marks too small to read. */}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -8, rowGap: 12 }}>
        {data.months.map((m) => {
          const month = calendarMonth(m);
          const played = data.games.filter((g) => g.date.startsWith(m));
          return (
            <View
              key={m}
              style={{ width: '25%', paddingHorizontal: 8 }}
              accessible
              accessibilityRole="image"
              accessibilityLabel={`${month.label}: ${played.map((g) => `${g.result} ${g.gf}-${g.ga} v ${g.opponent.name}`).join(', ') || 'no games played'}`}
            >
              <Svg viewBox={`0 0 ${VW} ${VH}`} width="100%" style={{ aspectRatio: VW / VH }}>
                <SvgText x={0} y={8} fontSize={8.5} fontFamily={archivo.bold} fill={palette.text}>{month.label}</SvgText>
                {month.days.map((d) => {
                  const cx = d.col * COL + COL / 2;
                  const cy = 14 + d.row * ROW + ROW / 2;
                  const game = byDate.get(d.date);
                  const coming = next.get(d.date);
                  return (
                    <G key={d.date}>
                      {!game && !coming ? <Circle cx={cx} cy={cy} r={0.7} fill={palette.text} fillOpacity={0.3} /> : null}
                      {coming && !game ? <Mark shape={coming.competitionKind} cx={cx} cy={cy} stroke={palette.text} size={5} /> : null}
                      {game ? <Mark shape={game.competitionKind} cx={cx} cy={cy} fill={rc[game.result]} /> : null}
                      {game && ringed.has(d.date) ? <Circle cx={cx} cy={cy} r={5} fill="none" stroke={palette.highlight} strokeWidth={0.8} /> : null}
                    </G>
                  );
                })}
              </Svg>
            </View>
          );
        })}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 4, marginTop: 12 }}>
        {(['W', 'D', 'L'] as const).map((r) => (
          <LegendItem key={r} label={r === 'W' ? 'Win' : r === 'D' ? 'Draw' : 'Loss'} palette={palette}>
            <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: rc[r] }} />
          </LegendItem>
        ))}
        {kinds.size > 1
          ? (['league', 'europe', 'cup'] as const).filter((k) => kinds.has(k)).map((k) => (
              <LegendItem key={k} label={k === 'league' ? 'League' : k === 'europe' ? 'Europe' : 'Cup'} palette={palette}>
                <Svg viewBox="0 0 8 8" width={8} height={8}><Mark shape={k} cx={4} cy={4} fill={palette.text} size={6} /></Svg>
              </LegendItem>
            ))
          : null}
        {data.upcoming.length > 0 ? (
          <LegendItem label="To play" palette={palette}>
            <Svg viewBox="0 0 8 8" width={8} height={8}><Mark shape="league" cx={4} cy={4} stroke={palette.text} size={5.5} /></Svg>
          </LegendItem>
        ) : null}
        {ringed.size > 0 ? (
          <LegendItem label="Key moment" palette={palette}>
            <Svg viewBox="0 0 10 10" width={10} height={10}><Circle cx={5} cy={5} r={4} fill="none" stroke={palette.highlight} strokeWidth={1} /></Svg>
          </LegendItem>
        ) : null}
      </View>
    </View>
  );
}

// ── key moments ────────────────────────────────────────────────────────────

export function Moments({ moments, palette }: { moments: PreviewMoment[]; palette: P }) {
  if (!moments.length) return null;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -8, rowGap: 12 }}>
      {moments.map((m) => (
        <View key={m.fixtureId} style={{ width: '50%', paddingHorizontal: 8 }}>
          <View style={{ borderTopWidth: 1, borderTopColor: palette.highlight, paddingTop: 8 }}>
            <T size={11} weight="bold" color={palette.highlight}>{formatDay(m.date)}</T>
            <T size={12} color={palette.text} style={{ lineHeight: 16 }}>{m.text}</T>
          </View>
        </View>
      ))}
    </View>
  );
}

// ── season record ──────────────────────────────────────────────────────────

export function RecordStrip({ items, palette }: { items: RecordItem[]; palette: P }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -8, rowGap: 16 }}>
      {items.map((it) => (
        <View key={it.label} style={{ width: '50%', paddingHorizontal: 8 }}>
          <T size={26} weight="extraBold" color={palette.text} tabular style={{ lineHeight: 28 }}>{it.value}</T>
          <T size={10} color={palette.text} opacity={0.9} caps style={{ marginTop: 4, lineHeight: 13 }}>{it.label}</T>
        </View>
      ))}
    </View>
  );
}

// ── tables ─────────────────────────────────────────────────────────────────

function Pips({ results, colours }: { results: Result[]; colours: Record<Result, string> }) {
  return (
    <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 1 }}>
      {results.map((r, i) => <View key={i} style={{ flex: 1, maxWidth: 6, minWidth: 2, height: 6, borderRadius: 1, backgroundColor: colours[r] }} />)}
    </View>
  );
}

const COLS = { pos: 22, played: 26, gd: 32, pts: 30 } as const;

export function Table({ rows, zones = [], ownId, palette, on = 'ground2' }: { rows: TableRow[]; zones?: TableZone[]; ownId?: string; palette: P; on?: Ground }) {
  const rc = resultColours(palette, on);
  const zoneAfter = new Set(zones.map((z) => z.after));
  const head = (label: string, width: number) => (
    <T size={10} weight="medium" color={palette.text} opacity={0.8} caps style={{ width, textAlign: 'right' }}>{label}</T>
  );
  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingBottom: 6 }}>
        <View style={{ width: COLS.pos }} />
        <T size={10} weight="medium" color={palette.text} opacity={0.8} caps style={{ width: '36%' }}>Club</T>
        <T size={10} weight="medium" color={palette.text} opacity={0.8} caps style={{ flex: 1 }}>Every result</T>
        {head('P', COLS.played)}
        {head('GD', COLS.gd)}
        {head('Pts', COLS.pts)}
      </View>
      {rows.map((r) => {
        const own = r.club.id === ownId;
        const color = own ? palette.highlight : palette.text;
        return (
          <View
            key={r.club.id}
            accessible
            accessibilityLabel={`${ordinal(r.pos)}, ${r.club.name}, played ${r.played}, goal difference ${r.gd}, ${r.pts} points`}
            style={[
              { flexDirection: 'row', alignItems: 'center', paddingVertical: 5 },
              zoneAfter.has(r.pos) ? { borderBottomWidth: 1, borderStyle: 'dashed', borderBottomColor: `${palette.text}66` } : null,
            ]}
          >
            <T size={12} color={color} opacity={0.8} tabular style={{ width: COLS.pos }}>{r.pos}</T>
            <View style={{ width: '36%', flexDirection: 'row', alignItems: 'center', gap: 6, paddingRight: 8 }}>
              {r.club.crestUrl ? <Image source={{ uri: r.club.crestUrl }} style={{ width: 14, height: 14 }} contentFit="contain" /> : null}
              <T size={12} weight={own ? 'bold' : 'medium'} color={color} numberOfLines={1} style={{ flexShrink: 1 }}>{r.club.name}</T>
            </View>
            <Pips results={r.results} colours={rc} />
            <T size={12} color={color} tabular style={{ width: COLS.played, textAlign: 'right' }}>{r.played}</T>
            <T size={12} color={color} tabular style={{ width: COLS.gd, textAlign: 'right' }}>{r.gd > 0 ? `+${r.gd}` : r.gd}</T>
            <T size={12} weight="bold" color={color} tabular style={{ width: COLS.pts, textAlign: 'right' }}>{r.pts}</T>
          </View>
        );
      })}
    </View>
  );
}

export function ZoneNotes({ zones, palette }: { zones: TableZone[]; palette: P }) {
  if (!zones.length) return null;
  return (
    <T size={10} color={palette.text} opacity={0.8} style={{ marginTop: 8, lineHeight: 14 }}>
      {`Dashed lines: ${zones.map((z) => z.label).join(' · ')}`}
    </T>
  );
}

// ── home and away ──────────────────────────────────────────────────────────

export function SplitBars({ data, palette }: { data: NonNullable<TeamPreviewData['split']>; palette: P }) {
  const rc = resultColours(palette, 'ground2');
  const row = (label: string, s: NonNullable<TeamPreviewData['split']>['home']) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <T size={10} weight="medium" color={palette.text} opacity={0.9} caps style={{ width: 44 }}>{label}</T>
      <View
        style={{ flex: 1, flexDirection: 'row', height: 12, gap: 1, borderRadius: 2, overflow: 'hidden' }}
        accessible
        accessibilityRole="image"
        accessibilityLabel={`${label}: ${s.won} wins, ${s.drawn} draws, ${s.lost} losses`}
      >
        {s.won > 0 ? <View style={{ flexGrow: s.won, flexBasis: 0, backgroundColor: rc.W }} /> : null}
        {s.drawn > 0 ? <View style={{ flexGrow: s.drawn, flexBasis: 0, backgroundColor: rc.D }} /> : null}
        {s.lost > 0 ? <View style={{ flexGrow: s.lost, flexBasis: 0, backgroundColor: rc.L }} /> : null}
      </View>
      <T size={12} weight="bold" color={palette.text} tabular>{`${s.won}-${s.drawn}-${s.lost}`}</T>
      <T size={12} color={palette.text} opacity={0.8} tabular>{`${s.gf}:${s.ga}`}</T>
    </View>
  );
  return (
    <View style={{ gap: 8 }}>
      {row('Home', data.home)}
      {row('Away', data.away)}
    </View>
  );
}

// ── the field: clubs by country ────────────────────────────────────────────

export function Field({ data, palette }: { data: CompetitionPreviewData['field']; palette: P }) {
  // A row of squares per country with two clubs or more; the countries with one share a line.
  const shown = data.filter((f) => f.clubs > 1);
  const rest = data.filter((f) => f.clubs === 1);
  return (
    <View style={{ gap: 5 }}>
      {shown.map((f) => (
        <View key={f.country} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }} accessible accessibilityLabel={`${f.country}: ${f.clubs} clubs`}>
          <T size={12} color={palette.text} numberOfLines={1} style={{ width: 104 }}>{f.country}</T>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
            {Array.from({ length: f.clubs }, (_, i) => <View key={i} style={{ width: 10, height: 10, borderRadius: 2, backgroundColor: palette.highlight }} />)}
            <T size={12} color={palette.text} opacity={0.8} tabular style={{ marginLeft: 4 }}>{f.clubs}</T>
          </View>
        </View>
      ))}
      {rest.length > 0 ? (
        <T size={11} color={palette.text} opacity={0.8} style={{ lineHeight: 15, marginTop: 2 }}>{`One each: ${rest.map((f) => f.country).join(', ')}`}</T>
      ) : null}
    </View>
  );
}

// ── the knockouts ──────────────────────────────────────────────────────────

export function Rounds({ rounds, palette }: { rounds: CompetitionPreviewData['rounds']; palette: P }) {
  return (
    <View style={{ gap: 16 }}>
      {rounds.map((r) => (
        <View key={r.stage}>
          <T size={10} weight="bold" color={palette.text} opacity={0.9} caps style={{ marginBottom: 6 }}>{r.label}</T>
          {r.ties.map((t, i) => {
            const agg = t.aggregate;
            const homeUp = agg ? agg[0] > agg[1] : false;
            const awayUp = agg ? agg[1] > agg[0] : false;
            return (
              <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4, borderBottomWidth: 1, borderBottomColor: `${palette.text}26` }}>
                <T size={12} weight={homeUp ? 'bold' : 'regular'} color={homeUp ? palette.highlight : palette.text} numberOfLines={1} style={{ flex: 1, textAlign: 'right' }}>{t.home.name}</T>
                <T size={12} weight="bold" color={palette.text} tabular style={{ minWidth: 52, textAlign: 'center' }}>
                  {agg ? `${agg[0]}–${agg[1]}` : formatDay(t.legs[0]?.date ?? '')}
                </T>
                <T size={12} weight={awayUp ? 'bold' : 'regular'} color={awayUp ? palette.highlight : palette.text} numberOfLines={1} style={{ flex: 1 }}>{t.away.name}</T>
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}
