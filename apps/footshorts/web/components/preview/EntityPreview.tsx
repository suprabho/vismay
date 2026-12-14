'use client';

import { useMemo, useState } from 'react';
import { CaretDown, CaretLeft, CaretRight, CaretUp } from '@phosphor-icons/react';
import { formatDay, type PreviewEditionRef } from '@footshorts/shared/previews';
import { useEntityPreview, usePreviewEdition } from '@/lib/usePreview';
import { PREVIEW_FONT, PreviewSpread } from './PreviewSpread';

/**
 * The AI preview at the top of a league / team page: the latest edition of the
 * page's season spread, the earlier ones behind the arrows, and the state shown
 * while the first one is being written. Renders nothing for a page with no
 * preview (a subject that hasn't played this season, or the service being off),
 * so it is safe on every entity page.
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

  return (
    <section aria-label={`Season preview: ${content.subject.shortName}`} className="mt-5 overflow-hidden rounded-2xl">
      <PreviewSpread
        content={content}
        expanded={expanded}
        footer={
          refs.length > 1 ? (
            <nav aria-label="Editions" className="flex items-center gap-1 normal-case">
              <button
                type="button"
                disabled={!older}
                onClick={() => older && setPicked(older.id)}
                aria-label={older ? `Earlier edition, ${formatDay(older.asOf)}` : 'No earlier edition'}
                className="flex h-7 w-7 items-center justify-center rounded-full transition-opacity hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white disabled:opacity-30"
              >
                <CaretLeft size={14} weight="bold" aria-hidden />
              </button>
              <span className="tabular-nums">Edition {refs.length - at} of {refs.length}</span>
              <button
                type="button"
                disabled={!newer}
                onClick={() => newer && setPicked(newer.id)}
                aria-label={newer ? `Later edition, ${formatDay(newer.asOf)}` : 'No later edition'}
                className="flex h-7 w-7 items-center justify-center rounded-full transition-opacity hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white disabled:opacity-30"
              >
                <CaretRight size={14} weight="bold" aria-hidden />
              </button>
            </nav>
          ) : null
        }
      />
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        className="flex w-full items-center justify-center gap-2 px-5 py-3 text-[12px] font-bold uppercase tracking-[0.06em] transition-[filter] hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white"
        style={{ background: p.highlight, color: '#15161A', fontFamily: PREVIEW_FONT }}
      >
        {expanded ? 'Close the preview' : 'Open the full preview'}
        {expanded ? <CaretUp size={14} weight="bold" aria-hidden /> : <CaretDown size={14} weight="bold" aria-hidden />}
      </button>
    </section>
  );
}

/** Shown on the first open of a page that has no edition yet, while one is written (a few seconds). */
function Writing() {
  return (
    <section aria-live="polite" className="mt-5 overflow-hidden rounded-2xl border border-border bg-surface px-5 py-5" style={{ fontFamily: PREVIEW_FONT }}>
      <p className="text-[11px] font-bold uppercase tracking-[0.04em] text-accent">Season preview</p>
      <div className="mt-4 space-y-2" aria-hidden>
        <div className="h-9 w-3/4 animate-pulse rounded bg-border" />
        <div className="h-9 w-1/2 animate-pulse rounded bg-border" />
      </div>
      <p className="mt-4 text-sm text-muted">Writing this page’s preview from the season so far. It takes a few seconds and is kept from then on.</p>
    </section>
  );
}
