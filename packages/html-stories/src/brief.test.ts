/** Checks for the per-app brief: house palettes, posting targets, appended context.
 *  (run: npx tsx src/brief.test.ts) */
import assert from 'node:assert/strict'
import { HOUSE_PALETTES, htmlStoryBrief } from './brief'
import { themeMetaContent } from './meta'
import { parseHtmlStoryTone } from './tone'
import { customStoryStyle, entityStoryStyle, parseEntityStyle, parseStoryStyleToken, storyStyleFromPool, stylePoolFromStories, styleToken } from './styles'
import { draw } from '@vismay/randomizer/draw'
import { researchProtocolSection } from '@vismay/randomizer/spinBrief'
import { frontierPoolFromRows } from '@vismay/randomizer/frontierPool'
import { curiousPoolFromRows } from '@vismay/randomizer/curiousPool'
import type { SpinRecord } from '@vismay/randomizer/types'

// vizmaya: unchanged defaults.
const viz = htmlStoryBrief({ siteUrl: 'https://vizmaya.fyi/' })
assert.ok(viz.startsWith('# Writing a vizmaya HTML story'))
assert.ok(viz.includes('https://vizmaya.fyi/s/<slug>'))
assert.ok(viz.includes(`content="${themeMetaContent(HOUSE_PALETTES['vizmaya-fyi'])}"`))
assert.ok(viz.includes('Byline "vizmaya desk"'))
assert.ok(viz.includes('POST https://vizmaya.fyi/api/html-stories?slug=<slug>'))
assert.ok(!viz.includes('Source material'))
assert.ok(!viz.includes('footshorts'))

// footshorts: its own look, chrome, byline, posting target, crest guidance.
const fs = htmlStoryBrief({ siteUrl: 'https://footshorts.com', app: 'footshorts' })
assert.ok(fs.startsWith('# Writing a Footshorts HTML story'))
assert.ok(fs.includes('https://footshorts.com/s/<slug>'))
assert.ok(fs.includes('slim Footshorts header'))
assert.ok(fs.includes(`content="${themeMetaContent(HOUSE_PALETTES.footshorts)}"`))
assert.ok(fs.includes('Forum for headlines'))
assert.ok(fs.includes('Byline "footshorts desk"'))
assert.ok(fs.includes('Crests: from the match context'))
assert.ok(fs.includes('`app: "footshorts"`'))
assert.ok(fs.includes('POST https://footshorts.com/api/html-stories?slug=<slug>'))
assert.ok(!fs.includes('vizmaya header'))
// Without a context, the content rules say so rather than pointing at one.
assert.ok(fs.includes('carries no match context'))
assert.ok(!fs.includes('Source material'))

// vizf1: its own look, chrome, byline, posting target, team-mark guidance.
const f1 = htmlStoryBrief({ siteUrl: 'https://www.vizf1.com', app: 'vizf1' })
assert.ok(f1.startsWith('# Writing a VizF1 HTML story'))
assert.ok(f1.includes('Formula 1 data story for VizF1'))
assert.ok(f1.includes('https://www.vizf1.com/s/<slug>'))
assert.ok(f1.includes('slim VizF1 header'))
assert.ok(f1.includes(`content="${themeMetaContent(HOUSE_PALETTES.vizf1)}"`))
assert.ok(f1.includes('Saira for headlines') && f1.includes('Martian Mono'))
assert.ok(f1.includes('soft `#E8002D`'))
assert.ok(f1.includes('Byline "VizF1 desk"'))
assert.ok(f1.includes('Team marks and headshots: from the race context'))
assert.ok(f1.includes('## Icons, team marks and flags'))
assert.ok(f1.includes('`app: "vizf1"`'))
assert.ok(f1.includes('POST https://www.vizf1.com/api/html-stories?slug=<slug>'))
assert.ok(f1.includes('F1 photos') && !f1.includes('Football photos'))
assert.ok(f1.includes('carries no race context'))
assert.ok(!f1.includes('match context') && !f1.includes('vizmaya header') && !f1.includes('Footshorts'))
const f1Ctx = htmlStoryBrief({
  siteUrl: 'https://www.vizf1.com',
  app: 'vizf1',
  context: '# Race context: VER, NOR across 2 sessions\n\n## Head-to-head across the picked sessions\n',
})
assert.ok(f1Ctx.includes('Everything below comes from the VizF1 timing and telemetry tables.'))
assert.ok(f1Ctx.includes('\n## Race context: VER, NOR across 2 sessions\n'))
assert.ok(f1Ctx.includes('**The race context at the end of this brief is your primary source.**'))
assert.ok(f1Ctx.includes('never compare a lap time at one circuit'))

// viznba: its own look, chrome, byline, posting target, team-logo guidance.
const nba = htmlStoryBrief({ siteUrl: 'https://nba.vizmaya.fyi', app: 'viznba' })
assert.ok(nba.startsWith('# Writing a VizNBA HTML story'))
assert.ok(nba.includes('basketball data story for VizNBA'))
assert.ok(nba.includes('https://nba.vizmaya.fyi/s/<slug>'))
assert.ok(nba.includes('slim VizNBA header'))
assert.ok(nba.includes(`content="${themeMetaContent(HOUSE_PALETTES.viznba)}"`))
assert.ok(nba.includes('Accent `#ff8a3d`'))
assert.ok(nba.includes('Byline "VizNBA desk"'))
assert.ok(nba.includes('## Icons, team logos and flags'))
assert.ok(nba.includes('`app: "viznba"`'))
assert.ok(nba.includes('POST https://nba.vizmaya.fyi/api/html-stories?slug=<slug>'))
assert.ok(nba.includes('NBA photos') && !nba.includes('F1 photos') && !nba.includes('Football photos'))
assert.ok(nba.includes('score-margin chart'))
assert.ok(nba.includes('carries no game context'))
assert.ok(!nba.includes('match context') && !nba.includes('race context') && !nba.includes('Footshorts') && !nba.includes('VizF1'))
const nbaCtx = htmlStoryBrief({ siteUrl: 'https://nba.vizmaya.fyi', app: 'viznba', context: '## Game context\n\n### Celtics 112 @ Knicks 108\n' })
assert.ok(nbaCtx.includes('Everything below comes from the VizNBA box scores (ESPN).'))
assert.ok(nbaCtx.includes('\n### Game context\n'))
assert.ok(nbaCtx.includes('**The game context at the end of this brief is your primary source.**'))

// Photography: asked for on both sites, hosted through each site's own assets endpoint.
for (const [b, site] of [[viz, 'https://vizmaya.fyi'], [fs, 'https://footshorts.com'], [f1, 'https://www.vizf1.com'], [nba, 'https://nba.vizmaya.fyi']] as const) {
  assert.ok(b.includes('## Photography and media'))
  assert.ok(b.indexOf('## Photography and media') > b.indexOf('## Icons') && b.indexOf('## Photography and media') < b.indexOf('## Charts'))
  assert.ok(b.includes(`POST ${site}/api/html-stories/assets?slug=<slug>`))
  assert.ok(b.includes('`save_story_image`') && b.includes('`generate_story_image`'))
  assert.ok(b.includes('every two or three screens'))
  assert.ok(b.includes('no alt text or no credit line'))
}
assert.ok(fs.includes('Football photos') && !viz.includes('Football photos'))
assert.ok(htmlStoryBrief({ siteUrl: 'https://vizmaya.fyi', format: 'book' }).includes('every two or three pages'))

// With a context: appended last, headings demoted under the brief's own.
const ctx = '# Match context — Arsenal 2 – 1 Chelsea (Premier League)\n\n## Arsenal 2 – 1 Chelsea\n\n### Match facts\n\n| Stat | A | C |\n'
const withCtx = htmlStoryBrief({ siteUrl: 'https://footshorts.com', app: 'footshorts', context: ctx })
assert.ok(withCtx.includes('# Source material'))
assert.ok(withCtx.indexOf('# Source material') > withCtx.indexOf('## Posting'))
assert.ok(withCtx.includes('\n## Match context — Arsenal 2 – 1 Chelsea (Premier League)\n'))
assert.ok(withCtx.includes('\n### Arsenal 2 – 1 Chelsea\n'))
assert.ok(withCtx.includes('\n#### Match facts\n'))
assert.ok(withCtx.includes('| Stat | A | C |'))
assert.ok(withCtx.includes('primary source'))
assert.ok(!withCtx.includes('carries no match context'))
// A random style replaces the house palette in the meta tag.
const styled = htmlStoryBrief({
  siteUrl: 'https://footshorts.com',
  app: 'footshorts',
  style: {
    palette: { background: '#FAF7F2', surface: '#FFFFFF', text: '#1B1A17', muted: '#6B675E', accent: '#C2410C', accent2: '#1B1A17', teal: '#2F855A' },
    fonts: { serif: 'Forum', sans: 'Space Grotesk', mono: 'Space Mono' },
    paletteFrom: { slug: 'terrace-story', title: 'Terrace' },
    fontsFrom: { slug: 'terrace-story', title: 'Terrace' },
  },
})
assert.ok(styled.includes('A light page. Background `#FAF7F2`'))
assert.ok(styled.includes('background:#FAF7F2;'))
assert.ok(!styled.includes('background:#0B0B0F'))

// A competition or team style (Asset Studio) names its owner instead of a random pick.
const parsed = parseEntityStyle({
  palette: { background: '#3d195b', surface: '#4A2370', text: '#FFFFFF', muted: '#C9B8DA', accent: '#00FF85', accent2: '#FF2882', teal: '#04F5FF', line: '' },
  fonts: { serif: 'Forum', sans: 'Space  Grotesk', mono: 'Space Mono' },
})
assert.ok('style' in parsed)
assert.equal(parsed.style.palette.background, '#3D195B')
assert.equal(parsed.style.palette.line, undefined)
assert.equal(parsed.style.fonts.sans, 'Space Grotesk')
assert.ok('error' in parseEntityStyle({ palette: { background: 'red' }, fonts: {} }))
assert.ok('error' in parseEntityStyle({ ...parsed.style, fonts: { ...parsed.style.fonts, mono: 'x"); evil' } }))
const comp = htmlStoryBrief({
  siteUrl: 'https://footshorts.com',
  app: 'footshorts',
  style: entityStoryStyle({ kind: 'competition', slug: 'premier-league', name: 'Premier League', style: parsed.style }),
})
assert.ok(comp.includes('the Premier League style, set for that competition'))
assert.ok(!comp.includes('picked at random'))
assert.ok(comp.includes('background:#3D195B;'))
const club = htmlStoryBrief({
  siteUrl: 'https://footshorts.com',
  app: 'footshorts',
  style: entityStoryStyle({ kind: 'team', slug: 'arsenal', name: 'Arsenal', style: parsed.style }),
})
assert.ok(club.includes('the Arsenal style, set for that club'))
assert.ok(!club.includes('picked at random'))

// A randomizer spin adds its sections around the generic ones, and ends with the research stub.
for (const randomizer of ['desk', 'atlas', 'epics'] as const) {
  const now = new Date('2026-10-05T12:00:00Z')
  const spin = {
    ...draw({ randomizer, seed: 99, now }),
    id: '00000000-0000-4000-8000-0000000000aa',
    seed: '00000063',
    status: 'spun',
    heroInsight: null,
    researchMd: null,
    createdAt: now.toISOString(),
  } as Pick<SpinRecord, 'id' | 'seed' | 'randomizer' | 'subject' | 'createdAt' | 'reels' | 'status' | 'heroInsight' | 'researchMd'>
  const b = htmlStoryBrief({ siteUrl: 'https://vizmaya.fyi', spin })
  const at = (h: string) => b.indexOf(h)
  for (const h of ['## Your assignment', '## Research protocol', '## Deliverables', '## Format:', '## Reel script', '# Research stub']) {
    assert.ok(at(h) > 0, `${randomizer}: missing ${h}`)
  }
  assert.ok(at('## Your assignment') < at('## The hosting contract'))
  assert.ok(at('## Format:') < at('## The hosting contract'))
  assert.ok(at('## Reel script') > at('## Content') && at('## Reel script') < at('## Before you post'))
  assert.ok(at('# Research stub') > at('## Posting'))
  assert.ok(b.includes(`spinId: "${spin.id}"`))
  assert.ok(b.includes("the playbook's checklist"))
  assert.ok(b.includes('traces to a Verified row in your claims log'))
  assert.ok(!b.includes('Every number has a source. End with a "Sources & method"'))
  assert.equal(b.includes('saves a draft'), randomizer !== 'desk', `${randomizer}: gate note`)
  // Humorous: the spin's plain-voice rule gives way to the Tone section, which reaches the reel too.
  const hb = htmlStoryBrief({ siteUrl: 'https://vizmaya.fyi', spin, tone: 'humorous' })
  assert.ok(!hb.includes('Write plainly. No hype.') && hb.includes('Voice: funny and sarcastic, per "Tone" below'))
  assert.ok(hb.indexOf('## Tone') > hb.indexOf('## Content') && hb.indexOf('## Tone') < hb.indexOf('## Reel script'))
  assert.ok(hb.includes('Write the script in the same funny, sarcastic voice'))
}
// A Football Desk spin on footshorts: its sections, the footshorts posting target, and the match-context rules.
{
  const now = new Date('2026-10-05T12:00:00Z')
  const fixture = { id: 'fx-1', competition: 'premier-league', kickoff: '2026-10-02T15:00:00Z', status: 'finished', homeId: 't1', awayId: 't2', home: 'Arsenal', away: 'Everton', homeScore: 2, awayScore: 0 }
  const team = { id: 't1', slug: 'arsenal', name: 'Arsenal', country: 'England', crestUrl: null, competitions: ['premier-league'], heat: 80, articles: 5, headlines: [], recent: [fixture], upcoming: [] }
  const news = { asOf: now.toISOString(), windowDays: 14, competitions: [{ slug: 'premier-league', heat: 100, articles: 9, headlines: [], teams: 1 }], teams: [team] }
  const spin = {
    ...draw({ randomizer: 'footshorts', seed: 4, now, news }),
    id: '00000000-0000-4000-8000-0000000000bb',
    seed: '00000004',
    status: 'spun',
    heroInsight: null,
    researchMd: null,
    createdAt: now.toISOString(),
  } as Pick<SpinRecord, 'id' | 'seed' | 'randomizer' | 'subject' | 'createdAt' | 'reels' | 'status' | 'heroInsight' | 'researchMd'>
  const b = htmlStoryBrief({ siteUrl: 'https://footshorts.com', app: 'footshorts', spin, context: '# Match context\n\n## Arsenal 2 – 0 Everton\n' })
  for (const h of ['## Your assignment', '## Format: football explainer', '## Reel script', '# Source material', '# Research stub']) assert.ok(b.includes(h), `footshorts spin: missing ${h}`)
  assert.ok(b.includes('Randomizer: Football Desk'))
  assert.ok(b.includes('Arsenal 2-0 Everton'))
  assert.ok(b.includes(`spinId: "${spin.id}"\` to \`publish_html_story\` with \`app: "footshorts"\``))
  assert.ok(b.includes('The match context at the end of this brief is primary data'))
  assert.ok(b.includes('Byline "footshorts desk"'))
  assert.ok(!b.includes('saves a draft'), 'the Football Desk has no gate')
}
// Maps: Mapbox scrollytelling only with a public token; Leaflet + OpenStreetMap otherwise.
const pk = 'pk.eyJ1IjoidGVzdCJ9.test'
for (const app of ['vizmaya-fyi', 'footshorts'] as const) {
  const m = htmlStoryBrief({ siteUrl: 'https://vizmaya.fyi', app, mapboxToken: pk })
  assert.ok(m.includes('## Maps: Mapbox scrollytelling'), `${app}: maps section`)
  // The served page's injected token first, the brief's literal for local previews.
  assert.ok(m.includes(`mapboxgl.accessToken = window.MAPBOX_ACCESS_TOKEN || '${pk}'`))
  assert.ok(m.indexOf('## Maps') > m.indexOf('## Charts') && m.indexOf('## Maps') < m.indexOf('## Content'))
  assert.ok(m.includes('the sticky graphic is a map'))
  assert.ok(!m.includes("Don't use Mapbox"))
}
for (const mapboxToken of [null, '', 'sk.secret-token', 'not-a-token']) {
  const m = htmlStoryBrief({ siteUrl: 'https://vizmaya.fyi', mapboxToken })
  assert.ok(!m.includes('## Maps'), `no maps for ${mapboxToken}`)
  assert.ok(!m.includes('sk.secret-token'))
  assert.ok(m.includes("Don't use Mapbox") && m.includes('Leaflet') && m.includes('tile.openstreetmap.org'))
}

// No spin: none of it.
assert.ok(!viz.includes('## Your assignment') && !viz.includes('Research stub'))

// Story formats. The default (and an explicit 'scroll') is the scroll brief.
assert.equal(htmlStoryBrief({ siteUrl: 'https://vizmaya.fyi/', format: 'scroll' }), viz)
assert.ok(viz.includes('## Motion and scroll animation') && !viz.includes('## Story format'))
const runtimes = {
  book: 'https://vizmaya.fyi/formats/book@1',
  board: 'https://vizmaya.fyi/formats/board@1',
  deck: 'https://vizmaya.fyi/formats/deck@1',
  collage: 'https://vizmaya.fyi/formats/collage@1',
  quiz: 'https://vizmaya.fyi/formats/quiz@1',
  trail: 'https://vizmaya.fyi/formats/trail@1',
  duel: 'https://vizmaya.fyi/formats/duel@1',
  mystery: 'https://vizmaya.fyi/formats/mystery@1',
}
for (const format of ['book', 'board', 'deck', 'collage', 'quiz', 'trail', 'duel', 'mystery'] as const) {
  // From a preview deployment, with a Mapbox token: neither leaks into a paged brief.
  const b = htmlStoryBrief({ siteUrl: 'https://vizmaya-git-x.vercel.app', format, mapboxToken: pk })
  const at = (h: string) => b.indexOf(h)
  assert.ok(at('## Story format:') > at('## Icons and flags') && at('## Story format:') < at('## Charts'), `${format}: section order`)
  // The scroll format's sections give way to the format's own.
  assert.ok(!b.includes('## Motion and scroll animation') && !b.includes('## Maps') && !b.includes('mapboxgl'), `${format}: no scroll sections`)
  assert.ok(!b.includes('data-step'), `${format}: no data-step`)
  // The hosting contract asks for the format tag; the runtime is always the production site's.
  assert.ok(b.includes(`<meta name="vizmaya:format" content="${format}">`))
  assert.ok(b.includes(`${runtimes[format]}.css`) && b.includes(`${runtimes[format]}.js`))
  assert.ok(!b.includes('vercel.app/formats'))
  assert.ok(b.includes('POST https://vizmaya-git-x.vercel.app/api/html-stories?slug=<slug>'))
  assert.ok(b.includes(`https://vizmaya.fyi/formats/examples/${format === 'duel' || format === 'mystery' ? 'solar-system' : 'odyssey'}-${format}.html`))
  assert.ok(b.includes('### Charts and numbers: animate on enter') && b.includes('Story.charts.'))
  assert.ok(b.includes('data-unit'))
  assert.ok(b.includes('## Before you post') && b.indexOf('## Before you post') < at('## Posting'))
}
assert.ok(htmlStoryBrief({ siteUrl: 'https://vizmaya.fyi', format: 'book' }).includes('One idea per page.'))

// The recap (vizf1): the replay, cues, its own example; no scroll sections, no maps of its own.
{
  const r = htmlStoryBrief({ app: 'vizf1', siteUrl: 'https://vizf1.com', format: 'recap' })
  assert.ok(r.includes('## Story format: a race recap') && r.includes('This story is a race recap'))
  assert.ok(r.includes('<meta name="vizmaya:format" content="recap">'))
  assert.ok(r.includes('https://www.vizf1.com/formats/recap@1.css') && r.includes('https://www.vizf1.com/formats/recap@1.js'))
  assert.ok(r.includes('https://www.vizf1.com/formats/examples/austria-2024-recap.html'))
  assert.ok(r.includes('data-session') && r.includes('data-lap') && r.includes('data-at') && r.includes('data-cam') && r.includes('data-focus'))
  assert.ok(r.includes('Replay moments'))
  assert.ok(!r.includes('## Motion and scroll animation') && !r.includes('mapboxgl'))
  assert.ok(r.includes("The 3D replay is the race's map"))
  assert.ok(!/\\`/.test(r), 'no double-escaped backticks')
}
assert.ok(htmlStoryBrief({ siteUrl: 'https://vizmaya.fyi', format: 'deck' }).includes('One idea per slide.'))
assert.ok(htmlStoryBrief({ siteUrl: 'https://vizmaya.fyi', format: 'board' }).includes('data-pin-to'))

// The collage: the paper kit, stop-motion, stamps for how firm a claim is; works on every site.
{
  const c = htmlStoryBrief({ siteUrl: 'https://vizmaya.fyi', format: 'collage' })
  assert.ok(c.includes('## Story format: a cut-out collage') && c.includes('This story is a cut-out collage'))
  assert.ok(c.includes('One idea per scene.'))
  assert.ok(c.includes('The paper kit') && c.includes('Stop-motion, not easing') && c.includes('Say how firm it is'))
  assert.ok(c.includes('.stamp') && c.includes('data-knot') && c.includes('Story.collage.add'))
  assert.ok(c.includes('--collage-board') && c.includes('data-surface="dark"'))
  assert.ok(c.includes('The cut-paper pieces follow the scroll; a registered chart doesn\'t.'))
  assert.ok(c.includes('a scene without a stamp'))
  const fs = htmlStoryBrief({ siteUrl: 'https://footshorts.com', app: 'footshorts', format: 'collage' })
  assert.ok(fs.includes('https://footshorts.com/formats/collage@1.js') && !fs.includes('vizmaya.fyi'))
}

// The quiz: questions with a key, explanations, estimates, a result in bands; works on every site.
{
  const q = htmlStoryBrief({ siteUrl: 'https://vizmaya.fyi', format: 'quiz' })
  assert.ok(q.includes('## Story format: a quiz') && q.includes('This story is a quiz'))
  assert.ok(q.includes('One idea per question.'))
  assert.ok(q.includes('class="q-intro"') && q.includes('data-start') && q.includes('class="q-result"'))
  assert.ok(q.includes('<li data-correct>') && q.includes('data-multi') && q.includes('data-shuffle'))
  assert.ok(q.includes('class="estimate"') && q.includes('data-tolerance') && q.includes('data-by'))
  assert.ok(q.includes('class="band" data-min="0"') && q.includes('data-topic') && q.includes('data-points'))
  assert.ok(q.includes('The explanation is the story') && q.includes('Accuracy is the game'))
  assert.ok(q.includes('quiz:complete') && q.includes('--quiz-right'))
  assert.ok(q.includes("waits\nfor the answer and plays when the explanation opens"))
  assert.ok(q.includes('a wrong answer key'))
  assert.ok(!/\\`/.test(q), 'no double-escaped backticks')
  const fs = htmlStoryBrief({ siteUrl: 'https://footshorts.com', app: 'footshorts', format: 'quiz' })
  assert.ok(fs.includes('https://footshorts.com/formats/quiz@1.js') && !fs.includes('vizmaya.fyi'))
}

// The trail game: a board of squares with effects, questions with a key, the pieces, a result; on every site.
{
  const t = htmlStoryBrief({ siteUrl: 'https://vizmaya.fyi', format: 'trail' })
  assert.ok(t.includes('## Story format: a trail game') && t.includes('This story is a trail game'))
  assert.ok(t.includes('class="t-intro"') && t.includes('data-start') && t.includes('class="t-result"') && t.includes('class="t-setup"'))
  assert.ok(t.includes('<ol class="squares">') && t.includes('data-at="13"') && t.includes('data-move="+5"') && t.includes('data-to="14"'))
  assert.ok(t.includes('data-skip') && t.includes('data-again') && t.includes('class="square question"') && t.includes('data-right="+3"'))
  assert.ok(t.includes('<ol class="players">') && t.includes('class="ph ph-wind sq-art"') && t.includes('data-when="win"'))
  assert.ok(t.includes('The board is the story') && t.includes('Only a square reached by the dice triggers'))
  assert.ok(t.includes('trail:complete') && t.includes('--trail-lift') && t.includes('data-exact'))
  assert.ok(t.includes('plays when its card opens') && t.includes('a board you haven\'t played'))
  assert.ok(t.includes('https://vizmaya.fyi/formats/examples/odyssey-trail.html'))
  assert.ok(!/\\`/.test(t), 'no double-escaped backticks')
  const fs = htmlStoryBrief({ siteUrl: 'https://footshorts.com', app: 'footshorts', format: 'trail' })
  assert.ok(fs.includes('https://footshorts.com/formats/trail@1.js') && !fs.includes('vizmaya.fyi'))
}

// The card duel: a deck of rows, stats with a direction, the rules, the simulated games; on every
// site, and on the sports sites it says what their match, race and game context deals.
{
  const d = htmlStoryBrief({ siteUrl: 'https://vizmaya.fyi', format: 'duel' })
  assert.ok(d.includes('## Story format: a card duel') && d.includes('This story is a card duel'))
  assert.ok(d.includes('class="d-intro"') && d.includes('data-start') && d.includes('class="d-result"') && d.includes('class="d-setup"'))
  assert.ok(d.includes('<ul class="d-stats">') && d.includes('<li data-stat="lap" data-low>') && d.includes('<ol class="cards">'))
  assert.ok(d.includes('<dd data-stat="width" data-value="5150">5,150 km</dd>') && d.includes('class="c-note"') && d.includes('class="c-kicker"'))
  assert.ok(d.includes('<ol class="players">') && d.includes('data-when="draw"') && d.includes('data-rounds'))
  assert.ok(d.includes('Every number is real') && d.includes('The lint plays the deck 300 times') && d.includes('No twins') && d.includes('No flat stats'))
  assert.ok(d.includes('duel:complete') && d.includes('--duel-win') && d.includes('data-bot="0.75"'))
  assert.ok(d.includes('a deck you haven\'t played') && d.includes('change a stat, never a number'))
  assert.ok(d.includes('https://vizmaya.fyi/formats/examples/solar-system-duel.html') && d.includes("the Solar System's planets and big moons as a card duel"))
  assert.ok(!d.includes('What to deal here'), 'vizmaya has no match context to deal from')
  assert.ok(!/\\`/.test(d), 'no double-escaped backticks')
  const fs = htmlStoryBrief({ siteUrl: 'https://footshorts.com', app: 'footshorts', format: 'duel' })
  assert.ok(fs.includes('https://footshorts.com/formats/duel@1.js') && !fs.includes('vizmaya.fyi'))
  assert.ok(fs.includes('What to deal here') && fs.includes('a row of the league table'))
  assert.ok(htmlStoryBrief({ siteUrl: 'https://vizf1.com', app: 'vizf1', format: 'duel' }).includes('a\n  card a driver'))
  assert.ok(htmlStoryBrief({ siteUrl: 'https://viznba.com', app: 'viznba', format: 'duel' }).includes("the box score's player lines"))
}

// The mystery card: the duel's deck, clues in rank order, written clues, the rules, the simulated games.
{
  const d = htmlStoryBrief({ siteUrl: 'https://vizmaya.fyi', format: 'mystery' })
  assert.ok(d.includes('## Story format: a mystery card game') && d.includes('This story is a mystery card game'))
  assert.ok(d.includes('class="m-intro"') && d.includes('data-start') && d.includes('class="m-result"') && d.includes('class="m-setup"'))
  assert.ok(d.includes('<ul class="d-stats">') && d.includes('<ol class="cards">') && d.includes('<ol class="c-clues">'))
  assert.ok(d.includes('The deck is written exactly as a card duel') && d.includes('Written clues: two or three a card') && d.includes('Never name\n  the card'))
  assert.ok(d.includes('data-when="solo"') && d.includes('data-rounds="5"') && d.includes('data-bot="0.6"'))
  assert.ok(d.includes('mystery:complete') && d.includes('--mystery-right') && d.includes('The lint plays the deck 300 times'))
  assert.ok(d.includes('https://vizmaya.fyi/formats/examples/solar-system-mystery.html') && d.includes("the Solar System's planets and big moons as a mystery card game"))
  assert.ok(!d.includes('What to deal here') && !/\\`/.test(d))
  const fs = htmlStoryBrief({ siteUrl: 'https://footshorts.com', app: 'footshorts', format: 'mystery' })
  assert.ok(fs.includes('https://footshorts.com/formats/mystery@1.js') && fs.includes('What to deal here** (as for a card duel)'))
}

// Travel's board: a day on a corkboard, strung to the day's map (a chart, with a
// Mapbox Static Images picture under it given a token), its own example.
{
  const tb = htmlStoryBrief({ app: 'travel', siteUrl: 'https://protrip-git-x.vercel.app', format: 'board', mapboxToken: pk })
  assert.ok(tb.includes('## Story format: a pinned board') && tb.includes("a traveller's corkboard"))
  assert.ok(tb.includes('https://protrip.vismay.xyz/formats/board@1.css') && tb.includes('https://protrip.vismay.xyz/formats/board@1.js'))
  assert.ok(tb.includes('<meta name="travel:trip"'))
  assert.ok(tb.includes('data-pin-to="map:<n>"') && tb.includes('Story.charts.route') && tb.includes('data-target-sm'))
  assert.ok(tb.includes('api.mapbox.com/styles/v1/mapbox/light-v11/static/') && tb.includes(`window.MAPBOX_ACCESS_TOKEN || '${pk}'`))
  assert.ok(!tb.includes('mapboxgl') && !tb.includes('## Maps') && !tb.includes('## Motion and scroll animation'))
  assert.ok(tb.includes("The day's map is a chart on the board's paper sheet"))
  assert.ok(tb.includes('new-york-2026-day-3-board') && tb.includes('apps/travel/web/content/html-stories/new-york-2026-day-3-board.html'))
  assert.ok(tb.includes('https://protrip.vismay.xyz/formats/examples/odyssey-board.html'))
  assert.ok(tb.includes('a stop card without a string'))
  assert.ok(!/\\`/.test(tb), 'no double-escaped backticks')
  // No token: no static picture, the schematic is the map; never a secret token.
  for (const mapboxToken of [null, 'sk.secret-token']) {
    const nt = htmlStoryBrief({ app: 'travel', siteUrl: 'https://protrip.vismay.xyz', format: 'board', mapboxToken })
    assert.ok(nt.includes('**No live map.**') && !nt.includes('static/<lng>') && !nt.includes('sk.secret-token'))
  }
  // Other sites' boards and travel's other formats are unchanged.
  assert.ok(!htmlStoryBrief({ siteUrl: 'https://vizmaya.fyi', format: 'board', mapboxToken: pk }).includes('corkboard'))
  assert.ok(!htmlStoryBrief({ app: 'travel', siteUrl: 'https://protrip.vismay.xyz', format: 'deck' }).includes('corkboard'))
}
// footshorts runtimes come from footshorts.com.
const fsBook = htmlStoryBrief({ siteUrl: 'https://footshorts.com', app: 'footshorts', format: 'book' })
assert.ok(fsBook.includes('https://footshorts.com/formats/book@1.js') && !fsBook.includes('vizmaya.fyi'))

// An "Explain like I'm 5" spin swaps the randomizer's format for a picture story, for any randomizer that has the lens.
// The Frontier Desk draws from AI Daily's papers: a two-paper pool stands in for dc_papers.
const frontierPool = frontierPoolFromRows(
  [
    { arxiv_id: '2610.00001', title: 'Sparse attention at a million tokens', area: 'infer', tags: ['attention'], bench: 'RULER', baseline: 61, result: 70, unit: 'pts', importance: 4, published_at: '2026-10-03T00:00:00Z' },
    { arxiv_id: '2610.00002', title: 'Cheaper attention kernels', area: 'infer', tags: ['attention'], importance: 3, published_at: '2026-09-20T00:00:00Z' },
  ],
  [],
  { asOf: '2026-10-05T12:00:00Z', windowDays: 365 },
)
// The Curious Desk draws from approved claims: a two-claim pool stands in for curious_claim_pool.
const curiousPool = curiousPoolFromRows(
  [
    { id: '00000000-0000-4000-8000-00000000c001', text: 'Disco Dancer (1982) drew about 60.9 million admissions in its 1984 Soviet release.', kind: 'number', era: 'late-20th', theme: 'film-tv', region: 'europe', year_from: 1984, grade: 'A', score: 0.86, flags: [], evidence_quote: 'about 60.9 million Soviet viewers bought tickets to Disco Dancer in 1984', approved_at: '2026-11-04T00:00:00Z', document_id: 'd1', source_id: 'gdelt', document_title: 'Disco Dancer: the Indian film 60 million Soviets queued for', publisher: 'rbth.com', canonical_url: 'https://rbth.com/arts/2026/11/03/disco-dancer-ussr-60-million', published_at: '2026-11-03T14:15:00Z', n_sources: 3, n_groups: 3, n_primary: 1, n_derived: 1, n_contradicts: 0, entities: ['Disco Dancer', 'Soviet Union'] },
    { id: '00000000-0000-4000-8000-00000000c002', text: 'The Soviet government used the song Jimmy Jimmy Aaja to identify foreign spies.', kind: 'anecdote', era: 'late-20th', theme: 'film-tv', region: 'europe', year_from: 1985, grade: 'D', score: 0.03, flags: ['anonymous-repetition', 'unverified-popular'], evidence_quote: 'the former Soviet government could identify spies with the song', is_anonymous: true, is_hearsay: true, approved_at: '2026-11-04T00:00:00Z', document_id: 'd2', source_id: 'gdelt', document_title: "How Mithun's Jimmy Jimmy became a Soviet spy test", publisher: 'rediff.com', canonical_url: 'https://rediff.com/movies/report/mithun-jimmy-jimmy-soviet-spies/20261103.htm', published_at: '2026-11-03T09:00:00Z', n_sources: 3, n_groups: 1, n_primary: 0, n_derived: 2, n_contradicts: 0, entities: ['Jimmy Jimmy Aaja', 'Soviet Union', 'KGB'] },
  ],
  new Map(),
  { asOf: '2026-11-04T12:00:00Z' },
)
// A Ledger spin's brief: the autopsy format, the legal-status ladder in the protocol and the page rules, the stub at the end.
{
  const now = new Date('2026-10-05T12:00:00Z')
  const drawn = draw({ randomizer: 'ledger', seed: 5, now })
  const spin = { ...drawn, id: '00000000-0000-4000-8000-0000000000ad', seed: '00000005', status: 'spun', heroInsight: null, researchMd: null, createdAt: now.toISOString() } as Pick<
    SpinRecord,
    'id' | 'seed' | 'randomizer' | 'subject' | 'createdAt' | 'reels' | 'status' | 'heroInsight' | 'researchMd'
  >
  const b = htmlStoryBrief({ siteUrl: 'https://vizmaya.fyi', spin })
  assert.ok(b.includes('## Format: autopsy brief with charts'))
  assert.ok(b.includes('Randomizer: Ledger. Format: Autopsy brief with charts.'))
  assert.ok(b.includes('8. Use the legal-status ladder in every claim about wrongdoing'))
  assert.ok(b.includes('Name a living person as a wrongdoer only where a conviction'))
  assert.ok(b.includes('Autopsy series rules:'))
  assert.ok(b.includes('A human approves the hero insight for Ledger spins'), 'Ledger is gated')
  assert.ok(b.includes('## 4. Missed signals ledger') && b.includes('## Legal note'), 'the research stub is appended')
  assert.ok(!b.includes('\u2014'), 'no em dash')
}

for (const randomizer of ['hundred', 'evidence', 'frontier', 'curious'] as const) {
  const now = new Date('2026-10-05T12:00:00Z')
  const drawn = draw({ randomizer, seed: 5, now, frontierPool, curiousPool })
  const spin = {
    ...drawn,
    subject: { ...drawn.subject, lens: { name: "Explain like I'm 5", description: 'For a five-year-old.' } },
    id: '00000000-0000-4000-8000-0000000000ac',
    seed: '00000005',
    status: 'spun',
    heroInsight: null,
    researchMd: null,
    createdAt: now.toISOString(),
  } as Pick<SpinRecord, 'id' | 'seed' | 'randomizer' | 'subject' | 'createdAt' | 'reels' | 'status' | 'heroInsight' | 'researchMd'>
  const b = htmlStoryBrief({ siteUrl: 'https://vizmaya.fyi', spin })
  assert.ok(b.includes('## Format: picture story for a five-year-old'), `${randomizer}: eli5 format`)
  assert.ok(b.indexOf('**Reader: a five-year-old (required).**') < b.indexOf('## Your assignment'), `${randomizer}: banner first`)
  assert.ok(!b.includes('## Format: influence profile') && !b.includes('## Format: landmark paper') && !b.includes('## Format: study note') && !b.includes('## Format: evidence explainer') && !b.includes('## Format: paper explainer') && !b.includes('## Format: claim check'))
  assert.ok(!b.includes('End with a "Sources and claims log" section') && b.includes('"For grown-ups" card'))
  assert.ok(b.includes('Write the script for the same five-year-old'))
  assert.ok(b.includes('20 words or fewer each'))
  // The research protocol is unchanged: the claims log still gets built.
  assert.ok(b.includes('Build the claims log first'))
  // Two insights, a stand-in table, one precedence line, and the picture story's own modules.
  assert.ok(b.includes('STORY INSIGHT') && b.includes('STAND-IN TABLE') && b.includes('| Stand-in | Real thing | Claim row |'), `${randomizer}: insight split and stand-in table`)
  assert.ok(b.includes('format > reader > tone > house rules') && b.indexOf('format > reader > tone') < b.indexOf('## Your assignment'), `${randomizer}: precedence`)
  assert.ok(!b.includes('## Photography and media') && !b.includes('## Maps') && !b.includes('Wikimedia Commons.') && !b.includes('Mapbox'), `${randomizer}: no photo or map modules`)
  assert.ok(b.includes('## Pictures') && b.includes('Background `#fff8ec`') && !b.includes("Background `#0a0e14`"), `${randomizer}: light palette`)
  const humorous = htmlStoryBrief({ siteUrl: 'https://vizmaya.fyi', spin, tone: 'humorous' })
  assert.ok(humorous.includes('gentle silliness') && !humorous.includes('sardonic columnist'), `${randomizer}: kids tone`)
  assert.ok(b.includes('valid ending, not a failure'), `${randomizer}: hand-back ending`)
  // Another lens keeps the usual format.
  const other = htmlStoryBrief({ siteUrl: 'https://vizmaya.fyi', spin: { ...spin, subject: drawn.subject } })
  if ((drawn.subject as { lens: { name: string } }).lens.name !== "Explain like I'm 5") assert.ok(!other.includes('picture story'), `${randomizer}: other lens`)
}

// A Curious Desk spin's brief prints the grade, counts lineages and carries the claim rules; a grade D spin says "repeated".
{
  const now = new Date('2026-11-04T12:00:00Z')
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const drawn = draw({ randomizer: 'curious', seed, now, curiousPool })
    const spin = { ...drawn, id: '00000000-0000-4000-8000-0000000000cd', seed: '00000001', status: 'spun', heroInsight: null, researchMd: null, createdAt: now.toISOString() } as Pick<SpinRecord, 'id' | 'seed' | 'randomizer' | 'subject' | 'createdAt' | 'reels' | 'status' | 'heroInsight' | 'researchMd'>
    const b = htmlStoryBrief({ siteUrl: 'https://vizmaya.fyi', spin })
    const subject = drawn.subject as { claim: { grade: string | null; text: string }; lens: { name: string } }
    assert.ok(b.includes(`Grade ${subject.claim.grade}`), 'the grade is in the brief')
    assert.ok(b.includes('Count lineages, not articles'), 'the lineage rule')
    assert.ok(b.includes("The desk's grade is computed"), 'the claim rules')
    assert.ok(b.includes(subject.claim.text))
    if (subject.lens.name !== "Explain like I'm 5") assert.ok(b.includes('## Format: claim check with charts'))
    if (subject.claim.grade === 'D') assert.ok(b.includes('never as something that happened'))
  }
}

// A spin brief suggests the paged format its kind of story suits, unless it already is one.
{
  const now = new Date('2026-10-05T12:00:00Z')
  const spin = {
    ...draw({ randomizer: 'epics', seed: 7, now }),
    id: '00000000-0000-4000-8000-0000000000ab',
    seed: '00000007',
    status: 'spun',
    heroInsight: null,
    researchMd: null,
    createdAt: now.toISOString(),
  } as Pick<SpinRecord, 'id' | 'seed' | 'randomizer' | 'subject' | 'createdAt' | 'reels' | 'status' | 'heroInsight' | 'researchMd'>
  const scroll = htmlStoryBrief({ siteUrl: 'https://vizmaya.fyi', spin })
  assert.ok(scroll.includes('## Story format\n') && scroll.includes('format=book'))
  assert.ok(scroll.indexOf('## Story format\n') < scroll.indexOf('## The hosting contract'))
  const book = htmlStoryBrief({ siteUrl: 'https://vizmaya.fyi', spin, format: 'book' })
  assert.ok(!book.includes('## Story format\n') && book.includes('## Story format: a book'))
  assert.ok(book.indexOf('## Format:') < book.indexOf('## Story format: a book'))
}

// Tone: straight is the default and adds nothing; humorous adds its section
// after the content rules, with the site's own targets, and keeps accuracy.
{
  assert.ok(!viz.includes('## Tone'))
  assert.equal(htmlStoryBrief({ siteUrl: 'https://vizmaya.fyi', tone: 'straight' }), viz)
  const funny = htmlStoryBrief({ siteUrl: 'https://vizmaya.fyi', tone: 'humorous' })
  assert.ok(funny.includes('## Tone: humorous and sarcastic (required)'))
  // Set up front, never contradicted by the plain-voice line, and checked before posting.
  assert.ok(funny.indexOf('Voice: humorous and sarcastic (required)') < funny.indexOf('## The hosting contract'))
  assert.ok(!funny.includes('Write plainly. No hype.'))
  assert.ok(funny.includes('read the headline, dek, section headings and chart titles aloud'))
  const funnyFs = htmlStoryBrief({ siteUrl: 'https://footshorts.com', app: 'footshorts', tone: 'humorous' })
  assert.ok(!funnyFs.includes('plain, specific, no hype'))
  assert.ok(funny.indexOf('## Content') < funny.indexOf('## Tone') && funny.indexOf('## Tone') < funny.indexOf('## Before you post'))
  assert.ok(funny.includes('Accuracy is not part of the joke'))
  assert.ok(htmlStoryBrief({ siteUrl: 'https://footshorts.com', app: 'footshorts', tone: 'humorous' }).includes('VAR'))
  assert.equal(parseHtmlStoryTone(null), 'straight')
  assert.equal(parseHtmlStoryTone('humorous'), 'humorous')
  assert.equal(parseHtmlStoryTone('snarky'), null)
}

console.log('brief: ok')

// Style tokens: a picked style survives the trip through ?style= / storyStyle.
{
  const colors = { background: '#111111', surface: '#222222', text: '#EEEEEE', muted: '#999999', accent: '#FF4346', accent2: '#00AAFF', teal: '#00CCAA' }
  const pool = stylePoolFromStories([
    { slug: 'alpha', title: 'Alpha', theme: { colors, fonts: { serif: 'Fraunces', sans: 'Inter', mono: 'JetBrains Mono' } } },
    { slug: 'beta', title: 'Beta', theme: { colors: { ...colors, accent: '#00FF00' }, fonts: { serif: 'Lora', sans: 'Manrope', mono: 'IBM Plex Mono' } } },
  ])
  const drawn = storyStyleFromPool(pool, { palette: 'alpha', fonts: 'beta' })!
  assert.equal(styleToken(drawn), 'story:alpha,beta')
  assert.deepEqual(parseStoryStyleToken('story:alpha,beta'), { palette: 'alpha', fonts: 'beta' })
  assert.deepEqual(parseStoryStyleToken('story:alpha'), { palette: 'alpha', fonts: 'alpha' })
  assert.equal(parseStoryStyleToken('story:Bad Slug'), null)
  assert.equal(styleToken(storyStyleFromPool(pool, { palette: 'beta', fonts: 'beta' })), 'story:beta')
  assert.equal(storyStyleFromPool(pool, { palette: 'gone', fonts: 'beta' }), null)
  assert.equal(styleToken(null), null)
  const team = entityStoryStyle({ kind: 'team', slug: 'lille-osc', name: 'Lille OSC', style: { palette: drawn.palette, fonts: drawn.fonts } })
  assert.equal(styleToken(team), 'team:lille-osc')

  // An edited style: no token, and the brief carries its exact values.
  const edited = customStoryStyle({ palette: { ...drawn.palette, accent: '#ABCDEF' }, fonts: { serif: 'Playfair Display', sans: 'Inter', mono: 'Space Mono' } }, 'the house style')
  assert.equal(styleToken(edited), null)
  const editedBrief = htmlStoryBrief({ siteUrl: 'https://vizmaya.fyi', style: edited })
  assert.ok(editedBrief.includes('set by the editor for this page'), 'custom: intro')
  assert.ok(editedBrief.includes('Accent `#ABCDEF`'), 'custom: accent')
  assert.ok(editedBrief.includes('Playfair Display for headlines'), 'custom: fonts')
  assert.ok(!editedBrief.includes('picked at random'), 'custom: not a draw')
}

// The landmark work picker switches to a work the award documents cite.
{
  const protocol = researchProtocolSection({ id: 'x', randomizer: 'landmark', createdAt: '2026-10-05T00:00:00Z', subject: { randomizer: 'landmark', award: { name: 'A' }, lens: { name: 'x' } } } as unknown as Parameters<typeof researchProtocolSection>[0])
  assert.ok(protocol.includes('switch to the cited work they emphasise most, and record why'), 'landmark: automatic switch rule')
}
console.log('brief eli5 extras: ok')
