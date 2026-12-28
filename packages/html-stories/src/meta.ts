/**
 * Pure helpers for agent-authored HTML stories: slug rules, metadata
 * extraction (title / description / og:image / palette / format straight from
 * the document), and a light lint that tells the posting agent what will
 * break once hosted.
 *
 * No Supabase / Node imports — safe for client components and the MCP server.
 */

import type { HtmlStoryApp } from './apps'
import { duelConfig, parseDuel, simulateDuel, statAgreement, statTies, type ParsedDuelCard } from './duelSim'
import { mysteryConfig, mysteryTwins, parseMystery, simulateMystery } from './mysterySim'
import { parseTrail, simulateTrail, trailConfig, type ParsedTrailSquare } from './trailSim'
import {
  AUTHORABLE_HTML_STORY_FORMATS,
  FORMAT_META_NAME,
  HTML_STORY_FORMAT_META,
  PAGED_HTML_STORY_FORMATS,
  isHtmlStoryFormat,
  isRetiredHtmlStoryFormat,
  type HtmlStoryFormat,
} from './formats'

export const SAFE_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
export const MAX_SLUG_LENGTH = 80

/** Vercel functions reject request bodies over 4.5 MB; keep a margin. */
export const MAX_HTML_BYTES = 4 * 1024 * 1024

/**
 * The CSP a story (and a format's reference page) is served under: scripts
 * run, but in an opaque origin with no access to the site's cookies or
 * storage. The brief tells authors to expect that.
 */
export const HTML_STORY_SANDBOX_CSP =
  'sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox allow-forms ' +
  'allow-modals allow-downloads allow-presentation'

export type HtmlStoryStatus = 'draft' | 'published' | 'archived'
export const HTML_STORY_STATUSES: HtmlStoryStatus[] = ['draft', 'published', 'archived']

export function isSafeSlug(slug: string): boolean {
  return slug.length <= MAX_SLUG_LENGTH && SAFE_SLUG.test(slug)
}

export function slugify(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, MAX_SLUG_LENGTH)
    .replace(/-+$/, '')
}

export interface HtmlMeta {
  title: string | null
  description: string | null
  ogImageUrl: string | null
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  mdash: '—',
  ndash: '–',
  hellip: '…',
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“',
}

function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)
      return Number.isFinite(code) ? String.fromCodePoint(code) : m
    }
    return ENTITIES[e.toLowerCase()] ?? m
  })
}

function clean(s: string | undefined | null): string | null {
  if (!s) return null
  const out = decodeEntities(s.replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim()
  return out || null
}

function parseAttrs(tag: string): Record<string, string> {
  const attrs: Record<string, string> = {}
  const re = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g
  let m: RegExpExecArray | null
  while ((m = re.exec(tag))) attrs[(m[1] ?? '').toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? ''
  return attrs
}

function metaTags(html: string): Record<string, string>[] {
  return (html.match(/<meta\b[^>]*>/gi) ?? []).map(parseAttrs)
}

function metaContent(tags: Record<string, string>[], key: string): string | null {
  const hit = tags.find((t) => (t.name ?? t.property ?? '').toLowerCase() === key)
  return hit?.content ?? null
}

/** Title / description / share image as the document itself declares them. */
export function extractHtmlMeta(html: string): HtmlMeta {
  const tags = metaTags(html)
  const titleTag = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1]
  const h1 = html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1]
  return {
    title: clean(titleTag) ?? clean(metaContent(tags, 'og:title')) ?? clean(h1),
    description: clean(metaContent(tags, 'description')) ?? clean(metaContent(tags, 'og:description')),
    ogImageUrl: clean(metaContent(tags, 'og:image')),
  }
}

/**
 * The page's palette, declared by the agent as
 * `<meta name="vizmaya:theme" content="background:#0a0e14; text:#e0ddd5; …">`
 * so the vizmaya header, footer and logo (./branding) can match it. The slots
 * are the story theme's (./styles StylePalette), which are also the logo's.
 */
/**
 * The trip a travel story belongs to (`<meta name="travel:trip" content="<trip slug>">`).
 * The travel site serves the page only to visitors holding that trip's
 * password cookie, so the tag is required there, and the story's slug must
 * start with the trip's (`<trip>` or `<trip>-…`) so a trip's stories can be
 * found by slug alone.
 */
export const TRIP_META_NAME = 'travel:trip'
const TRIP_SLUG = /^[a-z0-9][a-z0-9_-]{1,63}$/

/** The trip slug the page declares, or null when the tag is missing or malformed. */
export function extractTripMeta(html: string): string | null {
  const content = metaContent(metaTags(html), TRIP_META_NAME)?.trim().toLowerCase()
  return content && TRIP_SLUG.test(content) ? content : null
}

/** Whether a story slug sits under a trip's: the trip slug itself, or `<trip>-…`. */
export function isTripStorySlug(slug: string, trip: string): boolean {
  return slug === trip || slug.startsWith(`${trip}-`)
}

export const THEME_META_NAME = 'vizmaya:theme'
export const THEME_SLOTS = ['background', 'surface', 'text', 'muted', 'line', 'accent', 'accent2', 'teal'] as const
export type ThemeSlot = (typeof THEME_SLOTS)[number]
export type ThemeColors = Partial<Record<ThemeSlot, string>>
/** The slots the branding can't do without. */
const REQUIRED_THEME_SLOTS: ThemeSlot[] = ['background', 'text', 'muted', 'accent', 'accent2', 'teal']
/** Hex only: these values are written into CSS and a script. */
const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i

/** The `content` of the theme meta tag for a palette. */
export function themeMetaContent(colors: ThemeColors): string {
  return THEME_SLOTS.filter((k) => colors[k]).map((k) => `${k}:${colors[k]}`).join('; ')
}

/** The page's declared palette, or null when the tag is missing or lacks a required slot. */
export function extractThemeMeta(html: string): ThemeColors | null {
  const content = metaContent(metaTags(html), THEME_META_NAME)
  return content ? parseThemeMetaContent(content) : null
}

/** A theme tag's `content` (as stored in html_stories.theme_meta) as a palette, or null. */
export function parseThemeMetaContent(content: string): ThemeColors | null {
  const colors: ThemeColors = {}
  for (const pair of content.split(';')) {
    const [key, value] = pair.split(':').map((v) => v.trim())
    if ((THEME_SLOTS as readonly string[]).includes(key ?? '') && value && HEX.test(value)) {
      colors[key as ThemeSlot] = value
    }
  }
  return REQUIRED_THEME_SLOTS.every((k) => colors[k]) ? colors : null
}

/**
 * The page's format, as declared by `<meta name="vizmaya:format"
 * content="book">` (./formats). A page without the tag, or with a value that
 * isn't a format, is a scroll story (the lint flags the bad value).
 */
export function extractFormatMeta(html: string): HtmlStoryFormat {
  const raw = metaContent(metaTags(html), FORMAT_META_NAME)?.trim().toLowerCase()
  return isHtmlStoryFormat(raw) ? raw : 'scroll'
}

/** Does the document load a format's hosted runtime (…/formats/book@1.js)? */
function loadsRuntime(html: string, format: HtmlStoryFormat): boolean {
  return new RegExp(`/formats/${format}@\\d+\\.js`, 'i').test(html)
}

/** Format checks: the tag, the units, and the runtime the tag needs. */
function lintFormat(html: string, tags: Record<string, string>[], warnings: string[]): void {
  const raw = metaContent(tags, FORMAT_META_NAME)
  if (raw !== null && !isHtmlStoryFormat(raw.trim().toLowerCase())) {
    warnings.push(
      `<meta name="${FORMAT_META_NAME}" content="${raw}"> isn't a format; use ${AUTHORABLE_HTML_STORY_FORMATS.join(', ')}. The page is listed as a scroll story.`,
    )
  }
  const format = extractFormatMeta(html)
  if (format === 'scroll') {
    const loaded = PAGED_HTML_STORY_FORMATS.find((f) => loadsRuntime(html, f))
    if (loaded && raw === null) {
      warnings.push(
        `The page loads the ${loaded} runtime but doesn't declare its format; add <meta name="${FORMAT_META_NAME}" content="${loaded}"> so it's listed as a ${HTML_STORY_FORMAT_META[loaded].label.toLowerCase()}.`,
      )
    }
    return
  }
  if (isRetiredHtmlStoryFormat(format)) {
    warnings.push(
      `The ${format} format is retired: stories already published as ${format}s still render, but write a new story as one of ${AUTHORABLE_HTML_STORY_FORMATS.join(', ')}.`,
    )
  }
  const unit = HTML_STORY_FORMAT_META[format].unit
  // An inline runtime (the page carries its own) sets html.<format>-on.
  if (!loadsRuntime(html, format) && !new RegExp(`\\b${format}-on\\b`).test(html)) {
    warnings.push(
      `The page declares the ${format} format but doesn't load its runtime: add <link rel="stylesheet" href="…/formats/${format}@1.css"> and <script src="…/formats/${format}@1.js"> (the brief has the URLs). Without it the page reads as one column.`,
    )
  }
  if (!/\bdata-unit\b/i.test(html)) {
    warnings.push(
      `No [data-unit] elements: in a ${format}, mark each ${unit} with data-unit so the runtime can build its charts and count-ups when the reader reaches it.`,
    )
  }
  if (/\bdata-step\b/i.test(html)) {
    warnings.push(
      format === 'recap'
        ? `data-step is the scroll format's marker. In a recap, mark each chapter with data-unit and move the replay with data-lap / data-at.`
        : format === 'collage'
          ? `data-step is the scroll format's marker. In a collage, mark each scene with data-unit and let the runtime choreograph its pieces (.fly, .grow, [data-seq]) from the scroll.`
          : `data-step is the scroll format's marker. In a ${format} nothing is scroll-triggered: mark each ${unit} with data-unit and let the runtime enter it.`,
    )
  }
  if (format === 'recap') lintRecap(html, warnings)
  if (format === 'collage') lintCollage(html, warnings)
  if (format === 'quiz') lintQuiz(html, warnings)
  if (format === 'trail') lintTrail(html, warnings)
  if (format === 'duel') lintDuel(html, warnings)
  if (format === 'mystery') lintMystery(html, warnings)
}

/**
 * A card duel needs a deck that can be played: cards with a name and a
 * number for every stat, stats that tell the cards apart, a start and a
 * result. Then the deck is played a few hundred times (./duelSim) to see
 * that no single card or stat wins everything.
 */
function lintDuel(html: string, warnings: string[]): void {
  const markup = html.replace(/<script\b[\s\S]*?<\/script>/gi, '').replace(/<!--[\s\S]*?-->/g, '')
  const parsed = parseDuel(html)
  if (!parsed) {
    warnings.push('No <li class="card" data-unit> elements inside <div class="duel">: the game has no deck.')
    return
  }
  const { stats, cards } = parsed
  const cfg = duelConfig(parsed.raw)
  const names = (list: ParsedDuelCard[]) => {
    const shown = list.slice(0, 6).map((c) => c.name)
    return shown.join(', ') + (list.length > shown.length ? ` and ${list.length - shown.length} more` : '')
  }
  const pct = (n: number) => `${Math.round(n * 100)}%`
  if (!/\sclass="(?:[^"]*\s)?d-result(?:\s[^"]*)?"/i.test(markup)) {
    warnings.push('No <section class="d-result" data-unit>: write the result screen (the runtime fills .d-winner and .d-standings; you write what the numbers showed, and the sources).')
  }
  if (!/\sdata-start\b/i.test(markup)) {
    warnings.push('No <button data-start> on the start screen (.d-intro): the reader has nothing to press to begin.')
  }
  if (!stats.length) {
    warnings.push('The cards have no numbers: give each card a <dl class="c-stats"> of <dt>Label</dt><dd data-stat="key" data-value="12.5">12.5 km</dd>, the same stats on every card.')
    return
  }
  if (!parsed.legend) {
    warnings.push(
      'No <ul class="d-stats"> naming the stats: list each as <li data-stat="key"><b>Label</b> what it measures</li> (data-low where the lower number wins), so players know what they are calling. Without it every stat is read from the first card and the higher number wins.',
    )
  }
  if (stats.length < 3) {
    warnings.push(`The cards have ${stats.length === 1 ? 'one stat' : `${stats.length} stats`}: there is nothing to choose between. Give every card 4 to 6.`)
  } else if (stats.length > 6) {
    warnings.push(`The cards have ${stats.length} stats: the rows don't fit a card on a phone. Keep the 4 to 6 that tell the cards apart.`)
  }
  if (cards.length < 12) {
    warnings.push(`The deck has ${cards.length} cards: four players would get ${Math.floor(cards.length / 4)} each. Aim for 20 to 32 (a number 2, 3 and 4 divide deals everyone in).`)
  } else if (cards.length > 60) {
    warnings.push(`The deck has ${cards.length} cards: most are never seen in a game. Aim for 20 to 32.`)
  }
  const unnamed = cards.filter((c) => !c.named)
  if (unnamed.length) warnings.push(`${unnamed.length === 1 ? 'A card has' : `${unnamed.length} cards have`} no heading (${names(unnamed)}): a card's name is its <h3>.`)
  const seen = new Map<string, number>()
  for (const c of cards) if (c.named) seen.set(c.name.toLowerCase(), (seen.get(c.name.toLowerCase()) ?? 0) + 1)
  const twice = cards.filter((c) => c.named && seen.get(c.name.toLowerCase())! > 1)
  if (twice.length) warnings.push(`Two cards share a name (${[...new Set(twice.map((c) => c.name))].join(', ')}): one row of data, one card.`)
  for (const [i, s] of stats.entries()) {
    const missing = cards.filter((c) => !(s.key in c.values))
    const blank = cards.filter((c) => s.key in c.values && c.values[s.key] === null)
    if (missing.length) {
      warnings.push(`${names(missing)} ${missing.length === 1 ? 'has' : 'have'} no ${s.label} (<dd data-stat="${s.key}">): a card without a stat loses every round it is called in. Give every card every stat, or leave that card out.`)
    }
    if (blank.length) {
      warnings.push(`${s.label} on ${names(blank)} isn't a number: put the figure in data-value (<dd data-stat="${s.key}" data-value="12.5">12.5 km</dd>).`)
    }
    const level = statTies(cfg, i)
    if (level > 0.2 && !missing.length && !blank.length) {
      warnings.push(`${s.label} is the same on many cards (${pct(level)} of pairs are level): rounds called on it end in the pot. Pick a stat that tells the cards apart.`)
    }
  }
  const undeclared = new Set<string>()
  for (const c of cards) for (const key of Object.keys(c.values)) if (!stats.some((s) => s.key === key)) undeclared.add(key)
  if (undeclared.size) {
    warnings.push(`data-stat="${[...undeclared].join('", "')}" is on a card but not in ${parsed.legend ? 'the .d-stats list' : 'the first card'}: it is never played. Use the same keys on every card.`)
  }
  for (let a = 0; a < stats.length; a++) {
    for (let b = a + 1; b < stats.length; b++) {
      if (statAgreement(cfg, a, b) >= 0.9) {
        warnings.push(`${stats[a]!.label} and ${stats[b]!.label} rank the deck almost the same way: a card strong on one is strong on the other, so the choice between them is no choice. Swap one for a stat the strong cards are weak on.`)
      }
    }
  }
  const silent = cards.filter((c) => !/<p\b(?![^>]*\sclass="(?:[^"]*\s)?c-kicker(?:\s[^"]*)?")[^>]*>\s*\S/i.test(c.html))
  if (silent.length > cards.length / 4) {
    warnings.push(`${silent.length} of the ${cards.length} cards are numbers and nothing else (${names(silent)}): give each a line (<p class="c-note">) on what its numbers say. The cards are where the story is told.`)
  }
  if (cards.length < 4 || stats.length < 2) return

  // Play it, every call the best one for the card in hand (whatever the
  // page's data-bot): does one card or one stat win everything?
  const run = simulateDuel({ ...cfg, skill: 1 })
  const sure = cards.filter((_, i) => run.plays[i]! >= 30 && run.cardWins[i]! >= 0.9)
  if (sure.length) {
    warnings.push(
      `${names(sure)} ${sure.length === 1 ? 'wins' : 'win'} almost every round ${sure.length === 1 ? 'it is' : 'they are'} played in (${pct(Math.min(...sure.map((c) => run.cardWins[cards.indexOf(c)]!)))} or more of ${run.games} simulated games): whoever is dealt ${sure.length === 1 ? 'it' : 'one'} can't lose it. Add a stat ${sure.length === 1 ? 'it is' : 'they are'} weak on (age, cost, errors, a "lower wins" stat), or swap one of the stats ${sure.length === 1 ? 'it leads' : 'they lead'}.`,
    )
  }
  const duds = cards.filter((_, i) => run.plays[i]! >= 30 && run.cardWins[i]! <= 0.03)
  if (duds.length) {
    warnings.push(
      `${names(duds)} almost never ${duds.length === 1 ? 'wins' : 'win'} a round in ${run.games} simulated games: ${duds.length === 1 ? 'it is' : 'they are'} only ever lost. Add a stat ${duds.length === 1 ? 'it leads' : 'they lead'} on, or leave ${duds.length === 1 ? 'it' : 'them'} out.`,
    )
  }
  if (stats.length >= 3) {
    const top = run.calls.indexOf(Math.max(...run.calls))
    if (run.calls[top]! > 0.5) {
      warnings.push(`One stat decides the game: ${stats[top]!.label} is the best call in ${pct(run.calls[top]!)} of simulated rounds. The other stats tell the cards apart too little; replace the weakest of them.`)
    }
    const dead = stats.filter((_, i) => run.calls[i]! < 0.03)
    if (dead.length) {
      warnings.push(`${dead.map((s) => s.label).join(', ')} is almost never worth calling (under 3% of simulated rounds): no card is at its best on it. Replace it, or check which way it wins (data-low).`)
    }
  }
  if (run.tieRounds > 0.15) {
    warnings.push(`${pct(run.tieRounds)} of simulated rounds are level: too many cards share a number. Use stats with more distinct values.`)
  }
}

/**
 * A trail game needs a board that can be played: squares that say why they
 * move a player, questions that can be marked, a start and a result, and
 * rules that let someone reach the finish in a sensible number of rolls (the
 * board is played a few hundred times to find out: ./trailSim).
 */
function lintTrail(html: string, warnings: string[]): void {
  const markup = html.replace(/<script\b[\s\S]*?<\/script>/gi, '').replace(/<!--[\s\S]*?-->/g, '')
  const parsed = parseTrail(html)
  if (!parsed) {
    warnings.push('No <li class="square" data-unit> elements inside <div class="trail">: the game has no board.')
    return
  }
  const cfg = trailConfig(parsed.raw)
  const list = (n: number[]) => n.join(', ')
  const which = (test: (s: ParsedTrailSquare) => boolean) => parsed.squares.filter(test).map((s) => s.at)
  if (parsed.duplicates.length) {
    warnings.push(`Square ${list(parsed.duplicates)} is written more than once (the same data-at): only the first is played.`)
  }
  const unnumbered = which((s) => !s.numbered)
  if (unnumbered.length) {
    warnings.push(
      `Square ${list(unnumbered)} has no data-at: number every square you write, so it stays where you put it when one is added before it and reads as "Square N" without the runtime.`,
    )
  }
  if (cfg.size < 24) {
    warnings.push(`The board has ${cfg.size} squares: a game is over in a few rolls. Aim for 30 to 50 (data-squares on .trail, or the last square's data-at).`)
  } else if (cfg.size > 72) {
    warnings.push(`The board has ${cfg.size} squares: tiles get too small to read on a phone and a game runs long. Aim for 30 to 50.`)
  }
  const effect = (s: ParsedTrailSquare) => s.question || s.move !== null || s.to !== null || s.skip > 0 || s.again
  const onEnds = which((s) => (s.at === 1 || s.at === cfg.size) && effect(s))
  if (onEnds.length) {
    warnings.push(`Square ${list(onEnds)} is the start or the finish and can't have an effect: nobody lands on the first, and the game ends on the last.`)
  }
  const dead = which((s) => s.at > 1 && s.at < cfg.size && !s.question && (s.move !== null || s.to !== null) && cfg.squares[s.at]?.kind !== 'move')
  if (dead.length) warnings.push(`Square ${list(dead)} has a data-move or data-to that goes nowhere.`)
  const off = which((s) => {
    if (s.question || s.at <= 1 || s.at >= cfg.size) return false
    const to = s.to !== null ? s.to : s.move !== null ? s.at + s.move : null
    return to !== null && (to < 1 || to > cfg.size)
  })
  if (off.length) warnings.push(`Square ${list(off)} moves a player off the board (it has ${cfg.size} squares): they stop at the start or the finish instead.`)
  const chained = Object.entries(cfg.squares)
    .filter(([, sq]) => sq.kind === 'move' && cfg.squares[sq.to])
    .map(([at, sq]) => `${at} (to ${sq.kind === 'move' ? sq.to : ''})`)
  if (chained.length) {
    warnings.push(
      `Square ${chained.join(', ')} sends a player to a square with an effect of its own, which won't happen: only a square reached by the dice triggers. Move one of them so the landing square is plain.`,
    )
  }
  const playable = parsed.squares.filter((s) => cfg.squares[s.at])
  const silent = playable.filter((s) => !/<(?:h[1-6]|p)\b/i.test(s.html)).map((s) => s.at)
  if (silent.length) {
    warnings.push(`Square ${list(silent)} does something to a player and says nothing: give it a heading and a line on what happened there. The squares are where the story is told.`)
  }
  const questions = playable.filter((s) => s.question)
  const keys = (s: ParsedTrailSquare) => (s.html.match(/<li\b[^>]*\sdata-correct\b/gi) ?? []).length
  const unkeyed = questions.filter((s) => keys(s) === 0).map((s) => s.at)
  if (unkeyed.length) warnings.push(`The question on square ${list(unkeyed)} can't be marked: mark the right option <li data-correct> inside its <ol class="options">.`)
  const many = questions.filter((s) => keys(s) > 1).map((s) => s.at)
  if (many.length) warnings.push(`The question on square ${list(many)} marks several options data-correct: a trail question has one right answer.`)
  const unexplained = questions.filter((s) => !/\sclass="(?:[^"]*\s)?explain(?:\s[^"]*)?"/i.test(s.html)).map((s) => s.at)
  if (unexplained.length) warnings.push(`The question on square ${list(unexplained)} has no <div class="explain">: the explanation shown after the answer is where its part of the story is told.`)
  const spoken = questions
    .filter((s) => /<[^>]*\sclass="(?:[^"]*\s)?explain(?:\s[^"]*)?"[^>]*>/i.test(s.html) && !/<[^>]*\sclass="(?:[^"]*\s)?explain(?:\s[^"]*)?"[^>]*\sdata-no-narrate\b|<[^>]*\sdata-no-narrate\b[^>]*\sclass="(?:[^"]*\s)?explain(?:\s[^"]*)?"/i.test(s.html))
    .map((s) => s.at)
  if (spoken.length) warnings.push(`The question on square ${list(spoken)}: add data-no-narrate to its .explain, or the Listen player reads the answer out before anyone has chosen.`)
  const asked = which((s) => /\sclass="(?:[^"]*\s)?question(?:\s[^"]*)?"/i.test(s.tag) && !s.question)
  if (asked.length) warnings.push(`Square ${list(asked)} is marked as a question but has no <ol class="options">: there is nothing to answer.`)

  const kinds = Object.values(cfg.squares).map((sq) => sq.kind)
  if (kinds.length < 6) {
    warnings.push(`Only ${kinds.length} of the ${cfg.size} squares do anything: the game is dice and nothing else. Give about a third of them an effect, each a real moment of the story.`)
  } else if (!kinds.includes('question')) {
    warnings.push('No question squares (<li class="square question"> with <ol class="options">): nothing a player knows changes the race. Add three to five.')
  }
  if (!/\sclass="(?:[^"]*\s)?t-result(?:\s[^"]*)?"/i.test(markup)) {
    warnings.push('No <section class="t-result" data-unit>: write the result screen (the runtime fills .t-winner and .t-standings; you write what the journey meant, and the sources).')
  }
  if (!/\sdata-start\b/i.test(markup)) {
    warnings.push('No <button data-start> on the start screen (.t-intro): the reader has nothing to press to begin.')
  }

  // Play it: can the game be finished, and how long does it take?
  const run = simulateTrail(cfg)
  const rolls = Math.round(run.medianRolls)
  if (run.finished < 0.98) {
    warnings.push(
      `The board can stall: ${Math.round((1 - run.finished) * 100)}% of ${run.games} simulated games never reached square ${cfg.size}. Look for setbacks stacked just before the finish${cfg.exact ? ', or drop data-exact' : ''}.`,
    )
  } else if (rolls > 28) {
    warnings.push(`A simulated game takes about ${rolls} rolls a player: too long to hold a table. Shorten the board or the setbacks, or add lifts (aim for 9 to 18).`)
  } else if (rolls < 6) {
    warnings.push(`A simulated game takes about ${rolls} rolls a player: over before the story is told. Lengthen the board or shorten the lifts (aim for 9 to 18).`)
  }
}

/**
 * A quiz needs questions that can be marked (an option marked data-correct,
 * or an estimate with its data-answer), an explanation for each, and a result
 * screen whose bands cover every score.
 */
function lintQuiz(html: string, warnings: string[]): void {
  const markup = html.replace(/<script\b[\s\S]*?<\/script>/gi, '').replace(/<!--[\s\S]*?-->/g, '')
  // Each question runs from its opening tag to the next screen's (or the end of the quiz).
  const screens = markup.split(/(?=<section\b[^>]*\bdata-unit\b)/i)
  const questions = screens.filter((s) => /^<section\b[^>]*\bclass="[^"]*\bquestion\b/i.test(s))
  if (!questions.length) {
    warnings.push('No <section class="question" data-unit> elements inside <div class="quiz">: the quiz has nothing to ask.')
    return
  }
  const nth = (list: number[]) => list.map((i) => i + 1).join(', ')
  const which = (test: (q: string) => boolean) => questions.map((q, i) => (test(q) ? i : -1)).filter((i) => i >= 0)
  const estimate = (q: string) => /\bclass="[^"]*\bestimate\b[^"]*"[^>]*\bdata-answer="[^"]+"|\bdata-answer="[^"]+"[^>]*\bclass="[^"]*\bestimate\b/i.test(q)
  const unkeyed = which((q) => !estimate(q) && !/<li\b[^>]*\bdata-correct\b/i.test(q))
  if (unkeyed.length) {
    warnings.push(
      `Question ${nth(unkeyed)} can't be marked: mark the right option <li data-correct> inside <ol class="options">, or give an estimate its data-answer.`,
    )
  }
  const allRight = which((q) => {
    const options = q.match(/<li\b[^>]*>/gi) ?? []
    return !estimate(q) && options.length > 1 && options.every((li) => /\bdata-correct\b/i.test(li))
  })
  if (allRight.length) {
    warnings.push(`Question ${nth(allRight)} marks every option data-correct: any answer scores, so it tests nothing.`)
  }
  const unexplained = which((q) => !/\bclass="[^"]*\bexplain\b/i.test(q))
  if (unexplained.length) {
    warnings.push(`Question ${nth(unexplained)} has no <div class="explain">: the explanation shown after the answer is where the story is told.`)
  }
  const spoken = which((q) => /<[^>]*\bclass="[^"]*\bexplain\b[^>]*>/i.test(q) && !/<[^>]*\bclass="[^"]*\bexplain\b[^"]*"[^>]*\bdata-no-narrate\b|<[^>]*\bdata-no-narrate\b[^>]*\bclass="[^"]*\bexplain\b/i.test(q))
  if (spoken.length) {
    warnings.push(`Question ${nth(spoken)}: add data-no-narrate to its .explain, or the Listen player reads the answer out before the reader has chosen.`)
  }
  if (!/\bclass="[^"]*\bq-result\b/i.test(markup)) {
    warnings.push('No <section class="q-result" data-unit>: write the result screen (a .q-score for the runtime to fill and a .band per score range).')
  } else {
    const mins = [...markup.matchAll(/<[^>]*\bclass="[^"]*\bband\b[^"]*"[^>]*>/gi)].map((m) => /\bdata-min="([^"]*)"/i.exec(m[0])?.[1])
    if (!mins.length) {
      warnings.push('The result has no .band elements: add 3 or 4 <div class="band" data-min="…"> verdicts, so the score says how well the reader knows the topic.')
    } else if (!mins.some((m) => m !== undefined && Number(m) === 0)) {
      warnings.push('No .band with data-min="0": a low score would show no verdict at all.')
    }
  }
  if (!/\bdata-start\b/i.test(markup)) {
    warnings.push('No <button data-start> on the start screen (.q-intro): the reader has nothing to press to begin.')
  }
}

/** A collage is made of pieces: torn paper on the board, and a stamp on each claim. */
function lintCollage(html: string, warnings: string[]): void {
  if (!/\bclass="[^"]*\bpiece\b/i.test(html) || !/\bclass="[^"]*\bpaper\b/i.test(html)) {
    warnings.push('No .piece / .paper elements: a collage is torn-paper pieces on the board (the brief\'s "The paper kit"), not a plain page with the kraft background.')
  }
  if (!/\bclass="[^"]*\bstamp\b/i.test(html)) {
    warnings.push('No .stamp elements: stamp each scene\'s claim documented, contested or inferred, so the reader can see how firm it is.')
  }
}

/** A recap needs the replay (with a race's session key) and cues to drive it. */
function lintRecap(html: string, warnings: string[]): void {
  const replay = /<div\b[^>]*\bclass="[^"]*\breplay\b[^"]*"[^>]*>/i.exec(html)?.[0]
  if (!replay) {
    warnings.push('No <div class="replay" data-session="…">: a recap frames the race replay beside its chapters.')
  } else {
    const session = /\bdata-session="([^"]*)"/i.exec(replay)?.[1] ?? ''
    if (!/^\d{4}_[a-z0-9_]+_(R|S)$/.test(session)) {
      warnings.push(
        session
          ? `data-session="${session}" isn't a race's session key (like 2024_austrian_grand_prix_R); copy it from "Replay moments" in the race context, or the replay plays another race or the demo.`
          : 'The replay has no data-session: copy the race\'s session key from "Replay moments" in the race context, or the replay plays the demo race.',
      )
    }
  }
  if (!/\bclass="[^"]*\bchapter\b/i.test(html)) {
    warnings.push('No <section class="chapter" data-unit> elements inside <div class="chapters">: the runtime has nothing to scroll the replay through.')
  }
  if (!/\bdata-(lap|at)="/i.test(html)) {
    warnings.push('No cues: give each chapter (and the beats inside it) a data-lap or data-at, or the replay never moves.')
  }
}

const MEDIA_TAG = /<(?:img|picture|video)\b/i

/**
 * Media checks (the brief's "Photography and media"): the page has at least
 * one photo or video figure, every <img> has alt text, and every figure that
 * holds a photo or video has a caption for its credit. Charts drawn in SVG
 * aren't media, so a <figure> without an <img>/<picture>/<video> is skipped.
 * The alt and caption checks read the static markup only; the presence check
 * also counts figures a script writes.
 */
function lintMedia(html: string, warnings: string[]): void {
  const figures = (src: string) => [...src.matchAll(/<figure\b[^>]*>([\s\S]*?)<\/figure>/gi)].map((m) => m[1] ?? '')
  if (!figures(html).some((f) => MEDIA_TAG.test(f))) {
    warnings.push(
      'No photographs or video: the page has no <figure> holding an <img>, <picture> or <video>. ' +
        'Add a hero image and real photos where the story has places, people or objects (the brief\'s "Photography and media").',
    )
  }
  const markup = html.replace(/<script\b[\s\S]*?<\/script>/gi, '').replace(/<!--[\s\S]*?-->/g, '')
  const noAlt = (markup.match(/<img\b[^>]*>/gi) ?? []).filter((tag) => !('alt' in parseAttrs(tag))).length
  if (noAlt) {
    warnings.push(`${noAlt} <img> without an alt attribute. Describe what each image shows (alt="" only for a purely decorative one).`)
  }
  const uncredited = figures(markup).filter((f) => MEDIA_TAG.test(f) && !/<figcaption\b/i.test(f)).length
  if (uncredited) {
    warnings.push(
      `${uncredited} photo or video figure${uncredited === 1 ? ' has' : 's have'} no <figcaption>. ` +
        'Credit each one there: author, source and licence, or "Illustration: AI-generated".',
    )
  }
}

/**
 * Links that stop working after a while: signed, time-limited URLs (S3, GCS,
 * Azure SAS, CloudFront, Akamai tokens, Supabase signed objects) and the
 * private render CDNs of image generators. A story that links one works on the
 * day it's published and breaks days later (the Milton Friedman story's
 * Freepik renders, `pikaso.cdnpk.net/private/…?token=exp=…`, did). Each is
 * paired with why it expires.
 */
const EXPIRING_URL_RULES: { test: (u: URL) => boolean; why: string }[] = [
  { test: (u) => /(^|\.)cdnpk\.net$/i.test(u.hostname) && u.pathname.startsWith('/private/'), why: 'a private Freepik/Magnific render link' },
  { test: (u) => /(^|\.)replicate\.delivery$/i.test(u.hostname), why: 'a Replicate output link (deleted after an hour)' },
  { test: (u) => /^oaidalleapi/i.test(u.hostname), why: 'an OpenAI image link' },
  { test: (u) => /(?:^|[?&~])(?:token=)?exp=\d{9,}/i.test(u.search), why: 'an expiring token (exp=)' },
  { test: (u) => has(u, 'x-amz-signature', 'x-amz-expires', 'x-amz-credential'), why: 'a presigned S3 link' },
  { test: (u) => has(u, 'x-goog-signature', 'x-goog-expires', 'x-goog-credential'), why: 'a signed Google Cloud Storage link' },
  { test: (u) => has(u, 'sig') && has(u, 'se'), why: 'an Azure SAS link' },
  { test: (u) => has(u, 'signature') && has(u, 'expires', 'key-pair-id', 'googleaccessid'), why: 'a signed link' },
  { test: (u) => has(u, 'ex') && has(u, 'hm'), why: 'an expiring Discord attachment link' },
  { test: (u) => u.pathname.includes('/storage/v1/object/sign/'), why: 'a signed Supabase Storage link' },
]

/** True when the URL's query has any of these parameters (case-insensitive). */
function has(u: URL, ...names: string[]): boolean {
  for (const key of u.searchParams.keys()) if (names.includes(key.toLowerCase())) return true
  return false
}

/** Why this URL will stop working, or null when it's a lasting link. */
export function expiringUrlReason(raw: string): string | null {
  let u: URL
  try {
    u = new URL(raw.replace(/&amp;/gi, '&').replace(/&#0*38;/g, '&'))
  } catch {
    return null
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null
  return EXPIRING_URL_RULES.find((r) => r.test(u))?.why ?? null
}

/**
 * Every expiring URL in the document, scripts and CSS included (a page that
 * sets an <img> src from JS breaks the same way), with why it expires.
 */
export function findExpiringUrls(html: string): { url: string; why: string }[] {
  const out = new Map<string, string>()
  for (const m of html.matchAll(/https?:\/\/[^\s"'<>()\\`]+/gi)) {
    const url = m[0].replace(/[.,;]+$/, '')
    if (out.has(url)) continue
    const why = expiringUrlReason(url)
    if (why) out.set(url, why)
  }
  return [...out].map(([url, why]) => ({ url, why }))
}

/** Expiring links are an error: the story would break on its own a few days later. */
function lintExpiringUrls(html: string, errors: string[]): void {
  const found = findExpiringUrls(html)
  if (!found.length) return
  const shown = found
    .slice(0, 3)
    .map(({ url, why }) => `${url.length > 100 ? `${url.slice(0, 100)}…` : url} (${why})`)
    .join('; ')
  errors.push(
    `${found.length} link${found.length === 1 ? ' expires' : 's expire'} and will break the page within days: ${shown}` +
      `${found.length > 3 ? `; …and ${found.length - 3} more` : ''}. ` +
      'Host each file on the story-assets bucket through the assets endpoint (POST /api/html-stories/assets?slug=<slug>, ' +
      'with { fromUrl } for a file you already have or { generate } for a new AI illustration) and link the URL it returns.',
  )
}

/**
 * Aura scenes (aura.promad.design) are chosen per story after the HTML is
 * written, not by the agent: the slug lives in html_stories.aura and is laid
 * behind the page when it's served (./branding) and on its listing card.
 */
export const MAX_AURA_SLUG_LENGTH = 200

/**
 * An aura scene slug from what an editor pastes: the bare slug, or any
 * aura.promad.design URL that names it (`/scenes/<slug>`, `/embed/<slug>`).
 * Null when it isn't one.
 */
export function parseAuraSlug(input: string): string | null {
  let s = input.trim()
  const url = s.match(/^https?:\/\/[^/]+\/(?:scenes|embed|s)\/([^/?#]+)/i)
  if (url) {
    try {
      s = decodeURIComponent(url[1] ?? '')
    } catch {
      return null
    }
  }
  s = s.toLowerCase()
  return s.length <= MAX_AURA_SLUG_LENGTH && SAFE_SLUG.test(s) ? s : null
}

/** A travel story must name its trip, and live under the trip's slug: it is the page's password gate. */
function lintTrip(html: string, slug: string | undefined, errors: string[]): void {
  const trip = extractTripMeta(html)
  if (!trip) {
    errors.push(
      `Missing <meta name="${TRIP_META_NAME}" content="<trip slug>">. A travel story is served only to people ` +
        "with its trip's password, so it must say which trip it belongs to.",
    )
    return
  }
  if (slug && !isTripStorySlug(slug, trip)) {
    errors.push(`A story for the trip "${trip}" must have the slug "${trip}" or start with "${trip}-" (got "${slug}").`)
  }
}

export interface HtmlLint {
  /** Problems that make the page unpublishable. */
  errors: string[]
  /** Things that will probably look broken once hosted; the page still saves. */
  warnings: string[]
}

export interface LintOptions {
  /** The hosting app; travel stories must name their trip (see TRIP_META_NAME). */
  app?: HtmlStoryApp
  /** The slug it will be saved under, checked against the trip's on travel. */
  slug?: string
}

/**
 * Checks an agent-posted document against the hosting contract in the brief.
 * Errors block the save; warnings are returned to the poster so it can fix
 * them in its next version.
 */
export function lintHtml(html: string, { app, slug }: LintOptions = {}): HtmlLint {
  const errors: string[] = []
  const warnings: string[] = []

  if (!html.trim()) {
    errors.push('HTML is empty.')
    return { errors, warnings }
  }
  const bytes = new TextEncoder().encode(html).length
  if (bytes > MAX_HTML_BYTES) {
    errors.push(
      `HTML is ${(bytes / 1024 / 1024).toFixed(1)} MB; the limit is ${MAX_HTML_BYTES / 1024 / 1024} MB. ` +
        'Host large images elsewhere and reference them by https URL instead of inlining them.',
    )
  }
  if (!/<html\b/i.test(html) || !/<body\b/i.test(html)) {
    errors.push('Post a complete document (<!doctype html><html>…<body>…</body></html>), not a fragment.')
  }

  if (!/^\s*(?:<!--[\s\S]*?-->\s*)*<!doctype html/i.test(html)) {
    warnings.push('Missing <!doctype html> as the first line; the page will render in quirks mode.')
  }
  if (!/<meta\b[^>]*name\s*=\s*["']?viewport/i.test(html)) {
    warnings.push('Missing <meta name="viewport" content="width=device-width, initial-scale=1">; phones will render a zoomed-out desktop page.')
  }
  const meta = extractHtmlMeta(html)
  if (!meta.title) warnings.push('Missing <title>; the story will be listed under its slug.')
  if (!meta.description) warnings.push('Missing <meta name="description">; link previews will have no summary.')
  if (!meta.ogImageUrl) warnings.push('Missing <meta property="og:image">; listing cards will have no cover image (link previews use the card made from the page on publish).')
  lintFormat(html, metaTags(html), warnings)
  if (!extractThemeMeta(html)) {
    warnings.push(
      `Missing or incomplete <meta name="${THEME_META_NAME}">; the vizmaya header and footer won't match the page's colours. ` +
        `It needs hex values for ${REQUIRED_THEME_SLOTS.join(', ')}.`,
    )
  }

  const relative = new Set<string>()
  const attrRe = /\b(?:src|href|poster)\s*=\s*["']([^"']+)["']/gi
  let m: RegExpExecArray | null
  while ((m = attrRe.exec(html))) {
    const url = (m[1] ?? '').trim()
    // Root-relative paths resolve against vizmaya.fyi, which is deliberate
    // (e.g. a link back to the home page), so only bare relative paths warn.
    if (/^(?:https?:|data:|blob:|mailto:|tel:|#|javascript:|\/)/i.test(url)) continue
    if (/^\{\{|\$\{/.test(url)) continue // templating left for runtime JS
    relative.add(url)
  }
  for (const url of [...relative].slice(0, 5)) {
    warnings.push(`"${url}" is a relative or local path and won't resolve once hosted. Inline it or use an absolute https URL.`)
  }
  if (relative.size > 5) warnings.push(`…and ${relative.size - 5} more relative paths.`)

  lintMedia(html, warnings)
  lintExpiringUrls(html, errors)
  if (app === 'travel') lintTrip(html, slug, errors)

  // Coarse on purpose: any try/catch in the document is taken as the guard.
  if (/\b(?:localStorage|sessionStorage|indexedDB)\b/.test(html) && !/\bcatch\b/.test(html)) {
    warnings.push(
      'The page uses browser storage. Stories are served in a sandbox where storage access throws; ' +
        'wrap it in try/catch so the page still works without it.',
    )
  }
  if (/\bdocument\.cookie\b/.test(html)) {
    warnings.push('The page reads or writes cookies; stories are sandboxed and have no cookie access.')
  }

  return { errors, warnings }
}

/**
 * A mystery needs a deck that can be guessed: cards with a name and a number
 * for every stat, numbers that tell the cards apart, a start and a result.
 * Then the deck is played a few hundred times (./mysterySim) to see that the
 * clues get the cards named.
 */
function lintMystery(html: string, warnings: string[]): void {
  const markup = html.replace(/<script\b[\s\S]*?<\/script>/gi, '').replace(/<!--[\s\S]*?-->/g, '')
  const parsed = parseMystery(html)
  if (!parsed) {
    warnings.push('No <li class="card" data-unit> elements inside <div class="mystery">: the game has no deck.')
    return
  }
  const { stats, cards } = parsed
  const cfg = mysteryConfig(parsed.raw)
  const names = (list: { name: string }[]) => {
    const shown = list.slice(0, 6).map((c) => c.name)
    return shown.join(', ') + (list.length > shown.length ? ` and ${list.length - shown.length} more` : '')
  }
  const pct = (n: number) => `${Math.round(n * 100)}%`
  if (!/\sclass="(?:[^"]*\s)?m-result(?:\s[^"]*)?"/i.test(markup)) {
    warnings.push('No <section class="m-result" data-unit>: write the result screen (the runtime fills .m-winner, .m-standings and .m-recap; you write what the cards showed, and the sources).')
  }
  if (!/\sdata-start\b/i.test(markup)) {
    warnings.push('No <button data-start> on the start screen (.m-intro): the reader has nothing to press to begin.')
  }
  if (!stats.length) {
    warnings.push('The cards have no numbers: give each card a <dl class="c-stats"> of <dt>Label</dt><dd data-stat="key" data-value="12.5">12.5 km</dd>, the same stats on every card. Its numbers are its first clues.')
    return
  }
  if (!parsed.legend) {
    warnings.push('No <ul class="d-stats"> naming the stats: list each as <li data-stat="key"><b>Label</b> what it measures</li> (data-low where the lowest ranks first), so players know what a clue means.')
  }
  if (stats.length < 3) {
    warnings.push(`The cards have ${stats.length === 1 ? 'one number' : `${stats.length} numbers`}: too few clues to close in on a card. Give every card 4 to 6.`)
  } else if (stats.length > 7) {
    warnings.push(`The cards have ${stats.length} numbers: a card takes too many clues to name. Keep the 4 to 6 that tell the cards apart.`)
  }
  if (cards.length < 12) {
    warnings.push(`The deck has ${cards.length} cards: the line-up is short enough to guess at random. Aim for 16 to 32.`)
  } else if (cards.length > 40) {
    warnings.push(`The deck has ${cards.length} cards: the line-up no longer fits a phone's screen. Aim for 16 to 32.`)
  }
  const unnamed = cards.filter((c) => !c.named)
  if (unnamed.length) warnings.push(`${unnamed.length === 1 ? 'A card has' : `${unnamed.length} cards have`} no heading (${names(unnamed)}): a card's name is its <h3>, and the line-up shows it.`)
  const seen = new Map<string, number>()
  for (const c of cards) if (c.named) seen.set(c.name.toLowerCase(), (seen.get(c.name.toLowerCase()) ?? 0) + 1)
  const twice = cards.filter((c) => c.named && seen.get(c.name.toLowerCase())! > 1)
  if (twice.length) warnings.push(`Two cards share a name (${[...new Set(twice.map((c) => c.name))].join(', ')}): nobody can tell them apart in the line-up.`)
  for (const s of stats) {
    const missing = cards.filter((c) => !(s.key in c.values))
    const blank = cards.filter((c) => s.key in c.values && c.values[s.key] === null)
    if (missing.length) warnings.push(`${names(missing)} ${missing.length === 1 ? 'has' : 'have'} no ${s.label} (<dd data-stat="${s.key}">): ${missing.length === 1 ? 'it gives' : 'they give'} one clue fewer. Give every card every stat.`)
    if (blank.length) warnings.push(`${s.label} on ${names(blank)} isn't a number: put the figure in data-value (<dd data-stat="${s.key}" data-value="12.5">12.5 km</dd>).`)
  }
  const twins = mysteryTwins(cfg)
  if (twins.length) {
    const pairs = twins.slice(0, 4).map(([a, b]) => `${cards[a]!.name} and ${cards[b]!.name}`)
    warnings.push(`${pairs.join('; ')} have the same number on every stat: no clue tells them apart. Add a stat they differ on, or a written clue (<ol class="c-clues">) to each.`)
  }
  const unwritten = cards.filter((_, i) => !parsed.raw.clues[i])
  if (unwritten.length > cards.length / 2) {
    warnings.push(`${unwritten.length} of the ${cards.length} cards have no written clues (${names(unwritten)}): give each an <ol class="c-clues"> of two or three lines, the vaguest first. They come out after the numbers, and they are where the story is told.`)
  }
  if (cards.length < 4) return

  // Play it, two players of middling memory (whatever the page's data-bot): do the cards get named?
  const run = simulateMystery({ ...cfg, spread: Math.round((0.4 * cards.length) / 3) })
  if (run.unsolved > 0.25) {
    warnings.push(`${pct(run.unsolved)} of the cards drawn in ${run.games} simulated games were never named: the clues don't single them out. Add a stat the cards differ on, or sharper written clues.`)
  }
  const lost = cards.filter((_, i) => (run.draws[i] ?? 0) >= 20 && (run.missed[i] ?? 0) >= 0.6)
  if (lost.length) {
    warnings.push(`${names(lost)} ${lost.length === 1 ? 'is' : 'are'} rarely named when drawn (simulated games): ${lost.length === 1 ? 'its numbers sit' : 'their numbers sit'} among too many others. Give ${lost.length === 1 ? 'it' : 'each'} a written clue only ${lost.length === 1 ? 'it' : 'that card'} fits.`)
  }
}
