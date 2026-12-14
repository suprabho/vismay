import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  PreviewContentSchema,
  type PreviewEdition,
  type PreviewEditionRef,
  type PreviewResponse,
} from '@footshorts/shared/previews';
import { isHiddenPreview } from './hiddenContent';
import { FOOTSHORTS_WEB_ORIGIN } from './links';
import { supabase } from './supabase';
import { useFollows } from './useFollows';

/**
 * A page's AI preview (the season spread at the top of a league / team
 * screen). Mirrors web/lib/usePreview.ts: stored editions come straight from
 * Supabase, and the web deployment's GET /api/previews is what makes one
 * exist, writing a new edition when the subject has played since the last.
 */

type Target = { type: 'team' | 'league'; slug: string | undefined; entityId: string | undefined };

type Row = { id: string; generated_at: string; content: unknown };

function toEdition(row: Row | null | undefined): PreviewEdition | null {
  if (!row) return null;
  const parsed = PreviewContentSchema.safeParse(row.content);
  // An edition written for a newer app than this build: leave it out rather than draw it wrong.
  return parsed.success ? { id: row.id, generatedAt: row.generated_at, content: parsed.data } : null;
}

/** How often, and how many times, a screen looks again while another opener's edition is being written. */
const PENDING_POLL_MS = 6_000;
const PENDING_POLLS = 10;
/** How long the API may take before the page says a preview is being written. */
const WRITING_DELAY_MS = 1_500;

export function useEntityPreview({ type, slug, entityId }: Target) {
  const editions = useQuery({
    queryKey: ['preview', 'editions', entityId],
    enabled: !!entityId,
    queryFn: async (): Promise<PreviewEditionRef[]> => {
      const { data, error } = await supabase
        .from('entity_previews')
        .select('id, as_of, matches_played, generated_at')
        .eq('entity_id', entityId!)
        .eq('status', 'ready')
        .order('generated_at', { ascending: false })
        .limit(200);
      // No table yet or no access: the screen simply has no preview.
      if (error) return [];
      return (data ?? []).map((r) => ({ id: r.id, asOf: (r.as_of as string).slice(0, 10), matchesPlayed: r.matches_played, generatedAt: r.generated_at }));
    },
    staleTime: 60_000,
  });

  const ensure = useQuery({
    queryKey: ['preview', 'ensure', type, slug],
    enabled: !!slug,
    queryFn: async (): Promise<PreviewResponse> => {
      try {
        const res = await fetch(`${FOOTSHORTS_WEB_ORIGIN}/api/previews?type=${type}&slug=${encodeURIComponent(slug!)}`);
        if (!res.ok) return { state: 'unavailable', preview: null };
        return (await res.json()) as PreviewResponse;
      } catch {
        // Offline, or the web deployment is unreachable: fall back to whatever edition is stored.
        return { state: 'unavailable', preview: null };
      }
    },
    staleTime: 10 * 60_000,
    retry: false,
    refetchInterval: (query) => (query.state.data?.state === 'pending' && query.state.dataUpdateCount < PENDING_POLLS ? PENDING_POLL_MS : false),
  });

  // The page whose request has been running long enough to say so (set by the timer only, never reset:
  // it is read together with `isLoading`, and a different page has a different key).
  const page = `${type}:${slug}`;
  const [slowPage, setSlowPage] = useState<string | null>(null);
  useEffect(() => {
    if (!ensure.isLoading) return;
    const timer = setTimeout(() => setSlowPage(page), WRITING_DELAY_MS);
    return () => clearTimeout(timer);
  }, [ensure.isLoading, page]);
  const slow = slowPage === page;

  const ensured = ensure.data?.preview ? toEdition({ id: ensure.data.preview.id, generated_at: ensure.data.preview.generatedAt, content: ensure.data.preview.content }) : null;
  const latestId = ensured?.id ?? editions.data?.[0]?.id;

  return {
    latestId,
    ensured,
    editions: editions.data ?? [],
    /**
     * Nothing to show yet, and an edition is being written: another opener's (`pending`), or this request's,
     * which is the likely reason it is taking this long. A page with nothing to preview answers in well under
     * the delay, so it never flashes the writing state.
     */
    writing: !latestId && !editions.isLoading && (ensure.data?.state === 'pending' || (ensure.isLoading && slow)),
  };
}

/** One edition's content by id (the latest comes with the API answer; older ones are read when paged to). */
export function usePreviewEdition(id: string | undefined, known: PreviewEdition | null) {
  return useQuery({
    queryKey: ['preview', 'edition', id],
    enabled: !!id,
    queryFn: async (): Promise<PreviewEdition | null> => {
      if (known && known.id === id) return known;
      const { data, error } = await supabase.from('entity_previews').select('id, generated_at, content').eq('id', id!).eq('status', 'ready').maybeSingle();
      if (error) return null;
      return toEdition(data as Row | null);
    },
    // An edition never changes once written.
    staleTime: Infinity,
    // Paging to another edition keeps the current one on screen until the next has loaded.
    placeholderData: (previous) => previous,
  });
}

/** How far back a followed page's latest edition still counts as news in the feed. */
const FEED_WINDOW_MS = 48 * 60 * 60 * 1000;

/**
 * The previews for the feed: the latest edition of each league / team page the
 * signed-in user follows, written in the last {@link FEED_WINDOW_MS}, newest
 * first. Mirrors web/lib/usePreview.ts (read-only: the feed never asks for an
 * edition to be written), and leaves out editions the mobile binary hides.
 */
export function useFollowedPreviews() {
  const qc = useQueryClient();
  const follows = useFollows();
  const ids = useMemo(
    () =>
      (follows.data ?? [])
        .filter((f) => f.entity?.type === 'team' || f.entity?.type === 'league')
        .map((f) => f.entity_id)
        .sort(),
    [follows.data],
  );

  return useQuery({
    queryKey: ['preview', 'feed', ids],
    enabled: ids.length > 0,
    queryFn: async (): Promise<PreviewEdition[]> => {
      const since = new Date(Date.now() - FEED_WINDOW_MS).toISOString();
      const { data: recent, error } = await supabase
        .from('entity_previews')
        .select('id, entity_id, generated_at')
        .in('entity_id', ids)
        .eq('status', 'ready')
        .gte('generated_at', since)
        .order('generated_at', { ascending: false })
        .limit(200);
      if (error || !recent?.length) return [];

      const latest = new Map<string, string>();
      for (const r of recent) if (!latest.has(r.entity_id)) latest.set(r.entity_id, r.id);

      const { data, error: contentError } = await supabase
        .from('entity_previews')
        .select('id, generated_at, content')
        .in('id', [...latest.values()]);
      if (contentError) return [];

      const editions = ((data ?? []) as Row[])
        .map(toEdition)
        .filter((e): e is PreviewEdition => !!e && !isHiddenPreview(e.content))
        .sort((a, b) => b.generatedAt.localeCompare(a.generatedAt));
      for (const e of editions) qc.setQueryData(['preview', 'edition', e.id], e);
      return editions;
    },
    staleTime: 5 * 60_000,
  });
}
