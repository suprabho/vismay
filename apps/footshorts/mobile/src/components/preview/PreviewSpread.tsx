import type { ReactNode } from 'react';
import { View } from 'react-native';
import { Image } from 'expo-image';
import {
  CalendarDotsIcon,
  ChartLineUpIcon,
  CrownIcon,
  GlobeHemisphereWestIcon,
  HouseLineIcon,
  ListNumbersIcon,
  TreeStructureIcon,
  TrophyIcon,
  TrendUpIcon,
} from 'phosphor-react-native';
import { formatDayLong, statParts, type PreviewContent } from '@footshorts/shared/previews';
import { Calendar, Climb, Field, LeadStrip, Moments, Race, RecordStrip, Rounds, Rule, SectionHeader, SplitBars, T, Table, ZoneNotes } from './widgets';

/**
 * One edition of a page preview on native, drawn from its stored content
 * alone. The native port of web/components/preview/PreviewSpread.tsx: same
 * blocks in the same order, the first on the subject's colour and the second
 * on its dark tint. Keep the two in step.
 */

function Block({ children, style }: { children: ReactNode; style?: object }) {
  return <View style={[{ paddingHorizontal: 20, paddingVertical: 20 }, style]}>{children}</View>;
}

/** The spread's hero chart for the edition's kind (the climb, the race, the field), or null when it has too little to draw. */
export function previewHero(content: PreviewContent): ReactNode {
  const p = content.palette;
  if (content.kind === 'team') {
    return content.data.climb.length > 1 ? (
      <View>
        <SectionHeader icon={TrendUpIcon} title="The climb / League position" palette={p} />
        <Climb data={content.data} palette={p} />
      </View>
    ) : null;
  }
  if (content.kind === 'league') {
    return (
      <View>
        <SectionHeader icon={ChartLineUpIcon} title="The race / League points" palette={p} />
        <Race data={content.data} palette={p} />
      </View>
    );
  }
  return content.data.field.length > 1 ? (
    <View>
      <SectionHeader icon={GlobeHemisphereWestIcon} title="The field / Clubs by country" palette={p} />
      <Field data={content.data.field} palette={p} />
    </View>
  ) : null;
}

/**
 * The spread's masthead: the kicker, the headline and the subject's mark.
 * `compact` sets the headline a size down, for a feed card that has to hold
 * the hero chart on one phone screen as well.
 */
export function PreviewHeader({ content, compact = false }: { content: PreviewContent; compact?: boolean }) {
  const { palette: p, editorial: e, subject } = content;
  const kicker = `${subject.shortName} / ${content.seasonLabel.replace('/', '-')}`;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16 }}>
      <View style={{ flex: 1 }}>
        <T size={11} weight="bold" color={p.highlight} caps>{kicker}</T>
        <T
          size={compact ? 31 : 40}
          weight="extraBold"
          color={p.text}
          style={{ marginTop: compact ? 12 : 16, lineHeight: compact ? 30 : 39, letterSpacing: -0.5, textTransform: 'uppercase' }}
        >
          {e.headline}
        </T>
      </View>
      <View style={{ alignItems: 'center' }}>
        {subject.crestUrl ? (
          <View style={{ width: 56, height: 56, borderRadius: 12, backgroundColor: '#FFFFFF', padding: 6 }}>
            <Image source={{ uri: subject.crestUrl }} style={{ flex: 1 }} contentFit="contain" />
          </View>
        ) : null}
        <T size={13} weight="extraBold" color={p.text} style={{ marginTop: 6, letterSpacing: 0.8 }}>{subject.code}</T>
      </View>
    </View>
  );
}

/** The story stat, its label and the 30-word story. */
export function PreviewStory({ content }: { content: PreviewContent }) {
  const { palette: p, editorial: e } = content;
  const [statBig, statRest] = statParts(e.storyStat.value);
  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', flexWrap: 'wrap' }}>
        <T size={53} weight="extraBold" color={p.highlight} tabular style={{ lineHeight: 54 }}>{statBig}</T>
        {statRest ? <T size={22} weight="extraBold" color={p.highlight} opacity={0.9} style={{ marginLeft: 10, marginBottom: 6 }}>{statRest}</T> : null}
      </View>
      <T size={10} weight="medium" color={p.text} caps style={{ marginTop: 8 }}>{e.storyStat.label}</T>
      <T size={14} color={p.text} style={{ marginTop: 12, lineHeight: 20 }}>{e.story}</T>
    </View>
  );
}

export function PreviewSpread({ content, expanded, footer }: { content: PreviewContent; expanded: boolean; footer?: ReactNode }) {
  const { palette: p, editorial: e, subject } = content;
  const hero = previewHero(content);

  return (
    <View style={{ backgroundColor: p.ground }}>
      <Block>
        <PreviewHeader content={content} />
        <View style={{ marginTop: 28 }}>
          <PreviewStory content={content} />
        </View>
        {hero ? <View style={{ marginTop: 28 }}>{hero}</View> : null}
      </Block>

      {expanded && content.kind === 'team' ? (
        <>
          <Block style={{ paddingTop: 0 }}>
            <Rule palette={p} />
            <View style={{ paddingTop: 20 }}>
              <SectionHeader icon={CalendarDotsIcon} title={`Season / ${content.data.games.length} games, all competitions`} palette={p} />
              <Calendar data={content.data} moments={e.moments} palette={p} />
            </View>
            {e.moments.length > 0 ? <View style={{ paddingTop: 20 }}><Moments moments={e.moments} palette={p} /></View> : null}
            <View style={{ paddingTop: 24 }}>
              <SectionHeader icon={TrophyIcon} title={`Season record / ${content.seasonLabel}`} palette={p} />
              <RecordStrip items={content.data.record} palette={p} />
            </View>
          </Block>
          {content.data.neighbours.length > 0 || content.data.split ? (
            <Block style={{ backgroundColor: p.ground2 }}>
              {content.data.neighbours.length > 0 ? (
                <>
                  <SectionHeader icon={ListNumbersIcon} title={`The table / ${content.data.league?.name ?? 'League'}`} palette={p} />
                  <Table rows={content.data.neighbours} ownId={subject.id} palette={p} />
                </>
              ) : null}
              {content.data.split ? (
                <View style={{ paddingTop: content.data.neighbours.length ? 24 : 0 }}>
                  <SectionHeader icon={HouseLineIcon} title="Home and away / League W-D-L, goals" palette={p} />
                  <SplitBars data={content.data.split} palette={p} />
                </View>
              ) : null}
            </Block>
          ) : null}
        </>
      ) : null}

      {expanded && content.kind === 'league' ? (
        <>
          <Block style={{ paddingTop: 0 }}>
            <Rule palette={p} />
            {content.data.lead.length > 0 ? (
              <View style={{ paddingTop: 20 }}>
                <SectionHeader icon={CrownIcon} title="The lead / Top after every match day" palette={p} />
                <LeadStrip data={content.data} palette={p} />
              </View>
            ) : null}
            {e.moments.length > 0 ? <View style={{ paddingTop: 24 }}><Moments moments={e.moments} palette={p} /></View> : null}
            <View style={{ paddingTop: 24 }}>
              <SectionHeader icon={TrophyIcon} title={`Season record / ${content.seasonLabel}`} palette={p} />
              <RecordStrip items={content.data.record} palette={p} />
            </View>
          </Block>
          <Block style={{ backgroundColor: p.ground2 }}>
            <SectionHeader icon={ListNumbersIcon} title="The table / Every result in order" palette={p} />
            <Table rows={content.data.table} zones={content.data.zones} palette={p} />
            <ZoneNotes zones={content.data.zones} palette={p} />
          </Block>
        </>
      ) : null}

      {expanded && content.kind === 'competition' ? (
        <>
          <Block style={{ paddingTop: 0 }}>
            <Rule palette={p} />
            {content.data.rounds.length > 0 ? (
              <View style={{ paddingTop: 20 }}>
                <SectionHeader icon={TreeStructureIcon} title="The knockouts / Aggregate scores" palette={p} />
                <Rounds rounds={[...content.data.rounds].reverse()} palette={p} />
              </View>
            ) : null}
            {e.moments.length > 0 ? <View style={{ paddingTop: 24 }}><Moments moments={e.moments} palette={p} /></View> : null}
            <View style={{ paddingTop: 24 }}>
              <SectionHeader icon={TrophyIcon} title={`Season record / ${content.seasonLabel}`} palette={p} />
              <RecordStrip items={content.data.record} palette={p} />
            </View>
          </Block>
          {content.data.tables.length > 0 ? (
            <Block style={{ backgroundColor: p.ground2, gap: 24 }}>
              {content.data.tables.map((t) => (
                <View key={t.label}>
                  <SectionHeader icon={ListNumbersIcon} title={content.data.tables.length > 1 ? t.label : `${t.label} / Every result in order`} palette={p} />
                  <Table rows={t.rows} zones={t.zones} palette={p} />
                  <ZoneNotes zones={t.zones} palette={p} />
                </View>
              ))}
            </Block>
          ) : null}
        </>
      ) : null}

      <View style={{ paddingHorizontal: 20, paddingBottom: 14, backgroundColor: expanded ? p.ground2 : undefined }}>
        <Rule palette={p} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 16, rowGap: 6, paddingTop: 12 }}>
          <T size={10} color={p.text} opacity={0.9} caps style={{ flexShrink: 1, lineHeight: 14 }}>
            {`As of ${formatDayLong(content.asOf)} · ${content.matchesPlayed} ${content.matchesPlayed === 1 ? 'game' : 'games'} · written by AI from match data`}
          </T>
          {footer}
        </View>
      </View>
    </View>
  );
}
