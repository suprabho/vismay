/**
 * Page previews, ahead of time.
 *
 * A preview (the season spread at the top of a league / team / competition
 * page) is normally written the first time its page is opened after the
 * subject has played: GET /api/previews on the web app. This script writes
 * them before anyone opens the page, for the pages worth having ready, using
 * the same code (`@footshorts/shared/previews/server`), so it follows the same
 * rules: one edition per page per games-played, nothing rewritten, nothing
 * written while a match is in play.
 *
 * Usage:
 *   pnpm previews                               # the default set (below)
 *   pnpm previews -- --teams=5                  # top N clubs per league (default 5)
 *   pnpm previews -- --league=premier-league    # one league and its top clubs
 *   pnpm previews -- --only=team:arsenal,league:champions-league
 *   pnpm previews -- --dry                      # build and print each brief; no model call, no write
 *   pnpm previews -- --dry --out=dir            # also write each draft and brief as JSON
 *
 * The default set is the five big leagues, the Champions League, and each
 * league's top clubs: the most followed first (`entities.popularity`), then
 * the highest in the table until there are N.
 *
 * Env: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, AI_GATEWAY_API_KEY
 * (PREVIEW_MODEL overrides the model, default text.sonnet). `--dry` reads only,
 * so the anon key works in place of the service role.
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { generateText, hasGatewayCredentials } from '@vismay/ai-gateway';
import {
  ensurePreview,
  loadEntity,
  loadSnapshot,
  type GenerateEditorial,
  type PreviewTarget,
} from '@footshorts/shared/previews/server';
import { editorialPrompt } from '@footshorts/shared/previews/editorial';
import { writeStepSummary } from './stepSummary';

const BIG_FIVE = ['premier-league', 'primera-division', 'bundesliga', 'serie-a', 'ligue-1'];
const CUPS = ['champions-league'];

type Args = { teams: number; leagues: string[]; cups: string[]; only: PreviewTarget[] | null; dry: boolean; out: string | null };

function parseArgs(argv: string[]): Args {
  const get = (name: string) => argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
  const league = get('league');
  const only = get('only');
  return {
    teams: Number(get('teams') ?? 5),
    leagues: league ? league.split(',') : BIG_FIVE,
    cups: league ? [] : CUPS,
    only: only
      ? only.split(',').map((t) => {
          const [type, slug] = t.split(':');
          if ((type !== 'team' && type !== 'league') || !slug) throw new Error(`--only takes team:<slug> or league:<slug>, got "${t}"`);
          return { type, slug };
        })
      : null,
    dry: argv.includes('--dry'),
    out: get('out') ?? null,
  };
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
if (!url || !key) throw new Error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
const db = createClient(url, key, { auth: { persistSession: false } });

/** A league's top clubs: the most followed first, then by the table, until there are `n`. */
async function topClubs(leagueSlug: string, n: number): Promise<string[]> {
  const { data: teams, error } = await db.from('entities').select('id, slug, popularity').eq('type', 'team').eq('league_slug', leagueSlug);
  if (error) throw new Error(error.message);
  const { data: seasonRow } = await db.from('fixtures').select('season').eq('competition_slug', leagueSlug).order('kickoff_at', { ascending: false }).limit(1);
  const season = seasonRow?.[0]?.season as string | undefined;
  const { data: standings } = season
    ? await db.from('standings').select('team_id, position').eq('competition_slug', leagueSlug).eq('season', season)
    : { data: [] as Array<{ team_id: string; position: number }> };
  const position = new Map((standings ?? []).map((s) => [s.team_id as string, s.position as number]));
  // Only clubs in this season's table: `league_slug` keeps relegated clubs until the next seed.
  const inSeason = (teams ?? []).filter((t) => position.has(t.id as string));
  const followed = inSeason.filter((t) => (t.popularity ?? 0) > 0).sort((a, b) => (b.popularity ?? 0) - (a.popularity ?? 0));
  const rest = inSeason.filter((t) => !(t.popularity ?? 0)).sort((a, b) => position.get(a.id as string)! - position.get(b.id as string)!);
  return [...followed, ...rest].slice(0, n).map((t) => t.slug as string);
}

async function targets(args: Args): Promise<PreviewTarget[]> {
  if (args.only) return args.only;
  const out: PreviewTarget[] = [];
  for (const slug of args.leagues) {
    out.push({ type: 'league', slug });
    for (const team of await topClubs(slug, args.teams)) out.push({ type: 'team', slug: team });
  }
  for (const slug of args.cups) out.push({ type: 'league', slug });
  return out;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const list = await targets(args);
  console.log(`[previews] ${list.length} pages${args.dry ? ' (dry run)' : ''}`);
  if (args.out) mkdirSync(args.out, { recursive: true });

  if (args.dry) {
    for (const t of list) {
      const entity = await loadEntity(db, t);
      if (!entity) { console.log(`\n── ${t.type}:${t.slug}: no such page`); continue; }
      const snap = await loadSnapshot(db, entity, new Date());
      console.log(`\n── ${t.type}:${t.slug} · ${snap.scope.kind} · ${snap.scope.season} · ${snap.scope.matchesPlayed} played · ${snap.scope.unsettled ? 'unsettled' : 'settled'}`);
      if (!snap.brief || !snap.draft) { console.log('nothing to preview yet'); continue; }
      console.log(editorialPrompt(snap.brief));
      if (args.out) writeFileSync(join(args.out, `${t.type}-${t.slug}.json`), JSON.stringify({ draft: snap.draft, brief: snap.brief }, null, 2));
    }
    return;
  }

  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) throw new Error('Writing previews needs SUPABASE_SERVICE_ROLE_KEY');
  if (!hasGatewayCredentials()) throw new Error('Writing previews needs AI_GATEWAY_API_KEY');
  const counts: Record<string, number> = {};
  const lines: string[] = [];
  for (const t of list) {
    try {
      const res = await ensurePreview(
        { db, generateText: generateText as unknown as GenerateEditorial, model: process.env.PREVIEW_MODEL, log: (m) => console.log(m) },
        t,
      );
      counts[res.state] = (counts[res.state] ?? 0) + 1;
      const e = res.preview?.content;
      const line = `${t.type}:${t.slug} → ${res.state}${e ? ` · "${e.editorial.headline}" · ${e.editorial.storyStat.value} · after ${e.matchesPlayed} games` : ''}`;
      console.log(`[previews] ${line}`);
      lines.push(`- ${line}`);
    } catch (err) {
      counts.error = (counts.error ?? 0) + 1;
      const line = `${t.type}:${t.slug} → error: ${err instanceof Error ? err.message : String(err)}`;
      console.error(`[previews] ${line}`);
      lines.push(`- ${line}`);
    }
  }
  const summary = Object.entries(counts).map(([k, v]) => `${v} ${k}`).join(', ');
  console.log(`[previews] done: ${summary}`);
  writeStepSummary(`### Footshorts page previews\n\n${summary}\n\n${lines.join('\n')}\n`);
  // A page that could not be written is worth a red run; one that was already current is not.
  if (counts.error || counts.unavailable) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
