'use client'

import type { ReactNode } from 'react'

/**
 * Shared presentational atoms for the HTML-story context pickers (matches,
 * races, games, trips). Pure styling, no state: emerald = done, amber = in
 * flight, red = failed, sky = primary/selected, neutral = metadata.
 */

export type ChipTone = 'neutral' | 'emerald' | 'amber' | 'red' | 'sky' | 'violet' | 'teal'

const CHIP_TONES: Record<ChipTone, string> = {
  neutral: 'border-white/10 bg-white/5 text-neutral-400',
  emerald: 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300',
  amber: 'border-amber-500/30 bg-amber-500/15 text-amber-300',
  red: 'border-red-500/30 bg-red-500/15 text-red-300',
  sky: 'border-sky-500/30 bg-sky-500/15 text-sky-300',
  violet: 'border-violet-500/30 bg-violet-500/15 text-violet-300',
  teal: 'border-teal-500/30 bg-teal-500/15 text-teal-300',
}

/** A small status/metadata pill. Renders a button when `onClick` is given
 *  (e.g. the outline status cycle) — otherwise a plain span. */
export function Chip({
  tone = 'neutral',
  children,
  title,
  onClick,
  className = '',
}: {
  tone?: ChipTone
  children: ReactNode
  title?: string
  onClick?: () => void
  className?: string
}) {
  const cls = `inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-px text-[10px] font-medium uppercase tracking-wide ${CHIP_TONES[tone]} ${className}`
  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        title={title}
        className={`${cls} cursor-pointer transition-shadow hover:ring-1 hover:ring-white/30`}
      >
        {children}
      </button>
    )
  }
  return (
    <span title={title} className={cls}>
      {children}
    </span>
  )
}

// ── Shared form-control classes ─────────────────────────────────────────────
export const inputCls =
  'rounded-md border border-white/10 bg-neutral-950 px-2.5 py-1.5 text-xs text-neutral-100 placeholder:text-neutral-600 outline-none transition-colors focus:border-sky-400/50'
export const btnGhostCls =
  'rounded-md border border-white/10 px-2.5 py-1.5 text-xs text-neutral-300 transition-colors hover:border-white/30 hover:text-neutral-100 disabled:opacity-40'
export const btnPrimaryCls =
  'rounded-md bg-sky-500 px-2.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-sky-400 disabled:opacity-40'
