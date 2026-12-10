'use client'

import { useRef, useState, type ReactNode } from 'react'

/**
 * Hover and focus tooltips for /counted's charts. The charts are server
 * markup; any element inside with `data-tip` ("Title\nline\nline") shows it
 * at the pointer, or above itself when focused with the keyboard.
 */
export default function ChartFrame({ children, className = '' }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const [tip, setTip] = useState<{ x: number; y: number; width: number; lines: string[] } | null>(null)

  function place(el: Element | null, clientX?: number, clientY?: number) {
    const frame = ref.current
    const target = el?.closest('[data-tip]')
    if (!frame || !target) return setTip(null)
    const box = frame.getBoundingClientRect()
    let x: number
    let y: number
    if (clientX !== undefined && clientY !== undefined) {
      x = clientX - box.left
      y = clientY - box.top
    } else {
      const t = target.getBoundingClientRect()
      x = t.left + t.width / 2 - box.left
      y = t.top - box.top
    }
    setTip({ x, y, width: box.width, lines: (target.getAttribute('data-tip') ?? '').split('\n') })
  }

  const left = tip ? Math.max(0, Math.min(tip.x + 14, tip.width - 236)) : 0
  const top = tip ? Math.max(0, tip.y - 12) : 0

  return (
    <div
      ref={ref}
      className={`relative ${className}`}
      onPointerMove={(e) => place(e.target as Element, e.clientX, e.clientY)}
      onPointerLeave={() => setTip(null)}
      onFocusCapture={(e) => place(e.target as Element)}
      onBlurCapture={() => setTip(null)}
    >
      {children}
      {tip && (
        <div
          role="tooltip"
          className="pointer-events-none absolute z-20 w-max max-w-[220px] -translate-y-full rounded-[3px] bg-[var(--ink)] px-3 py-2 font-[family-name:var(--font-jetbrains-mono)] text-[11px] leading-[1.5] text-[var(--cream)] shadow-lg"
          style={{ left, top }}
        >
          <div className="font-semibold">{tip.lines[0]}</div>
          {tip.lines.slice(1).map((l, i) => (
            <div key={i} className="opacity-80">
              {l}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
