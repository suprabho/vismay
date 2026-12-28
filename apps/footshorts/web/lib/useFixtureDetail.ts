'use client';

import { useQuery } from '@tanstack/react-query';
import { fetchFixtureDetail, type FixtureDetail } from './fixtureDetail';
import { supabase } from './supabase';

import type { FixtureEvent } from '@vismay/footshorts-viz/types';
export type { FixtureDetail, FixtureEvent };

/**
 * The match page's data. The server render passes what it fetched as
 * `initial`, so the page never starts on a spinner; that copy may come from
 * the page cache, so it counts as stale and is refreshed on mount.
 */
export function useFixtureDetail(fixtureId: string, initial: FixtureDetail) {
  return useQuery({
    queryKey: ['fixture-detail', fixtureId],
    queryFn: () => fetchFixtureDetail(supabase, fixtureId),
    initialData: initial,
    initialDataUpdatedAt: 0,
    staleTime: 60 * 1000,
  });
}
