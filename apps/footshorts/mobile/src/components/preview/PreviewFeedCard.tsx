import { useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowRightIcon } from 'phosphor-react-native';
import { formatDay, type PreviewEdition } from '@footshorts/shared/previews';
import { trackPreviewCardOpened } from '@/lib/analytics';
import { PreviewHeader, PreviewStory, previewHero } from './PreviewSpread';
import { Rule, T } from './widgets';

/**
 * A page preview as a card in the feed, for the people who follow its page:
 * the headline, the story stat, the story and the hero chart on the subject's
 * colour, with a way through to the full preview on the page. Native port of
 * web/components/preview/PreviewFeedCard.tsx; keep the two in step. The page
 * frame (fixed height, rounded top) is supplied by CardSwiper's wrapper.
 */
export function PreviewFeedCard({ edition }: { edition: PreviewEdition }) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const content = edition.content;
  const { palette: p, subject } = content;
  const hero = previewHero(content);

  const open = () => {
    trackPreviewCardOpened({ preview_id: edition.id, entity_id: subject.id, kind: content.kind });
    router.push(`/${subject.type}/${subject.slug}`);
  };

  return (
    <View style={{ flex: 1, backgroundColor: p.ground }} accessibilityLabel={`Season preview: ${subject.shortName}`}>
      <View style={{ flex: 1, paddingHorizontal: 20, paddingTop: 20 }}>
        <PreviewHeader content={content} compact />
        <View style={{ marginTop: 20 }}>
          <PreviewStory content={content} />
        </View>
        {hero ? <FitToHeight>{hero}</FitToHeight> : null}
      </View>

      <View style={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: 12 }}>
        <Rule palette={p} />
        <T size={10} color={p.text} opacity={0.9} caps style={{ paddingTop: 12, lineHeight: 14 }}>
          {`You follow ${subject.shortName} · ${formatDay(content.asOf)} · ${content.matchesPlayed} ${content.matchesPlayed === 1 ? 'game' : 'games'} · written by AI from match data`}
        </T>
      </View>

      <Pressable
        onPress={open}
        accessibilityRole="link"
        accessibilityLabel={`Open the full preview: ${subject.name}`}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          minHeight: 48,
          paddingTop: 14,
          paddingBottom: insets.bottom + 14,
          paddingHorizontal: 20,
          backgroundColor: p.highlight,
          opacity: pressed ? 0.85 : 1,
        })}
      >
        <T size={12} weight="bold" color="#15161A" style={{ textTransform: 'uppercase', letterSpacing: 0.7 }}>
          Open the full preview
        </T>
        <ArrowRightIcon size={14} weight="bold" color="#15161A" />
      </Pressable>
    </View>
  );
}

/** Below this the chart's labels are too small to read, so it is left out rather than shrunk further. */
const MIN_SCALE = 0.7;
const GAP = 20;

/**
 * Takes the height left in the card and fits its child into it: full size
 * when there is room, scaled down from the top when there is a little less,
 * and left out when even {@link MIN_SCALE} would not fit. A paging feed can't
 * scroll inside a card, so this is what keeps one card one screen tall.
 */
function FitToHeight({ children }: { children: ReactNode }) {
  const [host, setHost] = useState(0);
  const [natural, setNatural] = useState(0);
  const room = Math.max(0, host - GAP);
  const scale = natural > 0 ? Math.min(1, room / natural) : 1;
  const shown = natural > 0 && host > 0 && scale >= MIN_SCALE;

  return (
    <View style={{ flex: 1, overflow: 'hidden' }} onLayout={(e) => setHost(e.nativeEvent.layout.height)}>
      {/* Laid out at its own height (absolutely, so the host doesn't squeeze it), then scaled to the room. */}
      <View
        onLayout={(e) => setNatural(e.nativeEvent.layout.height)}
        style={{
          position: 'absolute',
          top: GAP,
          left: 0,
          right: 0,
          opacity: shown ? 1 : 0,
          transform: [{ scale }],
          transformOrigin: 'top',
        }}
        importantForAccessibility={shown ? 'auto' : 'no-hide-descendants'}
        accessibilityElementsHidden={!shown}
      >
        {children}
      </View>
    </View>
  );
}
