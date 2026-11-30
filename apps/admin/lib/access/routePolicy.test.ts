/** The admin route policy and the role matrix behind it. (run: pnpm --filter admin exec tsx lib/access/routePolicy.test.ts) */
import assert from 'node:assert/strict'
import { readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import {
  ALL_APPS,
  canStory,
  canStoryAs,
  roleFor,
  type Memberships,
} from '@vismay/content-source/accessRoles'
import {
  APP_SECTION_SEGMENTS,
  authorizeRoute,
  canAccessStory,
  classifyRoute,
  decodeRoute,
  encodeRoute,
  type PolicyUser,
  type StoryFacts,
} from './routePolicy'

// --- The matrix ---

// Admin: everything.
for (const action of ['view', 'create', 'edit', 'publish', 'delete'] as const) {
  assert.ok(canStory('admin', action, false), `admin ${action}`)
}
// Publisher: their own stories, and creating new ones.
assert.ok(canStory('publisher', 'create', false))
for (const action of ['view', 'edit', 'publish'] as const) {
  assert.ok(canStory('publisher', action, true), `publisher own ${action}`)
  assert.ok(!canStory('publisher', action, false), `publisher other's ${action}`)
}
assert.ok(!canStory('publisher', 'delete', true))
// Editor: edits anything, and nothing else changes.
assert.ok(canStory('editor', 'view', false))
assert.ok(canStory('editor', 'edit', false))
for (const action of ['create', 'publish', 'delete'] as const) assert.ok(!canStory('editor', action, true), `editor ${action}`)
// No role, no access.
assert.ok(!canStory(null, 'view', true))

// Roles are per app; an all-apps role covers the rest; admin always wins.
assert.equal(roleFor({ footshorts: 'editor' }, 'footshorts'), 'editor')
assert.equal(roleFor({ footshorts: 'editor' }, 'vizf1'), null)
assert.equal(roleFor({ [ALL_APPS]: 'editor', footshorts: 'publisher' }, 'footshorts'), 'publisher')
assert.equal(roleFor({ [ALL_APPS]: 'editor', footshorts: 'publisher' }, 'vizf1'), 'editor')
assert.equal(roleFor({ [ALL_APPS]: 'admin', footshorts: 'editor' }, 'footshorts'), 'admin')
assert.ok(canStoryAs({ footshorts: 'publisher' }, 'footshorts', 'publish', 'u1', 'u1'))
assert.ok(!canStoryAs({ footshorts: 'publisher' }, 'footshorts', 'publish', 'u2', 'u1'))
// A story with no recorded owner is nobody's "own".
assert.ok(!canStoryAs({ footshorts: 'publisher' }, 'footshorts', 'edit', null, 'u1'))
assert.ok(!canStoryAs({ footshorts: 'publisher' }, 'footshorts', 'edit', null, null))

// --- Classification ---

const rule = (method: string, url: string) => {
  const u = new URL(url, 'https://vismay.xyz')
  return classifyRoute(method, u.pathname, u.searchParams)
}

assert.deepEqual(rule('GET', '/'), { kind: 'open' })
assert.deepEqual(rule('GET', '/login'), { kind: 'open' })
assert.deepEqual(rule('GET', '/auth/callback?code=x'), { kind: 'open' })
assert.deepEqual(rule('POST', '/api/login'), { kind: 'open' })
assert.deepEqual(rule('GET', '/vizmaya-logo-01.svg'), { kind: 'open' })
assert.deepEqual(rule('GET', '/access'), { kind: 'member' })
assert.deepEqual(rule('POST', '/api/access/members'), { kind: 'member' })
// Approving an MCP sign-in is a super admin's call.
assert.deepEqual(rule('GET', '/mcp/authorize/v1.abc.def'), { kind: 'super' })
assert.deepEqual(rule('POST', '/api/mcp/authorize'), { kind: 'super' })

// Sections: the stories list and the story tabs are open to story roles, the rest is admin-only.
assert.deepEqual(rule('GET', '/vizmaya'), { kind: 'app', app: 'vizmaya-fyi', storyRoles: true })
assert.deepEqual(rule('GET', '/vizmaya/html-stories/some-story'), { kind: 'app', app: 'vizmaya-fyi', storyRoles: true })
assert.deepEqual(rule('GET', '/footshorts/compose'), { kind: 'app', app: 'footshorts', storyRoles: true })
assert.deepEqual(rule('GET', '/vizmaya/pipeline'), { kind: 'app', app: 'vizmaya-fyi', storyRoles: false })
assert.deepEqual(rule('GET', '/vizmaya/ai-models'), { kind: 'app', app: 'vizmaya-fyi', storyRoles: false })
assert.deepEqual(rule('GET', '/footshorts/books/2003-04'), { kind: 'app', app: 'footshorts', storyRoles: false })
assert.deepEqual(rule('GET', '/nashta'), { kind: 'app', app: 'nashta', storyRoles: false })
// Anything else under a section is a story.
assert.deepEqual(rule('GET', '/vizmaya/india-solar'), { kind: 'story', slug: 'india-solar', action: 'view' })
assert.deepEqual(rule('GET', '/vizf1/monaco-2026/canvas'), { kind: 'story', slug: 'monaco-2026', action: 'view' })

// APIs: an app's namespace is its admins'.
assert.deepEqual(rule('GET', '/api/footshorts/books'), { kind: 'app', app: 'footshorts', storyRoles: false })
assert.deepEqual(rule('POST', '/api/vizmaya/editions/draft/publish'), { kind: 'app', app: 'vizmaya-fyi', storyRoles: false })
assert.deepEqual(rule('GET', '/api/umami/recipes'), { kind: 'app', app: 'umami', storyRoles: false })
// Story APIs carry the story.
assert.deepEqual(rule('GET', '/api/stories'), { kind: 'member' })
assert.deepEqual(rule('POST', '/api/stories/compose'), { kind: 'member' })
assert.deepEqual(rule('GET', '/api/stories/india-solar'), { kind: 'story', slug: 'india-solar', action: 'view' })
assert.deepEqual(rule('PUT', '/api/stories/india-solar'), { kind: 'story', slug: 'india-solar', action: 'edit' })
assert.deepEqual(rule('POST', '/api/stories/india-solar/canvas/generate'), { kind: 'story', slug: 'india-solar', action: 'edit' })
assert.deepEqual(rule('GET', '/api/stories/india-solar/assets/cover.png'), { kind: 'story', slug: 'india-solar', action: 'view' })
assert.deepEqual(rule('GET', '/api/chart-data/india-solar/capacity'), { kind: 'story', slug: 'india-solar', action: 'view' })
assert.deepEqual(rule('PUT', '/api/vizmaya/cues/india-solar'), { kind: 'story', slug: 'india-solar', action: 'edit' })
assert.deepEqual(rule('GET', '/api/html-stories?app=footshorts'), { kind: 'app', app: 'footshorts', storyRoles: true })
assert.deepEqual(rule('POST', '/api/html-stories'), { kind: 'member' })
// Shared tools.
assert.deepEqual(rule('GET', '/api/story-themes?appSlug=vizf1'), { kind: 'member' })
assert.deepEqual(rule('POST', '/api/story-themes'), { kind: 'anyAdmin' })
assert.deepEqual(rule('POST', '/api/randomizer/spins'), { kind: 'anyAdmin' })
assert.deepEqual(rule('PUT', '/api/vizmaya/ai-models'), { kind: 'super' })
// Odd paths are nobody's but a super admin's.
assert.deepEqual(rule('GET', '/api'), { kind: 'super' })
assert.deepEqual(rule('GET', '/api/stories/..%2Fsecret'), { kind: 'super' })
assert.deepEqual(rule('GET', '/vizmaya/a.b'), { kind: 'super' })
assert.deepEqual(rule('GET', '/api/html-stories?app=../x'), { kind: 'super' })

// The header round-trips.
assert.deepEqual(decodeRoute(encodeRoute('put', '/api/stories/x', '?a=1'))?.method, 'PUT')
assert.equal(decodeRoute(encodeRoute('GET', '/api/html-stories', '?app=vizf1'))?.search.get('app'), 'vizf1')
assert.equal(decodeRoute('GET'), null)
assert.equal(decodeRoute('GET nope'), null)
assert.equal(decodeRoute(null), null)

// --- Authorization ---

const user = (id: string, memberships: Memberships): PolicyUser => ({
  id,
  memberships,
  isSuperAdmin: memberships[ALL_APPS] === 'admin',
})
const STORIES: Record<string, StoryFacts> = {
  'fs-mine': { appSlug: 'footshorts', createdBy: 'pub' },
  'fs-theirs': { appSlug: 'footshorts', createdBy: 'someone' },
  'fs-old': { appSlug: 'footshorts', createdBy: null },
  'viz-story': { appSlug: 'vizmaya-fyi', createdBy: 'pub' },
  unassigned: { appSlug: null, createdBy: 'pub' },
}
const deps = { lookupStory: async (slug: string) => STORIES[slug] ?? null }
const may = (u: PolicyUser | null, method: string, url: string) => authorizeRoute(u, rule(method, url), deps)

async function authorization() {
  const superAdmin = user('root', { [ALL_APPS]: 'admin' })
  const fsAdmin = user('fsadmin', { footshorts: 'admin' })
  const pub = user('pub', { footshorts: 'publisher' })
  const editor = user('ed', { footshorts: 'editor' })

  // Signed out: only the open routes.
  assert.ok(await may(null, 'GET', '/login'))
  assert.ok(!(await may(null, 'GET', '/footshorts')))
  assert.ok(!(await may(null, 'GET', '/api/stories')))

  // A super admin goes everywhere.
  for (const url of ['/vizmaya/pipeline', '/api/mcp/authorize', '/api/footshorts/books', '/api/stories/fs-theirs', '/nope/x.y']) {
    assert.ok(await may(superAdmin, 'POST', url), `super ${url}`)
  }

  // An app's admin: all of that app, none of another, and not the super-only routes.
  assert.ok(await may(fsAdmin, 'GET', '/footshorts/pipeline'))
  assert.ok(await may(fsAdmin, 'POST', '/api/footshorts/books'))
  assert.ok(await may(fsAdmin, 'PUT', '/api/stories/fs-theirs'))
  assert.ok(await may(fsAdmin, 'POST', '/api/randomizer/spins'))
  assert.ok(!(await may(fsAdmin, 'GET', '/vizmaya')))
  assert.ok(!(await may(fsAdmin, 'GET', '/api/vizmaya/pipeline')))
  assert.ok(!(await may(fsAdmin, 'PUT', '/api/stories/viz-story')))
  assert.ok(!(await may(fsAdmin, 'GET', '/api/html-stories?app=vizf1')))
  assert.ok(!(await may(fsAdmin, 'POST', '/api/mcp/authorize')))
  assert.ok(!(await may(fsAdmin, 'GET', '/mcp/authorize/v1.a.b')))

  // A publisher: the story surfaces of their app, and only their own stories.
  assert.ok(await may(pub, 'GET', '/footshorts'))
  assert.ok(await may(pub, 'GET', '/footshorts/html-stories'))
  assert.ok(await may(pub, 'GET', '/api/html-stories?app=footshorts'))
  assert.ok(await may(pub, 'GET', '/footshorts/fs-mine'))
  assert.ok(await may(pub, 'PUT', '/api/stories/fs-mine'))
  assert.ok(await may(pub, 'POST', '/api/stories/fs-mine/canvas/generate'))
  assert.ok(!(await may(pub, 'GET', '/footshorts/fs-theirs')))
  assert.ok(!(await may(pub, 'GET', '/api/stories/fs-theirs')))
  assert.ok(!(await may(pub, 'PUT', '/api/stories/fs-old')), 'an unowned story is not a publisher’s')
  assert.ok(!(await may(pub, 'GET', '/footshorts/pipeline')))
  assert.ok(!(await may(pub, 'GET', '/api/footshorts/books')))
  assert.ok(!(await may(pub, 'POST', '/api/randomizer/spins')))
  assert.ok(!(await may(pub, 'POST', '/api/story-themes')))
  assert.ok(await may(pub, 'GET', '/api/story-themes'))
  // Their story in an app they have no role in is not theirs to open.
  assert.ok(!(await may(pub, 'GET', '/api/stories/viz-story')))
  // An unassigned draft belongs to whoever made it.
  assert.ok(await may(pub, 'PUT', '/api/stories/unassigned'))
  assert.ok(!(await may(editor, 'GET', '/api/stories/unassigned')))
  // A slug with no story: only someone who could create one gets to the route.
  assert.ok(await may(pub, 'PUT', '/api/stories/brand-new'))
  assert.ok(!(await may(editor, 'PUT', '/api/stories/brand-new')))

  // An editor: every story in the app, to view and edit.
  assert.ok(await may(editor, 'GET', '/footshorts/fs-theirs'))
  assert.ok(await may(editor, 'PUT', '/api/stories/fs-theirs'))
  assert.ok(await may(editor, 'PUT', '/api/stories/fs-old'))
  assert.ok(!(await may(editor, 'GET', '/footshorts/asset-studio')))
  assert.ok(!(await may(editor, 'PUT', '/api/stories/viz-story')))
  // …but not publish or delete (the routes ask this of the same function).
  assert.ok(!canAccessStory(editor, STORIES['fs-theirs'], 'publish'))
  assert.ok(!canAccessStory(editor, STORIES['fs-theirs'], 'delete'))
  assert.ok(canAccessStory(pub, STORIES['fs-mine'], 'publish'))
  assert.ok(!canAccessStory(pub, STORIES['fs-mine'], 'delete'))
  assert.ok(!canAccessStory(pub, STORIES['fs-theirs'], 'publish'))
  assert.ok(canAccessStory(fsAdmin, STORIES['fs-theirs'], 'delete'))
  assert.ok(!canAccessStory(pub, STORIES.unassigned, 'publish'))
}

// --- Every static section segment is classified on purpose ---

/** Static (non-dynamic, non-group) page segments directly under an app section directory. */
function sectionSegments(dir: string): string[] {
  const out: string[] = []
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (!statSync(path).isDirectory()) continue
    if (name.startsWith('(')) out.push(...sectionSegments(path))
    else if (!name.startsWith('[')) out.push(name)
  }
  return out
}

const appDir = join(__dirname, '..', '..', 'app')
for (const section of ['vizmaya', '[appSlug]']) {
  for (const segment of sectionSegments(join(appDir, section))) {
    assert.ok(
      APP_SECTION_SEGMENTS.has(segment),
      `app/${section}/${segment} is a new section tab: add it to APP_SECTION_SEGMENTS in lib/access/routePolicy.ts ` +
        `(and to STORY_SECTION_SEGMENTS only if publishers and editors should reach it). Until then it reads as a story slug.`,
    )
  }
}

authorization().then(
  () => console.log('routePolicy: ok'),
  (e) => {
    console.error(e)
    process.exit(1)
  },
)
