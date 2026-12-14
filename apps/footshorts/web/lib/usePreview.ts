'use client';

import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  PreviewContentSchema,
  type PreviewEdition,
  type PreviewEditionRef,
  type PreviewResponse,
} from '@footshorts/shared/previews';
import { supabase } from './supabase';

/**
 * A page's AI preview (the season spread at the top of a league / team page).
 *
 * Two reads run side by side. The stored editions come straight from Supabase
 * (public read), so a page that has a preview shows it at once. GET
 * /api/previews is what makes one exist: it answers with the current edition,
 * writing a new one first when the subject has played since the last. While
 * that runs the page keeps showing the previous edition; with none yet, it
 * shows the writing state.
 */

type Target = { type: 'team' | 'league'; slug: string | undefined; entityId: string | undefined };

type Row = { id: string; generated_at: string; content: unknown };

function toEdition(row: Row | null | undefined): PreviewEdition | null {
  if (!row) return null;
  const parsed = PreviewContentSchema.safeParse(row.content);
  // An edition written by a newer app version than this bundle: leave it out rather than draw it wrong.
  return parsed.success ? { id: row.id, generatedAt: row.generated_at, content: parsed.data } : null;
}

/** How often, and how many times, a page looks again while another opener's edition is being written. */
const PENDING_POLL_MS = 6_000;
const PENDING_POLLS = 10;
/** How long the API may take before the page says a preview is being written. */
const WRITING_DELAY_MS = 1_500;

export function useEntityPreview({ type, slug, entityId }: Target) {
  // Every edition, newest first: the list behind the edition arrows. Small rows; content is read per edition.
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
      // No table yet (the migration isn't applied) or no access: the page simply has no preview.
      if (error) return [];
      return (data ?? []).map((r) => ({ id: r.id, asOf: (r.as_of as string).slice(0, 10), matchesPlayed: r.matches_played, generatedAt: r.generated_at }));
    },
    staleTime: 60_000,
  });

  const ensure = useQuery({
    queryKey: ['preview', 'ensure', type, slug],
    enabled: !!slug,
    queryFn: async (): Promise<PreviewResponse> => {
      const res = await fetch(`/api/previews?type=${type}&slug=${encodeURIComponent(slug!)}`);
      if (!res.ok) return { state: 'unavailable', preview: null };
      return (await res.json()) as PreviewResponse;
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
    /** The newest edition the page knows of: what the API answered, or the newest stored one. */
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
