'use client';

import type { ReactNode } from 'react';
import {
  CalendarDots,
  ChartLineUp,
  Crown,
  GlobeHemisphereWest,
  HouseLine,
  ListNumbers,
  TreeStructure,
  Trophy,
  TrendUp,
} from '@phosphor-icons/react';
import { formatDayLong, statParts, type PreviewContent } from '@footshorts/shared/previews';
import { Calendar, Climb, Field, LeadStrip, Moments, Race, RecordStrip, Rounds, Rule, SectionHeader, SplitBars, Table, ZoneNotes } from './widgets';

/**
 * One edition of a page preview, drawn from its stored content alone: the
 * season-book spread turned into a column. The first block (the frame and the
 * season's shape) sits on the subject's colour, the second (the table and
 * what surrounds it) on the dark tint of it, like the spread's two pages.
 *
 * `expanded` false shows the frame and the hero chart only; the page opens the
 * rest on request so a preview never pushes the fixtures off the first screen.
 */

export const PREVIEW_FONT = "Archivo, 'Helvetica Neue', Helvetica, Arial, sans-serif";

function Block({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`px-5 py-5 sm:px-6 ${className}`}>{children}</div>;
}

/** The spread's hero chart for the edition's kind (the climb, the race, the field), or null when it has too little to draw. */
export function previewHero(content: PreviewContent): ReactNode {
  const p = content.palette;
  if (content.kind === 'team') {
    return content.data.climb.length > 1 ? (
      <div>
        <SectionHeader icon={TrendUp} title="The climb / League position" palette={p} />
        <Climb data={content.data} palette={p} />
      </div>
    ) : null;
  }
  if (content.kind === 'league') {
    return (
      <div>
        <SectionHeader icon={ChartLineUp} title="The race / League points" palette={p} />
        <Race data={content.data} palette={p} />
      </div>
    );
  }
  return content.data.field.length > 1 ? (
    <div>
      <SectionHeader icon={GlobeHemisphereWest} title="The field / Clubs by country" palette={p} />
      <Field data={content.data.field} palette={p} />
    </div>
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
    <header className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <p className="text-[11px] font-bold uppercase tracking-[0.04em]" style={{ color: p.highlight }}>{kicker}</p>
        <h2 className={`text-balance font-extrabold uppercase leading-[0.96] tracking-[-0.012em] ${compact ? 'mt-3 text-[clamp(1.75rem,8vw,2.75rem)]' : 'mt-4 text-[clamp(2.25rem,11vw,3.4rem)]'}`}>{e.headline}</h2>
      </div>
      <div className="flex shrink-0 flex-col items-center pt-0.5">
        {subject.crestUrl ? (
          <span className="flex h-14 w-14 items-center justify-center rounded-xl bg-white p-1.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={subject.crestUrl} alt="" className="max-h-full max-w-full object-contain" />
          </span>
        ) : null}
        <span className="mt-1.5 text-[13px] font-extrabold tracking-[0.06em]" style={{ fontStretch: '75%' }}>{subject.code}</span>
      </div>
    </header>
  );
}

/** The story stat, its label and the 30-word story. */
export function PreviewStory({ content }: { content: PreviewContent }) {
  const { palette: p, editorial: e } = content;
  const [statBig, statRest] = statParts(e.storyStat.value);
  return (
    <div>
      <p className="font-extrabold leading-none tabular-nums" style={{ color: p.highlight }}>
        <span className="text-[3.3rem]">{statBig}</span>
        {statRest ? <span className="ml-2.5 text-[1.4rem] opacity-90">{statRest}</span> : null}
      </p>
      <p className="mt-2 text-[10px] font-medium uppercase tracking-[0.04em]">{e.storyStat.label}</p>
      <p className="mt-3 max-w-[38ch] text-[14px] leading-[1.45]">{e.story}</p>
    </div>
  );
}

export function PreviewSpread({ content, expanded, footer }: { content: PreviewContent; expanded: boolean; footer?: ReactNode }) {
  const { palette: p, editorial: e, subject } = content;
  const hero = previewHero(content);

  return (
    <article style={{ background: p.ground, color: p.text, fontFamily: PREVIEW_FONT }}>
      <Block>
        <PreviewHeader content={content} />
        <div className={`mt-7 grid gap-x-8 gap-y-7 ${hero ? 'sm:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]' : ''}`}>
          <PreviewStory content={content} />
          {hero}
        </div>
      </Block>

      {expanded ? (
        <>
          {content.kind === 'team' ? (
            <>
              <Block className="pt-0">
                <Rule palette={p} />
                <div className="pt-5">
                  <SectionHeader icon={CalendarDots} title={`Season / ${content.data.games.length} games, all competitions`} palette={p} />
                  <Calendar data={content.data} moments={e.moments} palette={p} />
                </div>
                {e.moments.length > 0 ? <div className="pt-5"><Moments moments={e.moments} palette={p} /></div> : null}
                <div className="pt-6">
                  <SectionHeader icon={Trophy} title={`Season record / ${content.seasonLabel}`} palette={p} />
                  <RecordStrip items={content.data.record} />
                </div>
              </Block>
              {content.data.neighbours.length > 0 || content.data.split ? (
                <div style={{ background: p.ground2 }}>
                  <Block>
                    {content.data.neighbours.length > 0 ? (
                      <>
                        <SectionHeader icon={ListNumbers} title={`The table / ${content.data.league?.name ?? 'League'}`} palette={p} />
                        <Table rows={content.data.neighbours} ownId={subject.id} palette={p} />
                      </>
                    ) : null}
                    {content.data.split ? (
                      <div className={content.data.neighbours.length ? 'pt-6' : ''}>
                        <SectionHeader icon={HouseLine} title="Home and away / League W-D-L, goals" palette={p} />
                        <SplitBars data={content.data.split} palette={p} />
                      </div>
                    ) : null}
                  </Block>
                </div>
              ) : null}
            </>
          ) : null}

          {content.kind === 'league' ? (
            <>
              <Block className="pt-0">
                <Rule palette={p} />
                {content.data.lead.length > 0 ? (
                  <div className="pt-5">
                    <SectionHeader icon={Crown} title="The lead / Top after every match day" palette={p} />
                    <LeadStrip data={content.data} palette={p} />
                  </div>
                ) : null}
                {e.moments.length > 0 ? <div className="pt-6"><Moments moments={e.moments} palette={p} /></div> : null}
                <div className="pt-6">
                  <SectionHeader icon={Trophy} title={`Season record / ${content.seasonLabel}`} palette={p} />
                  <RecordStrip items={content.data.record} />
                </div>
              </Block>
              <div style={{ background: p.ground2 }}>
                <Block>
                  <SectionHeader icon={ListNumbers} title="The table / Every result in order" palette={p} />
                  <Table rows={content.data.table} zones={content.data.zones} palette={p} />
                  <ZoneNotes zones={content.data.zones} />
                </Block>
              </div>
            </>
          ) : null}

          {content.kind === 'competition' ? (
            <>
              <Block className="pt-0">
                <Rule palette={p} />
                {content.data.rounds.length > 0 ? (
                  <div className="pt-5">
                    <SectionHeader icon={TreeStructure} title="The knockouts / Aggregate scores" palette={p} />
                    <Rounds rounds={[...content.data.rounds].reverse()} palette={p} />
                  </div>
                ) : null}
                {e.moments.length > 0 ? <div className="pt-6"><Moments moments={e.moments} palette={p} /></div> : null}
                <div className="pt-6">
                  <SectionHeader icon={Trophy} title={`Season record / ${content.seasonLabel}`} palette={p} />
                  <RecordStrip items={content.data.record} />
                </div>
              </Block>
              {content.data.tables.length > 0 ? (
                <div style={{ background: p.ground2 }}>
                  <Block>
                    <div className={content.data.tables.length > 1 ? 'grid gap-x-8 gap-y-6 sm:grid-cols-2' : ''}>
                      {content.data.tables.map((t) => (
                        <div key={t.label}>
                          <SectionHeader icon={ListNumbers} title={content.data.tables.length > 1 ? t.label : `${t.label} / Every result in order`} palette={p} />
                          <Table rows={t.rows} zones={t.zones} palette={p} />
                          <ZoneNotes zones={t.zones} />
                        </div>
                      ))}
                    </div>
                  </Block>
                </div>
              ) : null}
            </>
          ) : null}
        </>
      ) : null}

      <footer style={{ background: expanded ? p.ground2 : undefined }}>
        <div className="px-5 pb-4 sm:px-6">
          <Rule palette={p} />
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 pt-3 text-[10px] uppercase tracking-[0.03em]">
            <p className="opacity-90">
              As of {formatDayLong(content.asOf)} · {content.matchesPlayed} {content.matchesPlayed === 1 ? 'game' : 'games'} · written by AI from match data
            </p>
            {footer}
          </div>
        </div>
      </footer>
    </article>
  );
}
