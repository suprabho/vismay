'use client'

import { useEffect, useRef, useState, type CSSProperties } from 'react'
import Link from 'next/link'
import { List, X } from '@phosphor-icons/react'
import VizmayaLogo from '@/components/VizmayaLogo'
import { HOME_SCHEME, MARK } from '@/lib/home/homeShape'
import { schemeVars } from '@/lib/home/logoPalette'

/**
 * The site's top bar, shared by the home page and the /stories archive: the
 * Rive logo and a few links, fixed at the top, transparent until the page
 * scrolls, then the scheme's ground with a blur and a rule. On phones the
 * links fold into a menu. A page sets `--bg` in `style` to match its own
 * ground; the rest of the scheme comes with the bar.
 */

const LOGO_PALETTE = {
  text: HOME_SCHEME.text,
  teal: MARK.teal,
  accent: MARK.pink,
  accent2: MARK.blue,
  surface: HOME_SCHEME.bg,
  muted: HOME_SCHEME.text,
  line: HOME_SCHEME.text,
}

const VARS = {
  ...schemeVars(HOME_SCHEME),
  '--serif': 'var(--font-home-serif), Georgia, serif',
  '--sans': 'var(--font-home-sans), -apple-system, "Segoe UI", sans-serif',
} as CSSProperties

export interface SiteBarLink {
  href: string
  label: string
  /** The page the reader is on. */
  current?: boolean
}

/** In-page anchors stay plain links; routes go through Next. */
function BarLink({ link, className, onClick }: { link: SiteBarLink; className: string; onClick?: () => void }) {
  const props = { className, onClick, 'aria-current': link.current ? ('page' as const) : undefined }
  return link.href.startsWith('#') ? (
    <a href={link.href} {...props}>
      {link.label}
    </a>
  ) : (
    <Link href={link.href} {...props}>
      {link.label}
    </Link>
  )
}

export default function SiteBar({
  links,
  logoHref,
  style,
}: {
  links: SiteBarLink[]
  /** Where the logo goes; without one it scrolls back to the top. */
  logoHref?: string
  style?: CSSProperties
}) {
  const nav = useRef<HTMLElement>(null)
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])
  useEffect(() => {
    const update = () => nav.current?.toggleAttribute('data-scrolled', window.scrollY > 8)
    update()
    window.addEventListener('scroll', update, { passive: true })
    return () => window.removeEventListener('scroll', update)
  }, [])

  const logo = <VizmayaLogo className="h-[32px] w-[112px] sm:h-[38px] sm:w-[150px]" palette={LOGO_PALETTE} />
  return (
    <nav
      ref={nav}
      aria-label="vizmaya"
      data-open={open || undefined}
      style={{ ...VARS, ...style }}
      className="fixed inset-x-0 top-0 z-50 h-14 border-b border-transparent font-(family-name:--sans) transition-[background-color,border-color] duration-300 data-[scrolled]:border-(--line) data-[scrolled]:bg-[color-mix(in_srgb,var(--bg)_82%,transparent)] data-[scrolled]:backdrop-blur-md data-[open]:border-(--line) data-[open]:bg-(--bg)"
    >
      <div className="flex h-full items-center justify-between gap-3 px-3 sm:px-4">
        {logoHref ? (
          <Link href={logoHref} aria-label="vizmaya, home" className="-ml-1 flex flex-none items-center">
            {logo}
          </Link>
        ) : (
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            aria-label="vizmaya, back to the top"
            className="-ml-1 flex flex-none items-center"
          >
            {logo}
          </button>
        )}
        <div className="hidden items-center gap-7 text-[14px] text-(--muted) sm:flex">
          {links.map((l) => (
            <BarLink
              key={l.href}
              link={l}
              className="whitespace-nowrap transition-colors hover:text-(--text) aria-[current=page]:text-(--text)"
            />
          ))}
        </div>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-label={open ? 'Close menu' : 'Open menu'}
          aria-expanded={open}
          aria-controls="site-menu"
          className="-mr-1 flex h-10 w-10 items-center justify-center rounded-full text-(--text) sm:hidden"
        >
          {open ? <X size={22} aria-hidden /> : <List size={22} aria-hidden />}
        </button>
      </div>
      {open && (
        <div id="site-menu" className="border-b border-(--line) bg-(--bg) px-3 pb-4 pt-1 sm:hidden">
          <ul className="grid">
            {links.map((l) => (
              <li key={l.href} className="border-b border-(--line) last:border-0">
                <BarLink
                  link={l}
                  onClick={() => setOpen(false)}
                  className="block py-3.5 font-(family-name:--serif) text-[26px] leading-none text-(--text) aria-[current=page]:text-(--signal)"
                />
              </li>
            ))}
          </ul>
        </div>
      )}
    </nav>
  )
}
