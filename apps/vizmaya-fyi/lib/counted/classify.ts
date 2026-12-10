import { generateText } from '@vismay/ai-gateway'
import { z } from 'zod'
import { COUNTRY_BY_ISO2 } from './countries'
import type { CorpusItem } from './collect'
import {
  INDUSTRIES,
  INDUSTRY_BY_LABEL,
  INDUSTRY_IDS,
  LENS_BY_LABEL,
  LENSES,
  LENS_IDS,
  SHAPES,
  SPIN_STRANDS,
  STRANDS,
  STRAND_IDS,
} from './taxonomy'
import type { Classification } from './types'

/**
 * Classify one story the way the 27 October story did by hand: strand, lens,
 * industry, countries, start year, sentence shape and recurring subjects.
 * One structured call through @vismay/ai-gateway per story; the spin's reels
 * override the model wherever the story has a spin. Server only.
 */

/** `text.sonnet`: the gateway README's tier for judgment-heavy extraction. Override with COUNTED_MODEL. */
export const COUNTED_MODEL = process.env.COUNTED_MODEL || 'text.sonnet'

/** Well above any story so far (the longest is about 20,000 characters); the prompt says so if a story is cut. */
const MAX_TEXT_CHARS = 120_000

const NONE = 'none'

const Schema = z.object({
  strand: z.enum(STRAND_IDS),
  lens: z.enum([NONE, ...LENS_IDS]),
  industry: z.enum([NONE, ...INDUSTRY_IDS]),
  countries: z.array(z.string()),
  primary_country: z.string(),
  start_year: z.number().int(),
  shape: z.enum([NONE, ...SHAPES.map((s) => s.id)]),
  subjects: z.array(z.string()),
})

const SYSTEM = `You classify stories published on vizmaya.fyi, a data-journalism studio, for its public dashboard of what the desk has written. Answer from the story's own text. Be consistent: the same kind of story gets the same answer every time.

Fields:

strand: which strand of the desk the story belongs to. One of:
${STRANDS.map((s) => `- ${s.id}: ${s.hint}`).join('\n')}

lens: only for desk stories, the one lens the story reads its subject through; "none" for every other strand.
${LENSES.map((l) => `- ${l.id}: ${l.description}`).join('\n')}

industry: only for desk stories, the one industry from the desk's list the story is mainly about; "none" for every other strand, and for a desk story that fits none.
${INDUSTRIES.map((i) => `- ${i.id}: ${i.label}`).join('\n')}

countries: ISO 3166-1 alpha-2 codes (uppercase) of every country the story materially covers: a place the argument is about, where its events happen or whose data it reads. Not a country named only in passing. Use PS for Palestine, TW for Taiwan, XK for Kosovo, VA for Vatican City. Empty when the story is about no particular place.

primary_country: the one country the story is most about, as an ISO alpha-2 code, or "" when it is global or about several countries equally.

start_year: the earliest year the story's argument leans on: a census, a founding, a poem's composition, a lab date, the first figure in its data. An integer; negative for BCE (500 BCE is -500). For a story about this week's news that cites nothing older, the current year.

shape: whether the story's central argument takes one of these shapes, judged from the title, the dek and how the argument is built; "none" when it takes none. Pick at most one.
${SHAPES.map((s) => `- ${s.id}: ${s.hint}`).join('\n')}

subjects: up to 4 recurring subjects the story is about, written as short proper names or plural nouns ("Strait of Hormuz", "IPOs", "China", "Ramayana", "Private credit"). Prefer a name from the existing list you are given when it fits, so stories on one subject share one name. A subject is a thing a reader could follow across stories, not a theme word like "economy".`

function spinLines(item: CorpusItem): string[] {
  if (!item.spin) return ['Randomizer spin: none (the strand is your call).']
  const reels = Object.entries(item.spin.reels)
    .map(([k, v]) => `${k}: ${v}`)
    .join('; ')
  const lines = [`Randomizer spin: the story was written from a ${item.spin.randomizer} spin (${reels}).`]
  if (SPIN_STRANDS.has(item.spin.randomizer)) lines.push(`So its strand is ${item.spin.randomizer}.`)
  if (item.spin.iso) lines.push(`The spin drew the country ${item.spin.iso}.`)
  return lines
}

function buildPrompt(item: CorpusItem, text: string, vocabulary: string[]): string {
  const cut = text.length > MAX_TEXT_CHARS
  return [
    `Title: ${item.title}`,
    `Dek: ${item.description ?? '(none)'}`,
    `Published: ${item.publishedAt.slice(0, 10)}`,
    `Format: ${item.format === 'engine' ? 'scrolling story built in the viz engine' : item.format}`,
    ...spinLines(item),
    '',
    `Existing subjects (reuse a name when it fits): ${vocabulary.length ? vocabulary.join(', ') : '(none yet)'}`,
    '',
    cut ? `Story text (the first ${MAX_TEXT_CHARS.toLocaleString('en-US')} characters of ${text.length.toLocaleString('en-US')}):` : 'Story text:',
    cut ? text.slice(0, MAX_TEXT_CHARS) : text,
  ].join('\n')
}

function cleanIso(code: string): string | null {
  const c = code.trim().toUpperCase()
  return COUNTRY_BY_ISO2.has(c) ? c : null
}

/** Trim, collapse spaces, drop empties and case-insensitive duplicates, at most 4. */
function cleanSubjects(subjects: string[], vocabulary: string[]): string[] {
  const known = new Map(vocabulary.map((v) => [v.toLowerCase(), v]))
  const out: string[] = []
  for (const s of subjects) {
    const t = s.replace(/\s+/g, ' ').trim().slice(0, 60)
    if (!t) continue
    const name = known.get(t.toLowerCase()) ?? t
    if (!out.some((o) => o.toLowerCase() === name.toLowerCase())) out.push(name)
    if (out.length === 4) break
  }
  return out
}

export async function classifyStory(item: CorpusItem, text: string, vocabulary: string[]): Promise<Classification> {
  const { result, modelUsed } = await generateText({
    model: COUNTED_MODEL,
    system: SYSTEM,
    prompt: buildPrompt(item, text, vocabulary),
    schema: Schema,
    maxOutputTokens: 1500,
    metadata: { 'x-feature': 'counted-classify' },
  })

  // The spin is the record where it has one.
  const spin = item.spin
  const strand = spin && SPIN_STRANDS.has(spin.randomizer) ? spin.randomizer : result.strand
  const isDesk = strand === 'desk'
  const spinLens = spin?.reels.lens ? LENS_BY_LABEL.get(spin.reels.lens.toLowerCase()) : undefined
  const spinIndustry = spin?.reels.industry ? INDUSTRY_BY_LABEL.get(spin.reels.industry.toLowerCase()) : undefined
  const lens = isDesk ? (spinLens ?? (result.lens === NONE ? null : result.lens)) : null
  const industry = isDesk ? (spinIndustry ?? (result.industry === NONE ? null : result.industry)) : null

  const countries = [...new Set(result.countries.map(cleanIso).filter((c): c is string => !!c))]
  let primary = result.primary_country ? cleanIso(result.primary_country) : null
  const spinIso = spin?.iso ? cleanIso(spin.iso) : null
  if (spinIso) primary = spinIso
  if (primary && !countries.includes(primary)) countries.unshift(primary)

  const thisYear = new Date().getUTCFullYear()
  const startYear = Math.max(-100_000, Math.min(thisYear, result.start_year))

  return {
    strand,
    lens,
    industry,
    countries,
    primaryCountry: primary,
    startYear,
    shape: result.shape === NONE ? null : result.shape,
    subjects: cleanSubjects(result.subjects, vocabulary),
    classifiedBy: `${spin ? 'spin+' : ''}model:${modelUsed}`,
  }
}
