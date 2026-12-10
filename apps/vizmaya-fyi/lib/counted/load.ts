import { readFile } from 'node:fs/promises'
import { hasCountedEnv, listCountedStories } from './store'
import type { CountedStory } from './types'

/**
 * The rows /counted renders. Local preview without Supabase: point
 * COUNTED_FIXTURE at a JSON array of CountedStory (development only; ignored
 * in production). Server only.
 */

export type CountedLoad =
  | { ok: true; stories: CountedStory[] }
  | { ok: false; reason: 'no-env' | 'error'; message?: string }

export async function loadCountedStories(): Promise<CountedLoad> {
  const fixture = process.env.COUNTED_FIXTURE
  if (fixture && process.env.NODE_ENV !== 'production') {
    return { ok: true, stories: JSON.parse(await readFile(fixture, 'utf8')) as CountedStory[] }
  }
  if (!hasCountedEnv()) return { ok: false, reason: 'no-env' }
  try {
    return { ok: true, stories: await listCountedStories() }
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e)
    console.error('[counted] load failed:', message)
    return { ok: false, reason: 'error', message }
  }
}
