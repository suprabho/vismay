import { createClient } from '@supabase/supabase-js';
import { generateText } from '@vismay/ai-gateway';
import { ensurePreview, type GenerateEditorial } from '@footshorts/shared/previews/server';
import type { PreviewResponse } from '@footshorts/shared/previews';

/**
 * GET ?type=team|league&slug=<slug>: the page's AI preview.
 *
 * Answers with the latest edition of the page's season spread. When the
 * subject has played since that edition was written (or there is none yet),
 * this request writes the next one first: the web and mobile pages call it on
 * every open, which is what "generated on demand" means here. Editions are
 * stored in `entity_previews` and never rewritten; the rules for when one is
 * due, and the claim that stops two openers writing the same edition, are in
 * `@footshorts/shared/previews/server`.
 *
 * Public and unauthenticated, like the pages it serves. What it can spend is
 * bounded: one edition per page per games-played, nothing while a match is in
 * play, and a daily cap across the app (PREVIEW_DAILY_CAP, default 600).
 *
 * Env: SUPABASE_SERVICE_ROLE_KEY (the table is service-role write). The model
 * call goes through the AI gateway: AI_GATEWAY_API_KEY locally, the Vercel
 * OIDC token in production. PREVIEW_MODEL overrides the model.
 */

export const dynamic = 'force-dynamic';
// One edition is a few reads and one model call (two if its first answer fails a check).
export const maxDuration = 60;

const SLUG = /^[a-z0-9][a-z0-9-]{0,80}$/;

function json(body: PreviewResponse, cache: string, status = 200) {
  return Response.json(body, {
    status,
    headers: {
      'Cache-Control': cache,
      // The mobile app's web build calls this from another origin; the data is public.
      'Access-Control-Allow-Origin': '*',
    },
  });
}

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const type = params.get('type');
  const slug = params.get('slug') ?? '';
  if ((type !== 'team' && type !== 'league') || !SLUG.test(slug)) {
    return json({ state: 'none', preview: null }, 'no-store', 400);
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return json({ state: 'unavailable', preview: null }, 'no-store', 503);

  try {
    const db = createClient(url, key, { auth: { persistSession: false } });
    const cap = Number(process.env.PREVIEW_DAILY_CAP);
    const res = await ensurePreview(
      {
        db,
        generateText: generateText as unknown as GenerateEditorial,
        model: process.env.PREVIEW_MODEL || undefined,
        dailyCap: Number.isFinite(cap) && cap > 0 ? cap : undefined,
        log: (m) => console.log(m),
      },
      { type, slug },
    );
    // A current edition stays current until the subject plays again, so the CDN can answer for a few minutes
    // without running this at all. Anything in motion (being written, unavailable) is never cached.
    const settled = res.state === 'fresh' || res.state === 'generated' || res.state === 'none';
    return json(res, settled ? 'public, s-maxage=300, stale-while-revalidate=600' : 'no-store');
  } catch (err) {
    console.error('[previews]', err);
    return json({ state: 'unavailable', preview: null }, 'no-store', 500);
  }
}
