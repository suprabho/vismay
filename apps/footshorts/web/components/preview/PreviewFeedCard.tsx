'use client';

import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { ArrowRight } from '@phosphor-icons/react';
import { formatDay, type PreviewEdition } from '@footshorts/shared/previews';
import { trackPreviewCardOpened } from '@/lib/analytics';
import { PREVIEW_FONT, PreviewHeader, PreviewStory, previewHero } from './PreviewSpread';
import { Rule } from './widgets';

/**
 * A page preview as a card in the feed, for the people who follow its page:
 * the parts of the spread that read on their own (the headline, the story
 * stat, the story and the hero chart) on the subject's colour, with a way
 * through to the full preview at the top of the page. Same parts as the
 * spread's first block, laid out to fill one feed card instead of a column.
 */
export function PreviewFeedCard({ edition }: { edition: PreviewEdition }) {
  const content = edition.content;
  const { palette: p, subject } = content;
  const hero = previewHero(content);
  const href = `/${subject.type}/${subject.slug}`;

  return (
    <article
      aria-label={`Season preview: ${subject.shortName}`}
      className="flex h-full flex-col overflow-hidden rounded-t-3xl"
      style={{ background: p.ground, color: p.text, fontFamily: PREVIEW_FONT }}
    >
      <div className="flex min-h-0 flex-1 flex-col px-5 pt-5 sm:px-6">
        <PreviewHeader content={content} compact />
        <div className="mt-5">
          <PreviewStory content={content} />
        </div>
        {hero ? <FitToHeight className="mt-5">{hero}</FitToHeight> : null}
      </div>

      <div className="px-5 pb-3 pt-4 sm:px-6">
        <Rule palette={p} />
        <p className="pt-3 text-[10px] uppercase tracking-[0.03em] opacity-90">
          You follow {subject.shortName} · {formatDay(content.asOf)} · {content.matchesPlayed}{' '}
          {content.matchesPlayed === 1 ? 'game' : 'games'} · written by AI from match data
        </p>
      </div>

      <Link
        href={href}
        onClick={() => trackPreviewCardOpened({ preview_id: edition.id, entity_id: subject.id, kind: content.kind })}
        className="flex items-center justify-center gap-2 px-5 py-3.5 text-[12px] font-bold uppercase tracking-[0.06em] transition-[filter] hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white"
        style={{ background: p.highlight, color: '#15161A' }}
      >
        Open the full preview
        <ArrowRight size={14} weight="bold" aria-hidden />
      </Link>
    </article>
  );
}

/** Below this the chart's labels are too small to read, so it is left out rather than shrunk further. */
const MIN_SCALE = 0.7;

/**
 * Takes the height left in the card and fits its child into it: drawn at full
 * size when there is room, scaled down (from the top) when there is a little
 * less, and hidden when even {@link MIN_SCALE} would not fit. Keeps a feed
 * card one screen tall on short phones without cropping the chart.
 */
function FitToHeight({ children, className = '' }: { children: ReactNode; className?: string }) {
  const host = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);

  useLayoutEffect(() => {
    const h = host.current;
    const i = inner.current;
    if (!h || !i) return;
    // offsetHeight is the layout height, which a transform does not change.
    const measure = () => setScale(i.offsetHeight ? Math.min(1, h.clientHeight / i.offsetHeight) : 1);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(h);
    ro.observe(i);
    return () => ro.disconnect();
  }, []);

  return (
    <div ref={host} className={`relative min-h-0 flex-1 ${className}`}>
      <div
        ref={inner}
        className="absolute inset-x-0 top-0"
        style={{ transform: scale < 1 ? `scale(${scale})` : undefined, transformOrigin: 'top center', visibility: scale < MIN_SCALE ? 'hidden' : undefined }}
        aria-hidden={scale < MIN_SCALE || undefined}
      >
        {children}
      </div>
    </div>
  );
}
