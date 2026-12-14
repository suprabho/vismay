import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { CaretDownIcon, CaretLeftIcon, CaretRightIcon, CaretUpIcon } from 'phosphor-react-native';
import { formatDay, type PreviewEditionRef } from '@footshorts/shared/previews';
import { isHiddenCompetition } from '@/lib/hiddenContent';
import { useEntityPreview, usePreviewEdition } from '@/lib/usePreview';
import { PreviewSpread } from './PreviewSpread';
import { T } from './widgets';

/**
 * The AI preview at the top of a league / team screen: the latest edition of
 * the page's season spread, the earlier ones behind the arrows, and the state
 * shown while the first one is being written. Renders nothing for a page with
 * no preview. Native port of web/components/preview/EntityPreview.tsx.
 */
export function EntityPreview({ type, slug, entityId }: { type: 'team' | 'league'; slug: string | undefined; entityId: string | undefined }) {
  const preview = useEntityPreview({ type, slug, entityId });
  const [picked, setPicked] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);

  // The edition list as the arrows walk it: newest first, with an edition the API just wrote put at the head.
  const refs = useMemo<PreviewEditionRef[]>(() => {
    const e = preview.ensured;
    if (!e || preview.editions.some((r) => r.id === e.id)) return preview.editions;
    return [{ id: e.id, asOf: e.content.asOf, matchesPlayed: e.content.matchesPlayed, generatedAt: e.generatedAt }, ...preview.editions];
  }, [preview.ensured, preview.editions]);

  const shownId = picked && refs.some((r) => r.id === picked) ? picked : preview.latestId;
  const edition = usePreviewEdition(shownId, preview.ensured);
  const at = refs.findIndex((r) => r.id === shownId);
  const older = at >= 0 ? refs[at + 1] : undefined;
  const newer = at > 0 ? refs[at - 1] : undefined;

  if (preview.writing) return <Writing />;
  if (!edition.data) return null;
  const content = edition.data.content;
  const p = content.palette;
  // The mobile binary hides some competitions outright (see hiddenContent.ts). A preview is written once for
  // every surface, so one that is about such a competition, or counts a club's games in it, isn't shown here.
  const hidden =
    (content.kind !== 'team' && isHiddenCompetition(content.subject.slug)) ||
    (content.kind === 'team' && content.data.games.some((g) => isHiddenCompetition(g.competition)));
  if (hidden) return null;

  return (
    <View className="mx-5 mt-2 overflow-hidden rounded-2xl" accessibilityLabel={`Season preview: ${content.subject.shortName}`}>
      <PreviewSpread
        content={content}
        expanded={expanded}
        footer={
          refs.length > 1 ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
              <Pressable
                disabled={!older}
                onPress={() => older && setPicked(older.id)}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel={older ? `Earlier edition, ${formatDay(older.asOf)}` : 'No earlier edition'}
                style={{ width: 28, height: 28, alignItems: 'center', justifyContent: 'center', opacity: older ? 1 : 0.3 }}
              >
                <CaretLeftIcon size={14} weight="bold" color={p.text} />
              </Pressable>
              <T size={10} color={p.text} tabular>{`Edition ${refs.length - at} of ${refs.length}`}</T>
              <Pressable
                disabled={!newer}
                onPress={() => newer && setPicked(newer.id)}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel={newer ? `Later edition, ${formatDay(newer.asOf)}` : 'No later edition'}
                style={{ width: 28, height: 28, alignItems: 'center', justifyContent: 'center', opacity: newer ? 1 : 0.3 }}
              >
                <CaretRightIcon size={14} weight="bold" color={p.text} />
              </Pressable>
            </View>
          ) : null
        }
      />
      <Pressable
        onPress={() => setExpanded((v) => !v)}
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 44, paddingHorizontal: 20, backgroundColor: p.highlight }}
      >
        <T size={12} weight="bold" color="#15161A" style={{ textTransform: 'uppercase', letterSpacing: 0.7 }}>
          {expanded ? 'Close the preview' : 'Open the full preview'}
        </T>
        {expanded ? <CaretUpIcon size={14} weight="bold" color="#15161A" /> : <CaretDownIcon size={14} weight="bold" color="#15161A" />}
      </Pressable>
    </View>
  );
}

/** Shown on the first open of a page that has no edition yet, while one is written (a few seconds). */
function Writing() {
  return (
    <View className="mx-5 mt-2 rounded-2xl border border-border bg-surface px-5 py-5" accessibilityLiveRegion="polite">
      <T size={11} weight="bold" color="#00D26A" caps>Season preview</T>
      <View style={{ marginTop: 16, gap: 8 }}>
        <View className="h-9 w-3/4 rounded bg-border" />
        <View className="h-9 w-1/2 rounded bg-border" />
      </View>
      <T size={14} color="#8E8E99" style={{ marginTop: 16, lineHeight: 20 }}>
        Writing this page’s preview from the season so far. It takes a few seconds and is kept from then on.
      </T>
    </View>
  );
}
