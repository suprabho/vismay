import { DESK } from '@vismay/randomizer/datasets'

/**
 * The vocabularies /counted classifies stories into, and the figures the
 * 27 October 2026 story published, which the dashboard compares against.
 *
 * Server only in practice: DESK pulls in the randomizer datasets, which have
 * no place in a client bundle. Client components get labels as props.
 */

/** Where the desk's own accounting started from: vizmaya.fyi/s/<STORY_SLUG>. */
export const STORY_SLUG = 'vizmaya-s-first-100-stories-the-map-the-lens-the-sentence'

/**
 * The story's figures as published on 27 October 2026 (102 stories). Shown
 * beside today's so the page says what moved; they are the story's own hand
 * classification, so the first daily numbers can differ from them a little
 * even for the same 102 stories.
 */
export const BASELINE = {
  date: '2026-10-27',
  stories: 102,
  engine: 41,
  agents: 61,
  countries: 69,
  neitherUsNorIndia: 36,
  us: 42,
  india: 29,
  hormuz: 7,
  wordsEngine: 1354,
  wordsAgents: 1560,
  industriesUnwritten: 8,
  concealment: 23,
  deskStories: 71,
  titleWordsEngine: 4,
  titleWordsAgents: 10,
} as const

export interface Strand {
  id: string
  label: string
  /** What the classifier is told the strand is, for stories with no spin. */
  hint: string
}

/**
 * The strands: one per vizmaya randomizer (a story with a spin takes its
 * randomizer's), then the three the story counted without one.
 */
export const STRANDS: Strand[] = [
  { id: 'desk', label: 'Desk', hint: 'Editorial analysis of an industry, market, company, policy or economy, usually with charts (the Vizmaya Desk).' },
  { id: 'atlas', label: 'Atlas', hint: 'A country or place read through a cultural thread: kinship, festivals, migration, borderlands, land use (Atlas).' },
  { id: 'epics', label: 'Epics', hint: 'An epic or sacred text and the real places it names: the Ramayana, the Mahabharata, the Odyssey, the Aeneid (Epics).' },
  { id: 'ledger', label: 'Ledger', hint: 'A past financial crime researched as an autopsy (Ledger).' },
  { id: 'ocw', label: 'OCW', hint: 'A study note built from one MIT OpenCourseWare resource (OCW Desk).' },
  { id: 'landmark', label: 'Landmark', hint: 'A piece of prize-winning research or a laureate: Nobel and other prizes (Landmark Desk).' },
  { id: 'hundred', label: 'The 100', hint: "A person from Michael Hart's ranking of the most influential people in history (The 100 Desk)." },
  { id: 'evidence', label: 'Evidence', hint: "A study on social media's effects on people and society (Evidence Desk)." },
  { id: 'frontier', label: 'Frontier', hint: 'An explainer of one recent AI or computing research paper, usually from arXiv (Frontier Desk).' },
  { id: 'curious', label: 'Curious', hint: 'A claim check of one curious fact or anecdote: is it true, where did it come from (Curious Desk).' },
  { id: 'essay', label: 'Founder essays', hint: "A first-person or opinion essay by the studio's founder on startups, work, judgment or ideas." },
  { id: 'studio', label: 'Studio', hint: "About vizmaya itself: the studio, its method, its own stories." },
  { id: 'other', label: 'Other', hint: 'None of the above.' },
]

export const STRAND_IDS = STRANDS.map((s) => s.id) as [string, ...string[]]

/** Randomizers whose spins are vizmaya stories map straight to a strand. */
export const SPIN_STRANDS = new Set(['desk', 'atlas', 'epics', 'ledger', 'ocw', 'landmark', 'hundred', 'evidence', 'frontier', 'curious'])

function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

export interface Lens {
  id: string
  label: string
  description: string
}

/** The desk's five lenses (the Desk randomizer's lens reel). */
export const LENSES: Lens[] = DESK.lenses.map((l) => ({ id: slugify(l.name), label: l.name, description: l.description }))
export const LENS_IDS = LENSES.map((l) => l.id) as [string, ...string[]]
export const LENS_BY_LABEL = new Map(LENSES.map((l) => [l.label.toLowerCase(), l.id]))

export interface Industry {
  id: string
  label: string
}

/** The desk's 29 industries (the Desk randomizer's industry reel). */
export const INDUSTRIES: Industry[] = DESK.industries.map((i) => ({ id: i.id, label: i.name }))
export const INDUSTRY_IDS = INDUSTRIES.map((i) => i.id) as [string, ...string[]]
export const INDUSTRY_BY_LABEL = new Map(INDUSTRIES.map((i) => [i.label.toLowerCase(), i.id]))

export interface Shape {
  id: string
  label: string
  hint: string
}

/** The three ways the desk writes "A says X. The record says Y." */
export const SHAPES: Shape[] = [
  {
    id: 'who-decides',
    label: 'Who pays, decides, owns, controls',
    hint: 'The argument is about who pays, who decides, who owns or who controls something.',
  },
  {
    id: 'sources-disagree',
    label: 'Two official sources disagree',
    hint: 'The argument is built on two official or authoritative sources that disagree: the press release against the paper, the front page against the footnote, two trackers, two states.',
  },
  {
    id: 'record-omits',
    label: 'What the record leaves out',
    hint: 'The argument is about what a filing, census, map, list or official record leaves out.',
  },
]
export const SHAPE_IDS = SHAPES.map((s) => s.id)

/** ISO codes the story singled out. */
export const US = 'US'
export const INDIA = 'IN'
