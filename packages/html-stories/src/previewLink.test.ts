/** Checks for draft preview links.
 *  (run: npx tsx src/previewLink.test.ts) */
import assert from 'node:assert/strict'
import { previewTokenOf, signHtmlStoryPreview, verifyHtmlStoryPreview, withDraftBadge } from './previewLink'

delete process.env.HTML_STORIES_PREVIEW_SECRET
delete process.env.HTML_STORIES_TOKEN

// No key, no links, and nothing verifies.
assert.equal(signHtmlStoryPreview('https://www.vizmaya.fyi', 'vizmaya-fyi', 'a-story'), null)

process.env.HTML_STORIES_TOKEN = 'shared-secret'
const now = Date.UTC(2026, 11, 8)
const link = signHtmlStoryPreview('https://www.vizmaya.fyi', 'vizmaya-fyi', 'a-story', { now })!
assert.ok(link)
assert.match(link.url, /^https:\/\/www\.vizmaya\.fyi\/s\/a-story\?draft=\d+\.[A-Za-z0-9_-]{43}$/)
assert.equal(link.expiresAt, new Date(now + 7 * 86400_000).toISOString())
assert.equal(previewTokenOf(new Request(link.url)), link.token)

// Good for its own slug and app, until it expires.
assert.ok(verifyHtmlStoryPreview(link.token, 'vizmaya-fyi', 'a-story', now + 1000))
assert.ok(!verifyHtmlStoryPreview(link.token, 'vizmaya-fyi', 'another-story', now))
assert.ok(!verifyHtmlStoryPreview(link.token, 'footshorts', 'a-story', now))
assert.ok(!verifyHtmlStoryPreview(link.token, 'vizmaya-fyi', 'a-story', now + 7 * 86400_000))

// Tampering with the expiry or the signature fails; so does junk.
const [exp, sig] = link.token.split('.')
assert.ok(!verifyHtmlStoryPreview(`${Number(exp) + 86400}.${sig}`, 'vizmaya-fyi', 'a-story', now))
assert.ok(!verifyHtmlStoryPreview(`${exp}.${sig.slice(0, -1)}${sig.endsWith('A') ? 'B' : 'A'}`, 'vizmaya-fyi', 'a-story', now))
for (const junk of [null, '', 'x', `${exp}`, `${exp}.`, `abc.${sig}`]) {
  assert.ok(!verifyHtmlStoryPreview(junk, 'vizmaya-fyi', 'a-story', now))
}

// The TTL is clamped to [60 s, 30 days].
const long = signHtmlStoryPreview('https://x.test', 'vizf1', 's', { now, ttlSeconds: 365 * 86400 })!
assert.equal(long.expiresAt, new Date(now + 30 * 86400_000).toISOString())
const short = signHtmlStoryPreview('https://x.test', 'vizf1', 's', { now, ttlSeconds: 1 })!
assert.equal(short.expiresAt, new Date(now + 60_000).toISOString())

// A dedicated secret wins over the shared token, and rotating it voids old links.
process.env.HTML_STORIES_PREVIEW_SECRET = 'preview-only'
assert.ok(!verifyHtmlStoryPreview(link.token, 'vizmaya-fyi', 'a-story', now))
const own = signHtmlStoryPreview('https://x.test', 'vizmaya-fyi', 'a-story', { now })!
assert.ok(verifyHtmlStoryPreview(own.token, 'vizmaya-fyi', 'a-story', now))
process.env.HTML_STORIES_PREVIEW_SECRET = ''

// The badge goes right after <body>, and says whether the story is live.
const badged = withDraftBadge('<html><body class="x"><h1>Hi</h1></body></html>', 'draft')
assert.match(badged, /^<html><body class="x"><div role="note"[^>]*>Draft preview · not published<\/div><h1>Hi<\/h1>/)
assert.match(withDraftBadge('<p>no body</p>', 'published'), /^<div role="note"[^>]*>Preview link · this story is live<\/div><p>/)

console.log('previewLink: ok')
