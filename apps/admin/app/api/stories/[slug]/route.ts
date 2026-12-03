import { NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import { parse as parseYaml } from 'yaml'
import matter from 'gray-matter'
import { getAdminUser, isAuthed } from '@/lib/adminAuth'
import { authedOrAction } from '@/lib/authedOrAction'
import { canAccessStory } from '@/lib/access/routePolicy'
import { forbidden, gateVizStory } from '@/lib/access/storyAccess'
import { getStoryOwnership, setStoryOwner } from '@vismay/content-source/access'
import { canStory, roleFor, storyDenial } from '@vismay/content-source/accessRoles'
import { getContentSource, type StoryStatus } from '@vismay/content-source/contentSource'
import { loadStoryConfig } from '@vismay/content-source/storyConfig'
import { parseJsonConfig, stringifyJsonConfig } from '@vismay/content-source/jsonSections'
import { getApp } from '@vismay/content-source/apps'

const SAFE_SLUG = /^[a-zA-Z0-9_-]+$/

interface UpdateBody {
  markdown?: string
  config_yaml?: string | null
  share_yaml?: string | null
  status?: string
  listed?: boolean
  displayOrder?: number | null
  appSlug?: string
}

/** Validate payloads before writing so the save action doesn't corrupt a
 *  story with malformed YAML/frontmatter. */
function validateMarkdown(raw: string): string | null {
  try {
    const { data } = matter(raw)
    if (typeof data !== 'object' || data === null) return 'frontmatter missing'
    if (!data.title || typeof data.title !== 'string') return "frontmatter 'title' required"
    return null
  } catch (e) {
    return `markdown parse: ${e instanceof Error ? e.message : 'unknown'}`
  }
}

function validateYaml(raw: string): string | null {
  try {
    const v = parseYaml(raw)
    if (v == null) return 'empty YAML'
    return null
  } catch (e) {
    return `YAML parse: ${e instanceof Error ? e.message : 'unknown'}`
  }
}

/**
 * What a save may change beyond the story's content. Editing content is what
 * let the caller in (the route policy, or an action token); this decides the
 * rest:
 *
 *   - a save to a slug with no story creates one, which needs the create right
 *     in the app it names;
 *   - changing whether readers see the story (the `status` and `listed`
 *     fields) needs the publish right;
 *   - changing its place in the home order needs the app's admin, like the
 *     reorder route;
 *   - moving it to another app needs the source app's admin and the create
 *     right in the target.
 *
 * Status and listing also live in the markdown's frontmatter, which
 * `writeMarkdown` copies onto the row, and the frontmatter can lag behind the
 * row (the list screens change the row only). So a content save by someone
 * without the publish right is not refused for what its frontmatter says:
 * `keep` carries the row's current status and listing, and the handler puts
 * them back after writing.
 *
 * A request with no session came in on an action token from an editor on a
 * consumer site, which grants content edits to that one story and nothing
 * here.
 */
interface SaveCheck {
  refuse: NextResponse | null
  creating: boolean
  actorId: string | null
  keep: { status: StoryStatus; listed: boolean } | null
}

async function checkSave(slug: string, body: UpdateBody): Promise<SaveCheck> {
  const user = await getAdminUser()
  const story = await getStoryOwnership('stories', slug)
  const creating = story === null
  const actorId = user?.id ?? null
  const ok: SaveCheck = { refuse: null, creating, actorId, keep: null }
  if (user?.isSuperAdmin) return ok
  const refuse = (message: string): SaveCheck => ({ ...ok, refuse: forbidden(message) })

  if (!story) {
    if (!user) return refuse('this link can edit an existing story, not create one')
    if (body.appSlug) {
      const role = roleFor(user.memberships, body.appSlug)
      if (!canStory(role, 'create', true)) return refuse(storyDenial(role, 'create'))
    }
    return ok
  }

  const role = user && story.appSlug ? roleFor(user.memberships, story.appSlug) : null
  const canPublish = !!user && canAccessStory(user, story, 'publish')
  const setsVisibility =
    (body.status !== undefined && body.status !== story.status) ||
    (body.listed !== undefined && story.listed !== null && body.listed !== story.listed)
  const setsOrder = body.displayOrder !== undefined && (body.displayOrder ?? null) !== story.displayOrder
  const movesApp = body.appSlug !== undefined && body.appSlug !== story.appSlug
  if (!user) {
    if (setsVisibility || setsOrder || movesApp) return refuse('this link can edit the story, not publish, reorder or move it')
  } else {
    if (setsVisibility && !canPublish) return refuse(storyDenial(role, 'publish'))
    if (setsOrder && role !== 'admin') return refuse('only an admin of the app can change the home order')
    if (movesApp) {
      const from = story.appSlug ? role === 'admin' : story.createdBy === user.id
      const to = canStory(roleFor(user.memberships, body.appSlug!), 'create', true)
      if (!from || !to) return refuse('moving a story needs admin of the app it is in and the create right in the target')
    }
  }

  // A markdown save by someone who cannot publish: whatever its frontmatter
  // says, the story stays as visible as it is.
  if (!canPublish && typeof body.markdown === 'string' && story.status && story.listed !== null) {
    const data = matter(body.markdown).data as Record<string, unknown>
    const status = typeof data.status === 'string' ? data.status : 'published'
    const listed = data.listed !== false
    if (status !== story.status || listed !== story.listed) {
      return { ...ok, keep: { status: story.status as StoryStatus, listed: story.listed } }
    }
  }
  return ok
}

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  if (!(await isAuthed())) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  const { slug } = await params
  if (!SAFE_SLUG.test(slug)) return NextResponse.json({ error: 'bad slug' }, { status: 400 })
  const src = getContentSource()
  const [markdown, config_yaml, share_yaml, charts] = await Promise.all([
    src.readMarkdown(slug),
    src.readConfigYaml(slug),
    src.readShareYaml(slug),
    src.listChartIds(slug),
  ])
  if (markdown == null) return NextResponse.json({ error: 'not found' }, { status: 404 })
  return NextResponse.json({ slug, markdown, config_yaml, share_yaml, charts })
}

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  const { slug } = await params
  if (!SAFE_SLUG.test(slug)) return NextResponse.json({ error: 'bad slug' }, { status: 400 })
  if (!(await authedOrAction(req, 'edit-story-content', slug))) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  }

  const body = (await req.json().catch(() => null)) as UpdateBody | null
  if (!body) return NextResponse.json({ error: 'invalid body' }, { status: 400 })

  if (typeof body.markdown === 'string') {
    const err = validateMarkdown(body.markdown)
    if (err) return NextResponse.json({ error: `markdown: ${err}` }, { status: 400 })
  }
  if (typeof body.config_yaml === 'string') {
    const err = validateYaml(body.config_yaml)
    if (err) return NextResponse.json({ error: `config_yaml: ${err}` }, { status: 400 })
  }
  if (typeof body.share_yaml === 'string') {
    const err = validateYaml(body.share_yaml)
    if (err) return NextResponse.json({ error: `share_yaml: ${err}` }, { status: 400 })
  }

  if (body.appSlug !== undefined) {
    if (typeof body.appSlug !== 'string' || !SAFE_SLUG.test(body.appSlug)) {
      return NextResponse.json({ error: 'appSlug: bad value' }, { status: 400 })
    }
    const app = await getApp(body.appSlug)
    if (!app) return NextResponse.json({ error: `unknown app: ${body.appSlug}` }, { status: 400 })
  }

  // What this save may change. The route policy let the caller in as someone
  // who may edit the story (or create one); the rest is decided here.
  const check = await checkSave(slug, body)
  if (check.refuse) return check.refuse

  const src = getContentSource()
  try {
    if (typeof body.markdown === 'string') {
      await src.writeMarkdown(slug, body.markdown)
      // A save to a new slug creates the story: its creator owns it.
      if (check.creating && check.actorId) await setStoryOwner('stories', slug, check.actorId)
    }
    if (body.config_yaml !== undefined) {
      // The canvas always sends `config_yaml` (its YAML surgery serializes
      // there), but a JSON-native story (footshorts/f1) keeps its config in
      // the `config.json` artifact — which `readConfig` reads in preference to
      // the YAML one. Writing YAML here would land in an artifact nothing
      // reads, so the edit would silently vanish on the next load. Persist to
      // whichever artifact the story actually uses, converting YAML→JSON when
      // needed (JSON ⊂ YAML, so the parse round-trips). A null payload means
      // "delete the config" and is honoured per-format by writeConfig.
      const fmt = await src.getConfigFormat(slug)
      if (fmt === 'json' && body.config_yaml != null) {
        // Re-serialise through the canonical JSON serialiser so a canvas
        // write is byte-consistent with a generated config (2-space indent,
        // trailing newline, normalised key order). parseYaml handles the
        // canvas's YAML payload; JSON ⊂ YAML so an already-JSON body parses too.
        const obj = parseYaml(body.config_yaml) as Record<string, unknown>
        const json = stringifyJsonConfig(parseJsonConfig(JSON.stringify(obj ?? {})))
        await src.writeConfig(slug, json, 'json')
      } else {
        await src.writeConfig(slug, body.config_yaml, fmt)
      }
    }
    if (body.share_yaml !== undefined) await src.writeShareYaml(slug, body.share_yaml)
    if (
      body.status !== undefined ||
      body.listed !== undefined ||
      body.displayOrder !== undefined ||
      body.appSlug !== undefined
    ) {
      await src.updateMetadata(slug, {
        status: body.status as any,
        listed: body.listed,
        displayOrder: body.displayOrder,
        appSlug: body.appSlug,
      })
    }
    // The markdown write copied the frontmatter's status and listing onto the
    // row; the caller may not change those, so the row keeps what it had.
    if (check.keep) await src.updateMetadata(slug, check.keep)

    // Structural validation on the config AFTER writing so errors from
    // loadStoryConfig (required sections, map.center, etc.) bubble up as 400s.
    // We write first because validation is non-trivial to replay against a
    // candidate string without touching disk, and admins want to see the real
    // error from the same validator the renderer uses.
    if (body.config_yaml) {
      try {
        await loadStoryConfig(slug)
      } catch (e) {
        // Still revalidate so authors see the broken state in preview, not a stale cache.
        revalidatePaths(slug)
        return NextResponse.json(
          { error: `config validation: ${e instanceof Error ? e.message : 'unknown'}`, warning: 'written but invalid — fix before publishing' },
          { status: 200 }
        )
      }
    }
    revalidatePaths(slug)
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'write failed' },
      { status: 500 }
    )
  }

  if (check.keep) {
    return NextResponse.json({
      ok: true,
      warning: `Saved. The story stays ${check.keep.status}${check.keep.listed ? '' : ' and unlisted'}: your role edits content, and changing that is the publish right.`,
    })
  }
  return NextResponse.json({ ok: true })
}

/**
 * Permanently delete a story (markdown/config/sidecars + charts + compose
 * sources). Admin-only — surfaced by the "delete draft" action. Destructive and
 * irreversible; the UI guards it behind a confirm.
 */
export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  if (!(await isAuthed())) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  const { slug } = await params
  if (!SAFE_SLUG.test(slug)) return NextResponse.json({ error: 'bad slug' }, { status: 400 })
  const gate = await gateVizStory(slug, 'delete')
  if (gate instanceof NextResponse) return gate

  const src = getContentSource()
  if ((await src.readMarkdown(slug)) == null) {
    return NextResponse.json({ error: 'not found' }, { status: 404 })
  }
  try {
    await src.deleteStory(slug)
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'delete failed' },
      { status: 500 }
    )
  }
  revalidatePaths(slug)
  revalidatePath('/vizmaya')
  return NextResponse.json({ ok: true })
}

function revalidatePaths(slug: string) {
  // Flush every route that renders this story so edits go live without a rebuild.
  revalidatePath(`/story/${slug}`)
  revalidatePath(`/story/${slug}/share`)
  revalidatePath(`/story/${slug}/autoplay`)
  revalidatePath('/')
}
