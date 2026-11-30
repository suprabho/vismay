import { NextResponse } from 'next/server'
import { parseHtmlStoryApp } from '@vismay/html-stories/apps'
import {
  deleteHtmlStory,
  getHtmlStoryForAdmin,
  listHtmlStoryVersions,
  updateHtmlStoryMeta,
} from '@vismay/html-stories/htmlStories'
import { parseStoryCategory } from '@vismay/html-stories/categories'
import { HTML_STORY_STATUSES, expiringUrlReason, lintHtml, parseAuraSlug, type HtmlStoryStatus } from '@vismay/html-stories/meta'
import { queueHtmlStoryShareImage } from '@vismay/html-stories/shareImage'
import { isAuthed } from '@/lib/adminAuth'
import { gateHtmlStory } from '@/lib/access/storyAccess'

type Ctx = { params: Promise<{ slug: string }> }

/** One app's story (`?app=`); another app's story with the same slug is a 404 here. */
export async function GET(req: Request, { params }: Ctx) {
  if (!(await isAuthed())) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  const app = parseHtmlStoryApp(new URL(req.url).searchParams.get('app'))
  if (!app) return NextResponse.json({ error: 'unknown app' }, { status: 400 })
  const { slug } = await params
  const gate = await gateHtmlStory(app, slug, 'view')
  if (gate instanceof NextResponse) return gate
  const story = await getHtmlStoryForAdmin(slug, app)
  if (!story) return NextResponse.json({ error: 'not found' }, { status: 404 })
  const versions = await listHtmlStoryVersions(slug, 50, app)
  return NextResponse.json({ story, versions, lint: lintHtml(story.html, { app, slug }) })
}

/** Status / metadata only; HTML changes go through POST /api/html-stories. */
export async function PATCH(req: Request, { params }: Ctx) {
  if (!(await isAuthed())) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  const { slug } = await params
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null
  if (!b || typeof b !== 'object') return NextResponse.json({ error: 'expected a JSON object' }, { status: 400 })
  const app = parseHtmlStoryApp(b.app ?? new URL(req.url).searchParams.get('app'))
  if (!app) return NextResponse.json({ error: 'unknown app' }, { status: 400 })

  const gate = await gateHtmlStory(app, slug, 'edit')
  if (gate instanceof NextResponse) return gate

  const patch: Parameters<typeof updateHtmlStoryMeta>[1] = {}
  if (b.status !== undefined) {
    if (!HTML_STORY_STATUSES.includes(b.status as HtmlStoryStatus)) {
      return NextResponse.json({ error: 'invalid status' }, { status: 400 })
    }
    patch.status = b.status as HtmlStoryStatus
    // Publishing, unpublishing and archiving are the publish right, not edit.
    if (patch.status !== gate.story.status) {
      const publish = await gateHtmlStory(app, slug, 'publish')
      if (publish instanceof NextResponse) return publish
    }
  }
  if (typeof b.title === 'string' && b.title.trim()) patch.title = b.title.trim()
  if (b.description !== undefined) patch.description = typeof b.description === 'string' && b.description.trim() ? b.description.trim() : null
  if (b.ogImageUrl !== undefined) patch.ogImageUrl = typeof b.ogImageUrl === 'string' && b.ogImageUrl.trim() ? b.ogImageUrl.trim() : null
  const ogExpiry = patch.ogImageUrl ? expiringUrlReason(patch.ogImageUrl) : null
  if (ogExpiry) return NextResponse.json({ error: `ogImageUrl is ${ogExpiry} and will stop working: host it on story-assets first.` }, { status: 400 })
  if (b.aura !== undefined) {
    const raw = typeof b.aura === 'string' ? b.aura.trim() : ''
    const aura = raw ? parseAuraSlug(raw) : null
    if (raw && !aura) {
      return NextResponse.json({ error: 'aura must be an aura scene slug or an aura.promad.design scene URL' }, { status: 400 })
    }
    patch.aura = aura
  }
  if (b.category !== undefined) {
    const raw = typeof b.category === 'string' ? b.category.trim() : ''
    const category = raw ? parseStoryCategory(raw) : null
    if (raw && !category) return NextResponse.json({ error: 'unknown category' }, { status: 400 })
    patch.category = category
  }

  try {
    const story = await updateHtmlStoryMeta(slug, patch, app)
    if (!story) return NextResponse.json({ error: 'not found' }, { status: 404 })
    // Publishing doesn't voice the story: the Section audio panel starts that.
    // It does queue the link-preview card (a no-op when the title,
    // description and aura it was made from are unchanged).
    const warnings: string[] = []
    if (story.status === 'published' && app !== 'travel') {
      const queued = await queueHtmlStoryShareImage(slug, app)
      if (queued.mode === 'failed') warnings.push(`Saved, but ${queued.reason}.`)
    }
    return NextResponse.json({ ok: true, story, warnings })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'write failed' }, { status: 500 })
  }
}

export async function DELETE(req: Request, { params }: Ctx) {
  if (!(await isAuthed())) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  const app = parseHtmlStoryApp(new URL(req.url).searchParams.get('app'))
  if (!app) return NextResponse.json({ error: 'unknown app' }, { status: 400 })
  const { slug } = await params
  const gate = await gateHtmlStory(app, slug, 'delete')
  if (gate instanceof NextResponse) return gate
  try {
    await deleteHtmlStory(slug, app)
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'delete failed' }, { status: 500 })
  }
  return NextResponse.json({ ok: true })
}
