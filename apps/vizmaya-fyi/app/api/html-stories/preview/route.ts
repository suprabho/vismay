import { handleHtmlStoryPreviewLink } from '@vismay/html-stories/publishApi'

/**
 * GET ?slug=<slug>[&ttl=<seconds>]: a fresh draft preview link for an existing
 * story (`/s/<slug>?draft=<token>`), so a person can see it before it is
 * published. Same bearer tokens as POST /api/html-stories; the contract
 * lives in packages/html-stories/src/publishApi.ts.
 */

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  return handleHtmlStoryPreviewLink(req, 'vizmaya-fyi')
}
