import { classifyStory } from './classify'
import { loadCorpus, type CorpusItem } from './collect'
import {
  deleteCountedStories,
  listCountedStories,
  saveClassification,
  saveClassifyError,
  updateCountedListing,
  upsertCountedBase,
} from './store'
import { countWords } from './text'
import type { CountedStory } from './types'

/**
 * The daily sync behind /counted: bring counted_stories in line with what
 * vizmaya has published, then classify what is unclassified, newest first,
 * within a budget. Called by the cron route and the CLI. Server only.
 */

export interface SyncOptions {
  /** Most stories to classify in this run (a cron run has a time limit; the CLI can go higher). */
  limit?: number
  /** Stop starting classifications after this many ms (the cron's function timeout). */
  deadlineMs?: number
  /** Re-classify every story, not just new and changed ones. */
  force?: boolean
  /** Read and report; write nothing, call no model. */
  dryRun?: boolean
  concurrency?: number
  log?: (line: string) => void
}

export interface SyncReport {
  corpus: number
  added: string[]
  changed: string[]
  relisted: number
  removed: string[]
  classified: string[]
  failed: { slug: string; error: string }[]
  /** Still unclassified after this run (the next run picks them up). */
  pending: number
  dryRun: boolean
  ms: number
}

function listingChanged(row: CountedStory, item: CorpusItem): boolean {
  return (
    row.title !== item.title ||
    row.description !== item.description ||
    new Date(row.publishedAt).getTime() !== new Date(item.publishedAt).getTime() ||
    row.format !== item.format ||
    row.category !== item.category
  )
}

/** The subjects already in use, most used first: the classifier reuses their names. */
function subjectVocabulary(rows: Iterable<CountedStory>, max = 80): string[] {
  const counts = new Map<string, number>()
  for (const r of rows) for (const s of r.subjects) counts.set(s, (counts.get(s) ?? 0) + 1)
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, max)
    .map(([s]) => s)
}

export async function runCountedSync(opts: SyncOptions = {}): Promise<SyncReport> {
  const started = Date.now()
  const log = opts.log ?? ((line: string) => console.log(`[counted] ${line}`))
  const limit = opts.limit ?? 40
  const concurrency = opts.concurrency ?? 4
  const dryRun = !!opts.dryRun

  const [corpus, existing] = await Promise.all([loadCorpus(), listCountedStories()])
  const rows = new Map(existing.map((r) => [r.slug, r]))
  log(`corpus ${corpus.length} stories, ${existing.length} rows`)

  const report: SyncReport = {
    corpus: corpus.length,
    added: [],
    changed: [],
    relisted: 0,
    removed: [],
    classified: [],
    failed: [],
    pending: 0,
    dryRun,
    ms: 0,
  }

  // 1. New and changed stories: read the text, count words, reset the classification.
  const texts = new Map<string, string>()
  for (const item of corpus) {
    const row = rows.get(item.slug)
    const isNew = !row
    const isChanged = !!row && row.sourceVersion !== item.sourceVersion
    if (isNew || isChanged || (opts.force && !dryRun)) {
      const text = await item.loadText()
      texts.set(item.slug, text)
      const base = {
        slug: item.slug,
        kind: item.kind,
        title: item.title,
        description: item.description,
        href: item.href,
        publishedAt: item.publishedAt,
        format: item.format,
        category: item.category,
        words: countWords(text),
        sourceVersion: item.sourceVersion,
        spinId: item.spin?.id ?? null,
      }
      if (isNew) report.added.push(item.slug)
      else if (isChanged) report.changed.push(item.slug)
      if (!dryRun) await upsertCountedBase(base, true)
      // Keep the in-memory view current for the classify queue.
      rows.set(item.slug, {
        ...(row ?? ({ countries: [], subjects: [] } as unknown as CountedStory)),
        ...base,
        classifiedAt: null,
        classifyError: null,
      } as CountedStory)
    } else if (row && listingChanged(row, item)) {
      report.relisted++
      if (!dryRun) await updateCountedListing(item.slug, item)
    }
  }

  // 2. Stories no longer published.
  const live = new Set(corpus.map((c) => c.slug))
  report.removed = existing.filter((r) => !live.has(r.slug)).map((r) => r.slug)
  if (!dryRun) await deleteCountedStories(report.removed)
  for (const slug of report.removed) rows.delete(slug)

  // 3. Classify the unclassified, newest first.
  const bySlug = new Map(corpus.map((c) => [c.slug, c]))
  const queue = [...rows.values()]
    .filter((r) => !r.classifiedAt && bySlug.has(r.slug))
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
  const batch = queue.slice(0, limit)
  report.pending = queue.length

  if (dryRun) {
    log(`dry run: would classify ${batch.length} of ${queue.length} unclassified`)
  } else if (batch.length) {
    const vocabulary = subjectVocabulary(rows.values())
    let next = 0
    const worker = async () => {
      while (next < batch.length) {
        if (opts.deadlineMs && Date.now() - started > opts.deadlineMs) return
        const row = batch[next++]
        const item = bySlug.get(row.slug)!
        try {
          const text = texts.get(item.slug) ?? (await item.loadText())
          const c = await classifyStory(item, text, vocabulary)
          await saveClassification(item.slug, c)
          // Later stories in this run reuse subjects named earlier in it.
          for (const s of c.subjects) if (!vocabulary.includes(s)) vocabulary.push(s)
          report.classified.push(item.slug)
          log(`classified ${item.slug}: ${c.strand}${c.lens ? ` / ${c.lens}` : ''} · ${c.countries.join(' ') || 'no country'} · ${c.startYear}`)
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err)
          report.failed.push({ slug: item.slug, error: message })
          log(`failed ${item.slug}: ${message}`)
          await saveClassifyError(item.slug, message).catch(() => {})
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(concurrency, batch.length) }, worker))
    report.pending = queue.length - report.classified.length
  }

  report.ms = Date.now() - started
  log(
    `done in ${Math.round(report.ms / 1000)}s: +${report.added.length} new, ${report.changed.length} changed, ${report.removed.length} removed, ${report.classified.length} classified, ${report.failed.length} failed, ${report.pending} pending`,
  )
  return report
}
