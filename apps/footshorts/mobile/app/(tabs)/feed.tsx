import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Dimensions, Pressable, StyleSheet, Text, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@footshorts/brand/native';
import { useAuth } from '@/lib/AuthProvider';
import { trackFeedTabSelected } from '@/lib/analytics';
import { useDiscoverFeed } from '@/lib/useFeed';
import { useFollowedStories } from '@/lib/useFollowedStories';
import { useSeenArticles } from '@/lib/useSeenArticles';
import { useDiscoverShareCards } from '@/lib/useShareCards';
import { useFollowedPreviews } from '@/lib/usePreview';
import { CardSwiper, type DiscoverRow } from '@/components/CardSwiper';
import { StoryRings } from '@/components/StoryRings';
import { ForYouMatchFeed } from '@/components/ForYouMatchFeed';
import { EditorialMagazine } from '@/components/EditorialMagazine';

type Tab = 'discover' | 'forYou' | 'editorial';

const RINGS_HEIGHT = 104;

function PillTabs({ active, onChange }: { active: Tab; onChange: (t: Tab) => void }) {
  return (
    <View className="flex-row bg-surface/60 rounded-full p-1 border border-border">
      {([
        { key: 'forYou', label: 'For you' },
        { key: 'discover', label: 'Discover' },
        { key: 'editorial', label: 'Editorial' },
      ] as const).map((t) => {
        const selected = active === t.key;
        return (
          <Pressable
            key={t.key}
            onPress={() => onChange(t.key)}
            className={`px-4 py-1.5 rounded-full ${selected ? 'bg-accent' : ''}`}
          >
            <Text className={selected ? 'text-bg text-sm font-semibold' : 'text-muted text-sm font-medium'}>
              {t.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function ProfileButton() {
  const router = useRouter();
  const { session } = useAuth();
  const letter = (session?.user?.email ?? '?').charAt(0).toUpperCase();
  return (
    <Pressable
      onPress={() => router.push('/(tabs)/profile')}
      hitSlop={8}
      className="w-10 h-10 rounded-full bg-surface/80 border border-border items-center justify-center"
    >
      <Text className="text-text text-sm font-semibold">{letter}</Text>
    </Pressable>
  );
}

function FeedBody({ tab }: { tab: Tab }) {
  const insets = useSafeAreaInsets();
  const { theme } = useTheme();
  const discover = useDiscoverFeed();
  const shareCards = useDiscoverShareCards();
  // Followers only: the latest preview of each page the user follows.
  const previews = useFollowedPreviews();
  const stories = useFollowedStories();
  const { markSeen, isStorySeen } = useSeenArticles();

  const articles = useMemo(
    () => discover.data?.pages.flatMap((p) => p.items) ?? [],
    [discover.data]
  );

  // Interleave shipped cards and followed pages' previews with articles,
  // newest-first. Both are small, recent sets (cards from the last 24h,
  // previews from the last 48h) so they sort among the first pages; articles
  // drive pagination as the user scrolls deeper.
  const rows = useMemo<DiscoverRow[]>(() => {
    const merged: DiscoverRow[] = [
      ...articles.map((a) => ({ kind: 'article' as const, published_at: a.published_at, article: a })),
      ...(shareCards.data ?? []).map((c) => ({
        kind: 'card' as const,
        published_at: c.published_at,
        card: c,
      })),
      ...(previews.data ?? []).map((p) => ({
        kind: 'preview' as const,
        published_at: p.generatedAt,
        preview: p,
      })),
    ];
    merged.sort((x, y) => y.published_at.localeCompare(x.published_at));
    return merged;
  }, [articles, shareCards.data, previews.data]);

  useEffect(() => {
    if (
      tab === 'discover' &&
      articles.length === 0 &&
      discover.hasNextPage &&
      !discover.isFetchingNextPage &&
      !discover.isLoading
    ) {
      discover.fetchNextPage();
    }
  }, [tab, articles.length, discover]);

  const showRings = tab === 'forYou' && (stories.data?.length ?? 0) > 0;
  const topGap = insets.top + 56 + (showRings ? RINGS_HEIGHT : 0);

  if (tab === 'forYou') {
    const overlayHeight = insets.top + 56 + (showRings ? RINGS_HEIGHT : 0);
    return (
      <>
        <ForYouMatchFeed topGap={topGap} bottomGap={insets.bottom + 24} />
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            height: overlayHeight,
            overflow: 'hidden',
          }}
        >
          <BlurView
            intensity={40}
            tint={theme.scheme === 'dark' ? 'dark' : 'light'}
            experimentalBlurMethod="dimezisBlurView"
            style={StyleSheet.absoluteFill}
          />
          <View
            style={{
              ...StyleSheet.absoluteFillObject,
              backgroundColor:
                theme.scheme === 'dark' ? 'rgba(11,11,15,0.35)' : 'rgba(250,247,242,0.55)',
            }}
          />
        </View>
        {showRings ? (
          <View
            pointerEvents="box-none"
            style={{ position: 'absolute', left: 0, right: 0, top: insets.top + 56, height: RINGS_HEIGHT }}
          >
            <StoryRings groups={stories.data!} isStorySeen={isStorySeen} />
          </View>
        ) : null}
      </>
    );
  }

  if (tab === 'editorial') {
    // Hand the magazine the on-screen content width so the Epics strip can size
    // each card to ~78% of it (matching web's snap-x cards). Subtract the 16px
    // horizontal padding the magazine uses internally.
    const screenWidth = Dimensions.get('window').width;
    return <EditorialMagazine topGap={topGap} contentWidth={screenWidth - 32} />;
  }

  if (discover.isLoading) {
    return (
      <View className="flex-1 items-center justify-center">
        <ActivityIndicator color="#00D26A" />
      </View>
    );
  }

  if (discover.error) {
    return (
      <View className="flex-1 items-center justify-center px-6">
        <Text className="text-text text-lg mb-2">Could not load</Text>
        <Text className="text-muted text-sm text-center">{(discover.error as Error).message}</Text>
      </View>
    );
  }

  if (rows.length === 0 && !discover.hasNextPage) {
    return (
      <View className="flex-1 items-center justify-center px-6">
        <Text className="text-text text-lg mb-2">Nothing here yet</Text>
        <Text className="text-muted text-sm text-center">No recent stories yet. Check back soon.</Text>
      </View>
    );
  }

  if (rows.length === 0) {
    return (
      <View className="flex-1 items-center justify-center">
        <ActivityIndicator color="#00D26A" />
      </View>
    );
  }

  return (
    <CardSwiper
      rows={rows}
      topGap={insets.top + 56}
      onItemSeen={markSeen}
      onEndReached={() => {
        if (discover.hasNextPage && !discover.isFetchingNextPage) discover.fetchNextPage();
      }}
    />
  );
}

export default function Home() {
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<Tab>('discover');

  function handleTab(next: Tab) {
    trackFeedTabSelected(next);
    setTab(next);
  }

  return (
    <View className="flex-1 bg-bg">
      <FeedBody tab={tab} />

      {/* Top overlay: pill tabs centered, follows button top-right */}
      <View
        pointerEvents="box-none"
        className="absolute left-0 right-0 flex-row items-center justify-between px-4"
        style={{ top: insets.top + 8 }}
      >
        
        <PillTabs active={tab} onChange={handleTab} />
        <View className="w-10" />
        <ProfileButton />
      </View>
    </View>
  );
}
