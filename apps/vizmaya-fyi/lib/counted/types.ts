/** One counted_stories row (migration 111), as the dashboard reads it. Client-safe. */
export interface CountedStory {
  slug: string
  kind: 'html' | 'engine'
  title: string
  description: string | null
  href: string
  publishedAt: string
  format: string
  category: string | null
  words: number
  sourceVersion: string
  spinId: string | null
  strand: string | null
  lens: string | null
  industry: string | null
  countries: string[]
  primaryCountry: string | null
  startYear: number | null
  shape: string | null
  subjects: string[]
  classifiedBy: string | null
  classifiedAt: string | null
  classifyError: string | null
}

/** The fields the classifier writes. */
export type Classification = Pick<
  CountedStory,
  'strand' | 'lens' | 'industry' | 'countries' | 'primaryCountry' | 'startYear' | 'shape' | 'subjects' | 'classifiedBy'
>
