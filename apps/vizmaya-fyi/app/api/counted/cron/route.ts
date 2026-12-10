import { revalidatePath } from 'next/cache'
import { hasCountedEnv } from '@/lib/counted/store'
import { runCountedSync } from '@/lib/counted/sync'

/**
 * The daily refresh of /counted: Vercel Cron (vercel.json, 04:40 UTC) calls
 * this with `Authorization: Bearer $CRON_SECRET`. It syncs counted_stories
 * with what vizmaya has published, classifies up to `limit` new or changed
 * stories (default 40, newest first; the rest wait for the next run), then
 * re-renders the page. Fails closed without the secret, like the randomizer
 * crons. Call it by hand with the same header to catch up after a backfill
 * gap: `?limit=60`.
 */

export const dynamic = 'force-dynamic'
export const maxDuration = 300

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { 'cache-control': 'no-store' } })
}

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret) return json({ error: 'CRON_SECRET is not set on this project' }, 503)
  if (req.headers.get('authorization') !== `Bearer ${secret}`) return json({ error: 'unauthorized' }, 401)
  if (!hasCountedEnv()) return json({ error: '/counted needs Supabase service credentials' }, 503)

  const limitParam = Number(new URL(req.url).searchParams.get('limit'))
  const limit = Number.isInteger(limitParam) && limitParam > 0 ? Math.min(limitParam, 120) : 40
  try {
    // Stop starting classifications with a minute of the function's 300s left.
    const report = await runCountedSync({ limit, deadlineMs: 240_000 })
    revalidatePath('/counted')
    return json({ ok: true, ...report })
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e)
    console.error('[counted] sync failed:', message)
    return json({ ok: false, error: message }, 500)
  }
}
