/**
 * Sync and classify the stories /counted counts, from a terminal: the same
 * job the daily cron runs (/api/counted/cron), without its time limit, for
 * the first backfill.
 *
 *   pnpm --filter vizmaya-fyi counted:sync                 # new and changed stories, up to 40
 *   pnpm --filter vizmaya-fyi counted:sync -- --limit 500  # the whole backlog
 *   pnpm --filter vizmaya-fyi counted:sync -- --force --limit 500   # re-classify everything
 *   pnpm --filter vizmaya-fyi counted:sync -- --dry-run    # report only: no writes, no model calls
 *
 * Env (.env.local): NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY,
 * AI_GATEWAY_API_KEY; optional COUNTED_MODEL (a text.* alias or gateway id).
 * Needs migration 111_counted_stories.sql.
 */
import { loadEnvConfig } from '@next/env'

loadEnvConfig(process.cwd())

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`)
  return i >= 0 ? process.argv[i + 1] : undefined
}

async function main() {
  const { runCountedSync } = await import('../../lib/counted/sync')
  const limit = Number(arg('limit') ?? 40)
  const report = await runCountedSync({
    limit: Number.isInteger(limit) && limit > 0 ? limit : 40,
    force: process.argv.includes('--force'),
    dryRun: process.argv.includes('--dry-run'),
  })
  if (report.dryRun) {
    console.log(`new: ${report.added.join(', ') || 'none'}`)
    console.log(`changed: ${report.changed.join(', ') || 'none'}`)
    console.log(`removed: ${report.removed.join(', ') || 'none'}`)
  }
  for (const f of report.failed) console.error(`FAILED ${f.slug}: ${f.error}`)
  if (report.failed.length && !report.classified.length) process.exit(1)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
