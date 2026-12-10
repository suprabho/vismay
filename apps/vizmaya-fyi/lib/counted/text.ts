/**
 * Text measures for /counted: a story's readable text and word count, and the
 * title measures the story's "The title" scene counted. Pure: no DOM, no I/O.
 */

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“',
}

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : ' '
    }
    return ENTITIES[e.toLowerCase()] ?? m
  })
}

/**
 * The text a reader reads on an HTML story: the body without scripts,
 * styles, SVG, templates and the head, tags turned into spaces, block ends
 * into line breaks.
 */
export function htmlToText(html: string): string {
  const body = /<body[^>]*>([\s\S]*)<\/body>/i.exec(html)?.[1] ?? html
  return decodeEntities(
    body
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<(script|style|noscript|svg|template|canvas|head)\b[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<\/(p|div|section|article|h[1-6]|li|figcaption|blockquote|tr|br)>/gi, '\n')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/[ \t\f\v\r]+/g, ' ')
    .replace(/\n\s*/g, '\n')
    .trim()
}

/** The prose of a viz-engine story: its markdown without frontmatter, code and markup. */
export function markdownToText(markdown: string): string {
  return markdown
    .replace(/^---\n[\s\S]*?\n---\n?/, '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/[*_`>|]/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .trim()
}

/** Words: runs between whitespace that hold a letter or a digit. */
export function countWords(text: string): number {
  let n = 0
  for (const token of text.split(/\s+/)) if (/[\p{L}\p{N}]/u.test(token)) n++
  return n
}

export interface TitleMeasures {
  /** Anything between spaces, as the story counted. */
  words: number
  colon: boolean
  number: boolean
  question: boolean
  /** Two sentences or more: an end mark followed by more words. */
  sentences: boolean
}

export function measureTitle(title: string): TitleMeasures {
  const t = title.trim()
  return {
    words: t ? t.split(/\s+/).length : 0,
    colon: t.includes(':'),
    number: /\d/.test(t),
    question: t.endsWith('?'),
    sentences: /[.?!]["”’)]?\s+\S/.test(t),
  }
}
