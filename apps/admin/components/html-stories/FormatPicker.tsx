'use client'

import { BookOpen, Cards, DiceFive, FilmStrip, Presentation, PushPin, Question, Rows, Scissors, SealQuestion, type Icon } from '@phosphor-icons/react'
import type { HtmlStoryApp } from '@vismay/html-stories/apps'
import { AUTHORABLE_HTML_STORY_FORMATS, HTML_STORY_FORMAT_META, formatsForApp, type AuthorableHtmlStoryFormat } from '@vismay/html-stories/formats'

const ICONS: Record<AuthorableHtmlStoryFormat, Icon> = {
  scroll: Rows,
  book: BookOpen,
  board: PushPin,
  deck: Presentation,
  collage: Scissors,
  quiz: Question,
  trail: DiceFive,
  duel: Cards,
  mystery: SealQuestion,
  recap: FilmStrip,
}

/**
 * Which story format the agent brief is for (packages/html-stories/src/formats):
 * a scrolling page, or a book, board, deck, cut-out collage, quiz, trail game, card duel, mystery card game or (vizf1)
 * race recap on the site's hosted runtime. `app` limits the choice to the formats that site can
 * host; `suggested` marks the format a randomizer spin's kind of story suits.
 */
export function FormatPicker({
  value,
  onChange,
  suggested,
  app,
}: {
  value: AuthorableHtmlStoryFormat
  onChange: (format: AuthorableHtmlStoryFormat) => void
  suggested?: AuthorableHtmlStoryFormat | null
  app?: HtmlStoryApp
}) {
  const formats = app ? formatsForApp(app) : AUTHORABLE_HTML_STORY_FORMATS.filter((f) => f !== 'recap')
  return (
    <div role="radiogroup" aria-label="Story format" className="inline-flex items-center gap-0.5 p-0.5 border border-white/10 rounded-lg">
      {formats.map((f) => {
        const meta = HTML_STORY_FORMAT_META[f]
        const IconFor = ICONS[f]
        const on = f === value
        return (
          <button
            key={f}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(f)}
            title={`${meta.label}: ${meta.reader} Suits ${meta.suits}.${suggested === f ? ' Suggested for this spin.' : ''}`}
            className={`relative text-xs px-2 py-1 rounded-md inline-flex items-center gap-1 transition-colors ${
              on ? 'bg-white/10 text-white' : 'text-neutral-400 hover:text-white'
            }`}
          >
            <IconFor size={13} />
            {meta.label}
            {suggested === f && !on && <span className="w-1.5 h-1.5 rounded-full bg-amber-400/80" aria-label="suggested" />}
          </button>
        )
      })}
    </div>
  )
}
