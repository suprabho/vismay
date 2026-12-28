/**
 * The brief an agent reads before writing an HTML story. Admin's HTML stories
 * tabs have a "Copy agent brief" button that hands this to any chat agent; the
 * MCP server returns it from `get_html_story_brief`; each site serves it at
 * /api/html-stories/brief.
 *
 * One brief per app (./apps): the hosting contract and the craft rules are the
 * same everywhere, the house style, the chrome and the posting targets are the
 * site's own, footshorts briefs can carry a match context (facts,
 * timeline, insights, commentary, schedules and tables for the matches the
 * story is about — built server-side, see ./footshortsBrief), and vizf1 briefs
 * a race context (classifications, lap-by-lap timing, telemetry and standings
 * for the sessions and drivers the story is about — see ./vizf1Brief), and
 * viznba briefs a game context (box scores from ESPN for the games the story
 * is about — see ./viznbaBrief), and travel briefs a trip context (the
 * itinerary and the curated photos' URLs for the trip or day the story is
 * about — see ./travelBrief). Travel stories are private to their trip, so
 * the travel brief also asks for the trip tag and is about the travellers'
 * own photos rather than sourced ones.
 *
 * A brief can also carry a randomizer spin (@vismay/randomizer): the topic
 * the Desk, Atlas or Epics randomizer drew for vizmaya, the Football Desk
 * drew for footshorts or the NBA Desk drew for viznba, with its research
 * protocol, deliverables, output format, reel script rules and quality
 * checklist (a Football Desk spin's brief also carries the match context for
 * its fixtures, an NBA Desk spin's the box scores of its games). The spin's
 * sections live in the randomizer package; this file only decides where
 * they go. Without a spin the brief is unchanged.
 *
 * Maps are Mapbox scrollytelling when the deployment has a public Mapbox token
 * (./mapbox: HTML_STORIES_MAPBOX_TOKEN, else NEXT_PUBLIC_MAPBOX_TOKEN): the
 * brief hands the agent that token and the sticky-map pattern, and the served
 * page gets the same token injected (./branding), which the story prefers.
 * Without one the brief falls back to Leaflet with OpenStreetMap tiles and
 * D3-geo (not MapLibre: in the sandbox's opaque origin its worker drops every
 * message, so it never loads a tile).
 *
 * A brief is for one story format (./formats): the scrolling page by default,
 * or a book, a board, a deck, a cut-out collage, a quiz, a trail game, a card duel, a mystery card game or (vizf1) a race recap. For
 * those, the scroll-specific sections
 * (motion and scroll animation, the Mapbox sticky map) give way to the
 * format's own (./formatBrief): its hosted runtime, its authoring contract
 * and frame, and charts that animate when their unit is entered.
 *
 * Photography is asked for, not just allowed: openly licensed images first
 * (Wikimedia Commons, Openverse, public-domain archives), AI illustration only
 * where nothing real fits, every image credited, and hosted on the story-assets
 * bucket through the token-gated assets endpoint (./assetsApi).
 *
 * Keep it about outcomes and constraints, not a component catalogue: the whole
 * point of this pipeline is that the agent designs the page itself.
 */

import { STORY_CATEGORIES } from './categories'
import { getFontImportUrl } from '@vismay/content-source/getFontImports'
import {
  assignmentSection,
  chartRules,
  checklistSection,
  contentSection as spinContentSection,
  deliverablesSection,
  eli5Banner,
  eli5ContentSection,
  formatSection,
  isEli5Spin,
  postingLines,
  PRECEDENCE_LINE,
  reelScriptSection,
  researchAppendix,
  researchProtocolSection,
  type BriefSpin,
} from '@vismay/randomizer/spinBrief'
import { DEFAULT_HTML_STORY_APP, HTML_STORY_APP_META, type HtmlStoryApp } from './apps'
import { formatChecks, formatHeading, formatHintSection, formatTitle, storyFormatSection } from './formatBrief'
import { MAPBOX_TOKEN_GLOBAL, storyMapboxToken } from './mapbox'
import { FORMAT_META_NAME, HTML_STORY_FORMAT_META, type AuthorableHtmlStoryFormat } from './formats'
import { MAX_HTML_BYTES, THEME_META_NAME, TRIP_META_NAME, themeMetaContent, type ThemeColors } from './meta'
import { HOUSE_PALETTES } from './houseStyles'
import { isLightPalette, type StoryStyle } from './styles'

export { HOUSE_PALETTES }
import { editorialHubPath } from './seo'
import {
  applyToneToVoice,
  kidsToneBanner,
  kidsToneChecks,
  kidsToneSection,
  toneBanner,
  toneChecks,
  toneSection,
  type HtmlStoryTone,
} from './tone'

export interface BriefOptions {
  /** e.g. https://vizmaya.fyi */
  siteUrl: string
  /** Which site the story is for. Default vizmaya-fyi. */
  app?: HtmlStoryApp
  /**
   * A palette + font trio drawn from an existing story (see ./styles). Replaces
   * the house style in the brief. Omit for the house style.
   */
  style?: StoryStyle | null
  /**
   * Source material appended to the brief as its last section — for footshorts
   * the match context (see @vismay/content-source/footshortsMatchBrief's
   * buildMatchContext), for vizf1 the race context (@vismay/f1-viz's
   * buildRaceContext), for viznba the game context (./viznbaBrief's
   * buildGameContext). Markdown; its headings are demoted under the brief's.
   */
  context?: string | null
  /**
   * A logged randomizer spin for this app (Desk, Atlas, Epics on vizmaya; the
   * Football Desk on footshorts; the NBA Desk on viznba): the brief gains the assignment, research
   * protocol, deliverables, output format, reel script and checklist
   * sections, and ends with the spin's research file (or its stub).
   */
  spin?: BriefSpin | null
  /**
   * A public Mapbox token (`pk.…`) to hand the agent for scrollytelling maps.
   * Omit to use the configured one (./mapbox); null for no Mapbox
   * (the brief then points at Leaflet + OpenStreetMap). Anything that isn't a public token is
   * ignored: the brief is served publicly, so a secret `sk.` token must never
   * reach it.
   */
  mapboxToken?: string | null
  /**
   * The story format: 'scroll' (default) or a runtime-driven format ('book',
   * 'board', 'deck', 'collage', 'quiz', 'trail', 'duel', 'mystery', and on vizf1 'recap') built on the site's hosted runtime.
   */
  format?: AuthorableHtmlStoryFormat | null
  /**
   * The story's voice (./tone): 'straight' (default) or 'humorous', which adds
   * a "Tone" section asking for a wry, sarcastic voice under the same
   * accuracy rules.
   */
  tone?: HtmlStoryTone | null
}

/** Pinned with the repo's own mapbox-gl dependency. */
const MAPBOX_GL_VERSION = '3.21.0'

/**
 * A picture story for a child sets its own palette: a light, bright page,
 * not the dark editorial one the house styles share. Used unless the style
 * drawn for the story is already a light page.
 */
export const ELI5_PALETTE: ThemeColors = {
  background: '#fff8ec',
  surface: '#ffffff',
  text: '#2b2540',
  muted: '#6f6a85',
  line: '#f0e3cc',
  accent: '#ff6b4a',
  accent2: '#5b6cff',
  teal: '#22b8a0',
}

const ELI5_STYLE = `Style for a picture story (the format sets the palette; it overrides the house style's dark page):
- A light, bright page. Background \`#fff8ec\`, surface \`#ffffff\`, text \`#2b2540\`, muted \`#6f6a85\`, hairlines \`#f0e3cc\`.
- Accent \`#ff6b4a\` (the one colour that means "look here"), secondary \`#5b6cff\`, teal \`#22b8a0\`. Flat, round, friendly shapes with thick outlines; no gradients or texture that muddy a drawing.
- Type: Fraunces or any round, friendly serif for headlines and the story words, Inter for the grown-ups card. Story words 28px or larger on a phone, line-height 1.4.
- Keep these colours for the same things in every picture, so the stand-in is recognisable from beat to beat.`


const HOUSE_STYLE: Record<HtmlStoryApp, string> = {
  'vizmaya-fyi': `House style (use it unless the story clearly wants its own look):
- Background \`#0a0e14\`, surface \`#111820\`, text \`#e0ddd5\`, muted \`#5a6a70\`, hairlines \`#1a2830\`.
- Accent \`#D85A30\` (the one colour that means "look here"), secondary \`#534AB7\`, teal \`#1D9E75\`.
- Type: Fraunces for headlines and big numbers, Inter for body, JetBrains Mono for
  labels, axes and data (all on Google Fonts). Body 18–20px, line-height 1.6,
  measure 60–70 characters.`,
  footshorts: `House style (the footshorts app's own look; use it unless the story clearly wants its own):
- A dark page. Background \`#0B0B0F\`, surface \`#16161D\`, text \`#F4F4F5\`, muted \`#8E8E99\`, hairlines \`#24242E\`.
- Accent \`#F26A3C\` (the brand orange-red: the one colour that means "look here"),
  secondary \`#C2410C\`, green \`#00D26A\` (the app's "live" pop — use it sparingly, for
  what is happening now or went right).
- Team colours are allowed on top of these, but only for the two or three teams
  the story is about, and only where a bar, line or badge stands for that team.
- Type: Forum for headlines and big numbers, Space Grotesk for body, Space Mono for
  labels, axes and data (all on Google Fonts:
  \`https://fonts.googleapis.com/css2?family=Forum&family=Space+Grotesk:wght@400;500;600;700&family=Space+Mono:wght@400;700&display=swap\`).
  Body 18–20px, line-height 1.6, measure 60–70 characters.`,
  vizf1: `House style (the VizF1 app's own "paddock" look; use it unless the story clearly wants its own):
- A dark page. Background \`#0b0d12\`, surface \`#13161d\`, text \`#f5f5f5\`, muted \`#8e8e99\`, hairlines \`#1f2330\`.
- Accent \`#ff4346\` (the brand coral red: the one colour that means "look here"),
  secondary \`#A855F7\` (purple: on a timing screen it means the fastest of the
  session, so keep it for fastest laps and sectors), teal \`#2DD4BF\`.
- Team colours are allowed on top of these, but only for the drivers and teams
  the story is about, and only where a line, bar or badge stands for that car.
  Two drivers from one team share a colour: tell them apart with a dashed line
  or a lighter tint, and label both.
- Tyre compounds always wear their own colours: soft \`#E8002D\`, medium
  \`#FFD12E\`, hard \`#F0F0EC\`, intermediate \`#43B02A\`, wet \`#0067AD\`.
- Type: Saira for headlines, big numbers and body (it has a width axis: set
  headlines condensed and heavy, italic for the big numbers), Martian Mono for
  lap times, labels, axes and data (all on Google Fonts:
  \`https://fonts.googleapis.com/css2?family=Saira:ital,wdth,wght@0,75..125,100..900;1,75..125,100..900&family=Martian+Mono:wdth,wght@75..112.5,100..800&display=swap\`).
  Body 18–20px, line-height 1.6, measure 60–70 characters.`,
  viznba: `House style (the VizNBA app's own look; use it unless the story clearly wants its own):
- A dark page. Background \`#0b0d12\`, surface \`#13161d\`, text \`#f5f5f5\`, muted \`#8e8e99\`, hairlines \`#1f2330\`.
- Accent \`#ff8a3d\` (the brand orange: the one colour that means "look here"),
  secondary \`#ff4d4f\` (the app's live red: keep it for what is happening now, a
  run against, a loss), teal \`#2DD4BF\`.
- Team colours are allowed on top of these, but only for the two or three teams
  the story is about, and only where a line, bar or badge stands for that team.
  Use the team colour the game context gives (it is tinted to read on the dark
  background), and grey for the rest of the league.
- Type: Saira for headlines, big numbers and body (it has a width axis: set
  headlines condensed and heavy, scores and big numbers condensed), Martian Mono
  for scores, clocks, labels, axes and data, always with tabular numerals (all on
  Google Fonts:
  \`https://fonts.googleapis.com/css2?family=Saira:wdth,wght@75..125,100..900&family=Martian+Mono:wdth,wght@75..112.5,100..800&display=swap\`).
  Body 18–20px, line-height 1.6, measure 60–70 characters.`,
  travel: `House style (the trip scrapbook's own look; use it unless the trip clearly wants its own):
- A light page, warm paper. Background \`#f6f1e7\`, surface \`#fffdf8\` (cards, photo
  mounts), text \`#2b2419\`, muted \`#8a8172\`, hairlines \`#e2d9c8\`.
- Accent \`#c94f2c\` (terracotta: the one colour that means "look here", the route
  and the stop you're at), secondary \`#2c6bc9\` (postbox blue: transit, water),
  green \`#2ca089\` (parks, walking). The day colours the itinerary gives each day
  are allowed on top of these, for that day's route and markers only.
- Scrapbook touches are welcome but sparing: photos mounted like prints or
  polaroids with a slight tilt, a strip of tape, a ticket stub or a postmark
  for a time and place. They frame the photos and the words, never bury them.
- Type: Lora for headlines and big numbers, Manrope for body, Space Mono for
  times, distances, labels and data, and optionally Caveat for a handwritten
  note or two (all on Google Fonts:
  \`https://fonts.googleapis.com/css2?family=Lora:ital,wght@0,400..700;1,400..700&family=Manrope:wght@400..800&family=Space+Mono:wght@400;700&family=Caveat:wght@500;700&display=swap\`).
  Body 18–20px, line-height 1.6, measure 60–70 characters.`,
}

function styleSection(app: HtmlStoryApp, style: StoryStyle | null | undefined, eli5 = false): string {
  if (eli5 && !(style && isLightPalette(style.palette))) return ELI5_STYLE
  if (!style) return HOUSE_STYLE[app]
  const { palette: c, fonts } = style
  const kind = style.paletteFrom.kind
  const owner = kind === 'competition' ? 'that competition' : kind === 'team' ? 'that club' : null
  const from =
    style.paletteFrom.slug === style.fontsFrom.slug
      ? `the "${style.paletteFrom.title}" story`
      : `existing stories (colours from "${style.paletteFrom.title}", type from "${style.fontsFrom.title}")`
  const intro = kind === 'custom'
    ? `Style for this story, set by the editor for this page. Use it instead of the house style:`
    : owner
    ? `Style for this story: the ${style.paletteFrom.title} style, set for ${owner}
so every story about it shares one look. Use it instead of the house style:`
    : `Style for this story. It was picked at random from ${from}
so this page gets its own look. Use it instead of the house style:`
  const status = [
    c.positive && `positive \`${c.positive}\``,
    c.amber && `warning \`${c.amber}\``,
    c.red && `negative \`${c.red}\``,
  ].filter(Boolean)
  const fontsUrl = getFontImportUrl(fonts)
  return `${intro}
- ${isLightPalette(c) ? 'A light page' : 'A dark page'}. Background \`${c.background}\`, surface \`${c.surface}\`, text \`${c.text}\`, muted \`${c.muted}\`${c.line ? `, hairlines \`${c.line}\`` : ''}.
- Accent \`${c.accent}\` (the one colour that means "look here"), secondary \`${c.accent2}\`, tertiary \`${c.teal}\`.${status.length ? `\n- Status colours: ${status.join(', ')}.` : ''}
- Type: ${fonts.serif} for headlines and big numbers, ${fonts.sans} for body, ${fonts.mono} for
  labels, axes and data${fontsUrl ? ` (Google Fonts: \`${fontsUrl}\`)` : ''}. Body 18–20px, line-height 1.6,
  measure 60–70 characters.
- Keep these exact values. Use tints and shades of them for extra chart steps;
  don't introduce new hues.`
}

/**
 * The "Listening" section: once a story is published, every ${unit} is voiced
 * (./audio) and the page gets a Listen player. Travel stories get no audio.
 */
function listenSection(unit: string): string {
  return `## Listening

Once the story is published, each ${unit} is read aloud by a narrator and the
page gets a "Listen" button that plays it ${unit} by ${unit}. The voice reads a
${unit}'s headings, paragraphs, list items and quotes, in order; it skips
figures, captions, tables, charts and anything \`aria-hidden\`. So:
- Write every ${unit} so it makes sense heard, without its chart: the prose
  states the number the chart shows.
- To give a ${unit} a better spoken version, put it on the ${unit}'s element:
  \`data-narration="…"\` is read instead of its text.
- \`data-no-narrate\` on a ${unit} keeps it silent, and on an element inside one
  leaves that element out (a credits line, a run of map labels).${unit === 'section' ? `
- A scroll story's ${unit}s are its \`<section data-step>\` chapters, or else
  its outermost \`<section>\` elements: use one per idea.` : ''}`
}

/** The "icons and flags" section; footshorts adds club crests, vizf1 and viznba team marks. */
function iconsSection(app: HtmlStoryApp): string {
  const crests =
    app === 'viznba'
      ? `
- **Team logos and headshots: from the game context.** Each team in the game
  context comes with its logo URL and colour, and each leader with a headshot
  URL. Show the logo beside the team name in score lines, tables, stat cards and
  chart labels (\`<img src="…" alt="" width="20" height="20">\`, or an SVG
  \`<image>\` inside charts), and a headshot (cropped round) beside a player
  where the story is about that player. A logo or a face always sits beside the
  name, never instead of it; a team with no logo URL just gets its name. ESPN's
  logo URLs follow \`https://a.espncdn.com/i/teamlogos/nba/500/<abbr>.png\` if
  you need one the context doesn't carry.`
      : app === 'vizf1'
      ? `
- **Team marks and headshots: from the race context.** Each team in the race
  context comes with its logo URL and colour, and each driver with a headshot
  URL. The team marks are white glyphs: put them on a dark or team-coloured
  surface, never on white. Show the mark beside the team name in tables, stat
  cards and chart labels (\`<img src="…" alt="" width="20" height="20">\`, or an
  SVG \`<image>\` inside charts), and a headshot (cropped round) beside a driver
  where the story is about that driver. A mark or a face always sits beside the
  name, never instead of it; a team with no logo URL just gets its name.`
      : app === 'footshorts'
      ? `
- **Crests: from the match context.** Each team in the match context comes with
  its crest URL. Show the crest beside the team name in stat cards, table rows
  and chart labels (\`<img src="…" alt="" width="20" height="20">\`, or an SVG
  \`<image>\` inside charts), the way flags sit beside countries. A crest always
  sits beside the name, never instead of it, and a team with no crest URL just
  gets its name. For national teams use the flag instead of a crest.`
      : ''
  const marksHeading = app === 'footshorts' ? ', crests' : app === 'vizf1' ? ', team marks' : app === 'viznba' ? ', team logos' : ''
  return `## Icons${marksHeading} and flags

Use ${app === 'vizmaya-fyi' ? 'both' : 'them'}. They make a page scannable, but they support the words and never replace them.

- **Icons: Phosphor.** Load
  \`https://cdn.jsdelivr.net/npm/@phosphor-icons/web@2.1.2/src/regular/style.css\`
  (swap \`regular\` for \`fill\` or \`duotone\` if you want those weights too), then
  write \`<i class="ph ph-trend-up" aria-hidden="true"></i>\`. Use them for section
  markers, stat cards, callouts and key-takeaway lists. Stick to one weight, and
  size them to the text they sit next to. Use no other icon set and no emoji.${crests}
- **Flags: flag-icons.** Whenever a country appears (a table row, a chart label,
  a stat card, a map callout${
    app === 'footshorts'
      ? ', a national team'
      : app === 'vizf1'
        ? ", a driver's nationality, a Grand Prix"
        : app === 'viznba'
          ? ", a player's home country, an international game"
          : app === 'travel'
            ? ', a border crossing, a flight'
            : ''
  }), show its flag next to its name. Load
  \`https://cdn.jsdelivr.net/npm/flag-icons@7.5.0/css/flag-icons.min.css\` and write
  \`<span class="fi fi-in"></span>\` (ISO 3166-1 alpha-2, lowercase; add \`fis\`
  for a square flag). Inside SVG charts, use
  \`<image href="https://cdn.jsdelivr.net/npm/flag-icons@7.5.0/flags/4x3/in.svg">\`
  (or \`flags/1x1/\` for round markers). Never use emoji flags: Windows shows them
  as two letters. A flag always sits beside the country name, never instead of it.`
}

/**
 * The "Photography and media" section: real images under open licences first,
 * AI illustration only where nothing real fits, every one credited, and the
 * assets endpoint (./assetsApi) to host them on the story-assets bucket.
 */
function mediaSection(app: HtmlStoryApp, site: string, unit: string): string {
  if (app === 'travel') return travelMediaSection(site, unit)
  const subjects =
    app === 'footshorts'
      ? 'the ground, the players, the city, the trophy, the crowd'
      : app === 'vizf1'
        ? 'the circuit, the cars, the drivers, the garage, the grandstands'
        : app === 'viznba'
          ? 'the arena, the players, the coaches, the city, the crowd'
          : 'the place, the people, the object, the machine, the landscape'
  const photoRules =
    app === 'footshorts'
      ? `
- **Football photos.** Players, managers and grounds come from Wikimedia
  Commons under CC BY or CC BY-SA only. Never take them from club sites,
  broadcasters or agencies (Getty, AP, Reuters, PA, Shutterstock), even
  "for illustration". Never generate an image of a real player, manager or
  match moment. A good Commons photo of the ground beats a bad one of the player.`
      : app === 'vizf1'
        ? `
- **F1 photos.** Drivers, cars and circuits come from Wikimedia Commons under
  CC BY or CC BY-SA only (the headshot URLs in the race context are fine for
  small portraits). Never take images from formula1.com, team sites,
  broadcasters or agencies (Getty, Motorsport Images, XPB, LAT), even "for
  illustration". Never generate an image of a real driver, a real car livery
  or a race moment. A good Commons photo of the circuit beats a bad one of the car.`
        : app === 'viznba'
          ? `
- **NBA photos.** Players, coaches and arenas come from Wikimedia Commons under
  CC BY or CC BY-SA only (the headshot URLs in the game context are fine for
  small portraits). Never take images from nba.com, team sites, broadcasters or
  agencies (Getty, AP, NBAE, USA Today), even "for illustration". Never generate
  an image of a real player, a real jersey or a game moment. A good Commons
  photo of the arena beats a bad one of the player.`
          : ''
  return `## Photography and media

A data story is not only charts. When it has real ${subjects}, show them.

- **How many.** A hero image near the top, then roughly one image or short
  video every two or three ${unit}s, interleaved with the charts rather than
  bunched together. Each one shows something the words and charts don't; if it
  only decorates, leave it out.
- **Where they come from, in this order:**
  1. **Wikimedia Commons.** Search with
     \`https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search&gsrnamespace=6&gsrsearch=<terms>&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=1600\`.
     The licence is in \`extmetadata.LicenseShortName\`, the author in \`Artist\`.
  2. **Openverse.** \`https://api.openverse.org/v1/images/?q=<terms>&license=cc0,pdm,by,by-sa\`
     returns each image's licence, creator, source page and a ready-made attribution.
  3. **Public-domain archives:** NASA, NOAA, USGS, ESA (CC BY-SA), the Library of
     Congress, national archives and museums' open-access collections.
  4. **AI-generated illustration**, only when nothing real fits (see below).
- **Call these APIs from a shell** (\`curl\`, \`fetch\`), not a web-page reader:
  page readers often refuse API hosts. Send a descriptive User-Agent such as
  \`-A "vismay-html-stories/1.0 (+${site})"\`; Commons answers
  429 to a bare one. If one source fails, try the next before deciding there
  are no images, and say exactly what you tried and what each returned.
- **Licences you may use:** CC0, Public Domain Mark, CC BY, CC BY-SA. Not NC
  (non-commercial) or ND (no derivatives), and never Unsplash, Pexels, stock
  libraries, news agencies, or an image you found through a search engine
  without a licence on its source page.
- **Credit every image** in its \`<figcaption>\`: title or subject, author,
  source link, licence link, e.g. "Photo: Jane Doe / Wikimedia Commons,
  <a href=\"https://creativecommons.org/licenses/by-sa/4.0/\">CC BY-SA 4.0</a>".
  List them again under "Sources & method".
- **AI images are illustration, never evidence.** Use them for ideas, moods
  and section openers. Never draw a photorealistic image of a real person, a
  real event, a real document or anything the reader could take for a record
  of what happened. Caption each one "Illustration: AI-generated". Prompt in
  the story's palette and one consistent style (e.g. "flat risograph print,
  two inks, #D85A30 on #0a0e14") so every illustration in the story looks like
  part of the same set.${photoRules}
- **Host them on ${site.replace(/^https?:\/\//, '')}** so they never vanish from under the page:
  - MCP: \`save_story_image\` copies an image from its https URL (pass the credit
    and licence); \`generate_story_image\` makes an AI illustration.
  - HTTP: \`POST ${site}/api/html-stories/assets?slug=<slug>\` with
    \`Authorization: Bearer $HTML_STORIES_TOKEN\` and JSON
    \`{"fromUrl": "https://…", "credit": "…", "license": "CC BY-SA 4.0"}\` or
    \`{"generate": {"prompt": "…", "aspectRatio": "16:9"}}\` (1:1, 16:9, 9:16,
    4:3 or 3:4), or the image bytes with their \`Content-Type\`.
    \`GET\` the same URL lists what the slug already has.
  - Both return a permanent https \`url\`: use it in the page. Use the slug
    you will post the story under. If you can't call either, link the
    original file URL directly (Commons \`upload.wikimedia.org\` URLs are fine
    to link).
  - An image you made in another tool (Magnific/Freepik, Midjourney, DALL-E,
    Replicate) comes back on a signed link that expires within hours or days:
    always copy it in with \`fromUrl\` (or \`save_story_image\`) first. Publishing
    refuses a page that links a signed or expiring URL.
- **Markup.** \`<figure><img src="https://…" alt="…" width="1600" height="900"
  loading="lazy" decoding="async"><figcaption>…</figcaption></figure>\`. The
  hero is not lazy. Alt text says what the image shows, not "image of".
  Set \`width\`/\`height\` (or \`aspect-ratio\`) so nothing jumps as images load,
  and \`object-fit: cover\` for crops. Video: \`<video autoplay muted loop
  playsinline poster="…">\` with an mp4 \`<source>\`, under ~10 seconds, no
  sound needed to follow it. Under reduced motion, don't autoplay: show the poster.
- **Treatment.** Full-bleed for the hero and for big moments; inside the text
  column otherwise. A slow scroll-linked zoom or a duotone in the palette is
  fine; no filters that make a photo hard to read.
- **Cover.** The hero (cropped to 1200×630) is usually the right \`og:image\`: it is
  the story's cover on listing cards. Link previews get a card the site makes on
  publish from a screenshot of your page's first screen, so make that screen count.`
}

/**
 * Travel's "Photography and media": the trip's own photos and clips, which
 * the trip context lists with their URLs, are the story. Outside images are
 * for what the travellers didn't shoot, under the same licence rules.
 */
function travelMediaSection(site: string, unit: string): string {
  return `## Photography and media

A trip story is the travellers' own photos and clips. Show them generously.

- **Where they come from.** The trip context at the end of this brief lists
  the trip's curated photos and videos stop by stop, each with its URL and
  caption. They are already hosted (the story-assets bucket); link them by
  those URLs, exactly as given. Never re-host, crop into a new file or
  base64 them.
- **Choose, don't dump.** Pick the best two to five per stop (more where the
  day lingered), with a clear hero for the cover. Skip near-duplicates,
  blurred frames and screenshots. Look at a photo before you build a spread
  around it: if you can fetch an image, do; the file name and caption only
  say where it was taken.
- **How many.** A hero image at the top, then photos in every ${unit} that
  has them: this is a photo story with words, not a text with pictures.
- **Video.** A clip from the context plays as \`<video autoplay muted loop
  playsinline poster="…">\` with an mp4 \`<source>\`, one at a time, no sound
  needed. Under reduced motion, don't autoplay: show the poster (a photo of
  the same stop).
- **Outside images** only for what the travellers didn't shoot (an old map,
  a building's history), and only openly licensed: Wikimedia Commons or
  Openverse, CC0, Public Domain, CC BY or CC BY-SA, credited in a
  \`<figcaption>\` and under "About these photos". Never stock libraries or
  news agencies, and no AI images of the places or people on the trip: the
  page is a record of a real trip.
- **Credit.** The trip's own photos need no per-image credit; a short note
  at the end ("Photos and video by the travellers, <month year>") covers them.
- **Hosting anything new** (an outside image you're allowed to use): MCP
  \`save_story_image\` with \`app: "travel"\`, or \`POST ${site}/api/html-stories/assets?slug=<slug>\`
  with \`Authorization: Bearer $HTML_STORIES_TOKEN\` and JSON
  \`{"fromUrl": "https://…", "credit": "…", "license": "CC BY-SA 4.0"}\`.
- **Markup.** \`<figure><img src="https://…" alt="…" width="1600" height="1200"
  loading="lazy" decoding="async"><figcaption>…</figcaption></figure>\`. The
  hero is not lazy. Alt text says what the photo shows ("The Manhattan Bridge
  from the DUMBO pier at first light"), not "photo of". Phone photos are
  often portrait: give each frame its real aspect ratio, or \`object-fit:
  cover\` with a crop that keeps the subject.
- **Let people look closer.** A tap on a photo opening it large (a simple
  lightbox: a button, Esc closes, focus returns) suits a trip story.
- **Share card.** The hero is the right \`og:image\`. The page is private, so
  link previews only show for people who already have the link.`
}

/** The "Maps" section: Mapbox scrollytelling, given a public token. */
function mapsSection(app: HtmlStoryApp, token: string): string {
  const places =
    app === 'footshorts'
      ? "a title race's away days, a club's scouting map, a tournament's host cities"
      : app === 'vizf1'
        ? "a season's calendar across continents, the flyaway swing, where the circuits sit"
        : app === 'viznba'
          ? "a road trip across time zones, where a roster's players come from, the league's map of markets"
          : app === 'travel'
            ? "the day's route stop by stop, a city's neighbourhoods, the flight in and the train out"
            : 'a trade route, a river basin, where the plants or the outbreaks cluster'
  return `## Maps: Mapbox scrollytelling

When the story happens somewhere (${places}), tell that part on a Mapbox map
that moves as the reader scrolls. Skip it when the place is incidental: a map
that only shows where a country is doesn't earn a screen.

Setup:
- Load \`https://api.mapbox.com/mapbox-gl-js/v${MAPBOX_GL_VERSION}/mapbox-gl.js\` and
  \`https://api.mapbox.com/mapbox-gl-js/v${MAPBOX_GL_VERSION}/mapbox-gl.css\`.
- Token: \`mapboxgl.accessToken = window.${MAPBOX_TOKEN_GLOBAL} || '${token}'\`,
  exactly like that. The site sets \`window.${MAPBOX_TOKEN_GLOBAL}\` on the posted page
  before your scripts run, so a rotated token reaches your map without a
  re-post; the literal is the same public token, for your local preview. Read
  the token this way everywhere you need it (the fallback image below too). If
  tiles don't load in a local preview, check the posted draft before changing
  anything: the token may only allow the site.
- Basemap: \`mapbox://styles/mapbox/dark-v11\` on a dark page, \`light-v11\` on a
  light one. On \`style.load\`, pull it toward your palette with
  \`setPaintProperty\` (land and background to your background and surface,
  water a shade of them, roads and POI labels hidden, place labels small and
  muted) so your data is the brightest thing on screen.
- \`projection: 'globe'\` for a story that crosses continents, \`'mercator'\` for a
  city or a region.
- Keep the Mapbox logo and attribution visible: the terms require it.
- The sandbox has no storage and no Cache API. Mapbox GL copes and falls back to
  the network; a one-off console warning about its cache is expected, not a bug.

The pattern:
- **One map, sticky.** One map per page, reused by every step (browsers cap
  WebGL contexts). It sits in a \`position: sticky; top: 0; height: 100svh\`
  container and the text steps scroll past it as cards on your surface colour.
  Desktop: a 360–420px text column beside the map. Phones: the map fills the
  screen and the cards pass over it, one step per screen.
- **Chapters.** Each step is \`<section data-step data-chapter="…">\` and maps to
  one chapter in a JS array: a camera (\`center\`, \`zoom\`, \`pitch\`, \`bearing\`)
  plus at most one data change (show a layer, highlight a feature, extend a
  route). One step, one move, one point.
- **Trigger.** IntersectionObserver (a step is active when it crosses the middle
  of the viewport) or Scrollama. On enter, \`map.flyTo({ ...camera, padding,
  duration: 2000, essential: true })\`. Scrolling back up replays the earlier
  chapter, so each chapter sets the whole state it needs, not a diff.
- **Padding.** Pass \`padding\` to \`flyTo\` so the subject lands in the visible part
  of the map, not under the text card: left or right padding beside the desktop
  column, bottom padding on phones.
- **Scroll stays the page's.** \`interactive: false\`, so the map never eats a
  scroll or a swipe. If you want a free-explore map, put it after the
  scrollytelling, with \`cooperativeGestures: true\`.
- **Data.** GeoJSON inline in the page or from an absolute https URL. Add every
  source and layer once, on \`load\`, at zero opacity, and let chapters fade them
  with \`setPaintProperty\` (\`fill-opacity\`, \`line-opacity\`, \`circle-opacity\`)
  rather than adding and removing layers. Grow routes with \`lineMetrics: true\`
  and an animated \`line-trim-offset\`. A step entered before \`load\` fires is
  applied when it does.
- **Colour and labels.** The chart rules hold: accent for the subject, grey for
  context, features labelled on the map rather than in a legend (a small key in
  the card is fine for a colour scale), flags beside country names.
- **Reduced motion.** \`jumpTo\` instead of \`flyTo\`, and routes appear whole.
- **Fallback.** Give the map container a background image from the Static
  Images API at the first chapter's camera
  (\`https://api.mapbox.com/styles/v1/mapbox/<your basemap>/static/<lng>,<lat>,<zoom>,<bearing>,<pitch>/1280x1280@2x?access_token=<token>\`,
  set from a small inline script before mapbox-gl.js loads, with the token read
  as above), so a failed map script or no WebGL still shows the place, and write each step so
  it reads on its own.
- **Check it.** At 375×812, scroll through every step: the step's subject is on
  screen and not under its card, and labels don't collide.`
}

/** The scroll format's motion section (a paged format has its own; see ./formatBrief). */
function motionSection(app: HtmlStoryApp, mapbox: string | null): string {
  return `## Motion and scroll animation

Animate on scroll. The page should feel alive as the reader moves through it:
- **Reveal**: text blocks, stat cards and charts fade in and rise 16–24px as they
  enter the viewport (400–700ms, ease-out, once only). Stagger siblings by ~80ms.
- **Charts build when seen**: bars grow from zero, lines draw from left to right,
  points and labels follow. Start this when the chart scrolls into view, not on
  page load.
- **Big numbers count up** to their value when they appear.
- **Scrollytelling** when the data has a sequence: a sticky graphic with text
  steps that change it. Mark each step \`<section data-step>\`.${
    mapbox ? ' When the sequence moves through places, the sticky graphic is a map (see Maps).' : ''
  }${
    app === 'footshorts'
      ? `
  A match timeline is exactly this: the scoreline, xG race or momentum graphic
  stays put while the goals, cards and substitutions step past it.`
      : app === 'vizf1'
        ? `
  A race is exactly this: the running-order chart (position by lap) or the gap
  chart stays put while the start, the stops, the safety car and the overtakes
  step past it, each step highlighting its laps.`
        : app === 'viznba'
          ? `
  A game is exactly this: the score-margin chart (the lead by minute) stays put
  while the runs, the quarters, the timeouts and the closing possessions step
  past it, each step highlighting its stretch of the clock.`
          : app === 'travel'
            ? `
  A day of travel is exactly this: the map stays put while the stops step
  past it, the route growing from one to the next, each step with its time,
  its photos and how you got there.`
            : ''
  }

How to build it:
- IntersectionObserver is enough; GSAP ScrollTrigger is fine for richer sequences.
  Animate only \`transform\` and \`opacity\`.
- Content is visible by default. Hide elements for their reveal only after your
  script runs (e.g. it adds \`class="js"\` to \`<html>\` and your CSS keys off
  \`.js\`), so a script failure never leaves a blank page.
- Under \`prefers-reduced-motion: reduce\`, show everything in its final state
  with no movement.
- Keep it calm: motion should guide the eye to the point, not decorate.`
}

/**
 * A headline that names who and what, the way a reader would search for it.
 * Travel has none: its stories are private to a trip, so its brief has no
 * Search section.
 */
const SEARCH_HEADLINES: Record<Exclude<HtmlStoryApp, 'travel'>, { good: string; bad: string; slug: string }> = {
  'vizmaya-fyi': {
    good: 'How Europe refilled its gas storage before winter',
    bad: 'Filling up',
    slug: 'europe-gas-storage-refill-winter',
  },
  footshorts: {
    good: "How Arsenal's set pieces decided the title race",
    bad: 'Dead balls, live dreams',
    slug: 'arsenal-set-pieces-title-race',
  },
  vizf1: {
    good: "Verstappen's Monza tyre gamble, lap by lap",
    bad: 'The gamble',
    slug: 'verstappen-monza-tyre-strategy',
  },
  viznba: {
    good: "Why the Celtics' three-point volume stalled in the playoffs",
    bad: 'Cold from deep',
    slug: 'celtics-three-point-volume-playoffs',
  },
}

/**
 * How a story gets found: people search for names, events and questions, so
 * the title, description, h1 and slug carry them. The server adds the
 * canonical, JSON-LD and any missing social tags (./seo); this is what only
 * the author can write.
 */
function searchSection(app: Exclude<HtmlStoryApp, 'travel'>, site: string, hubPath: string): string {
  const h = SEARCH_HEADLINES[app]
  return `## Search (should)

Most readers will arrive from a search or a shared link, not the home page.
The server adds the canonical URL, structured data and any social tags you
leave out; these are the parts only you can write.

- \`<title>\` (≤ 60 characters) names the subject first: the people, team,
  event or place, then the angle. "${h.good}", not "${h.bad}". Keep a clever
  line for the deck under the headline.
- \`<meta name="description">\`: 120–160 characters that answer the headline's
  question with the story's key number or finding. It is the search snippet.
- One \`<h1>\` that matches the title (it can be longer), then \`<h2>\`s for
  sections that read as the questions the story answers.
- The story's text is real text in the markup: every finding a chart shows is
  also said in a sentence, and no headline or number exists only inside a
  canvas, SVG or image.
- Name things in full the first time (full names, competition, season), then
  shorten. Searchers type full names.
- Link two or three earlier ${site}/s/<slug> stories or ${site}${hubPath}
  where they help the reader, with descriptive link text (never "here").
- The slug names the subject too: \`${h.slug}\`, not a pun or a date code.
`
}

/** A picture story's title and slug are a child's question, not a search-first name. */
function eli5SearchSection(): string {
  return `## Search (should)

A picture story is found by a grown-up and read by a child, so the format wins
over the usual "name the subject first" rule:
- \`<title>\` and the \`<h1>\` are the child's question ("Why did the toy boat sink?"),
  and the real subject is named in the grown-ups card and the description.
- \`<meta name="description">\`: 120–160 characters for the grown-up, naming the
  real person or idea and what the story shows.
- Every beat's words are real text in the markup, and each picture has alt text
  that says what it shows.
- The slug names the real subject (not the question), so the link still means something.
`
}

/** A picture story draws its own pictures: no photo hunt, no uploads. */
function eli5PicturesSection(): string {
  return `## Pictures

Every picture is drawn, inline SVG or CSS, in the story's palette: flat, round,
friendly, thick outlines. No stock or Commons photos, no AI-generated images and
no uploads, so no token or assets endpoint is needed.
- A real portrait or document image is optional, small, in beat 3 or the grown-ups
  card, openly licensed and credited in its caption, linked from its source's https URL.
- Alt text says what the picture shows, in plain words.
- Under reduced motion, show every picture in its final state.
- \`og:image\`: an absolute https URL, 1200×630. A drawn picture cannot be hosted
  from inside the page, so say in your hand-back note which cover image to render and upload.`
}

/** A picture story has no charts section: at most one picture count, in the format. */
function eli5ChartsSection(): string {
  return `## Charts

None, beyond the format's one picture count (five boats, three sink). No axes, no
legends, no source lines under a beat; the grown-ups card carries the sources.`
}

function vizf1ContentSection(hasContext: boolean): string {
  const meta = HTML_STORY_APP_META.vizf1
  const contextRules = hasContext
    ? `- **The race context at the end of this brief is your primary source.** Every
  position, lap time, gap, speed, stop and points total comes from it, verbatim:
  never round a lap time to make two drivers level, move a stop to another lap,
  or claim a record or a season trend the context does not show. If a figure you
  want is not in the context, say so in the page rather than inventing it.
- Lead with WHY the result happened (a faster car, a better strategy, a safety
  car that fell kindly, a slow stop), then the laps in the order they happened,
  then what it did to the standings.
- Compare like with like. Pace comes from clean laps only (the context marks
  them; out-laps, in-laps, the opening lap and safety-car laps are slow by
  design), and only within one session: never compare a lap time at one circuit
  with a lap time at another. Across races, compare positions, points, gaps to
  the session's best and head-to-heads, which the context gives you.
- Telemetry (speed traps, throttle, sectors) describes what the car did, not why.
  Say "carried 6 km/h more through the speed trap", not "had a better engine".
- A driver who changed team between the sessions is one person with two cars:
  say which car each result came in.`
    : `- Every number has a source. If the brief carries no race context, build the
  page from the sources you are given and link every figure to one.`
  return `## Content

${contextRules}
- Sources & method: end with a short section of links — the VizF1 pages for
  the races, plus "Timing data: FastF1 (F1 live timing) and OpenF1" for laps,
  telemetry and results, and say that the standings are computed from those
  results when you show them.
- Byline "${meta.desk}" plus the date.
- Write like a good race report, not a press release: plain, specific, no hype.
  Lead with the finding.`
}

function viznbaContentSection(hasContext: boolean): string {
  const meta = HTML_STORY_APP_META.viznba
  const contextRules = hasContext
    ? `- **The game context at the end of this brief is your primary source.** Every
  score, quarter, stat line and record comes from it, verbatim: never round a
  shooting percentage to make a point, move a run to another quarter, or claim a
  record or a season trend the context does not show. If a figure you want is
  not in the context, say so in the page rather than inventing it.
- Lead with WHY the result happened (a 14-0 run, a shooting night, the
  turnovers, the minutes a star sat), then the game in the order it happened,
  then what it does to the standings.
- Compare like with like: per game or per 100 possessions, regular season with
  regular season, playoffs with playoffs. One game is a sample of one; say so
  before you build a trend on it.
- Box scores describe what happened, not why. Say "shot 4 of 19 from three",
  not "went cold because of the travel".`
    : `- Every number has a source. If the brief carries no game context, build the
  page from the sources you are given and link every figure to one.`
  return `## Content

${contextRules}
- Sources & method: end with a short section of links — the VizNBA game pages
  for the games, plus "Box scores: ESPN" and NBA.com for stats and standings.
- Byline "${meta.desk}" plus the date.
- Write like a good game story, not a press release: plain, specific, no hype.
  Lead with the finding.`
}

function travelContentSection(hasContext: boolean): string {
  const contextRules = hasContext
    ? `- **The trip context at the end of this brief is your primary source.** Stop
  names, times, places, coordinates, notes and captions come from it. If the
  editor's notes give the day as it really went (a stop skipped, the train
  instead of the walk), they win over the plan. Never invent what happened at
  a stop: if all you have is the plan and the photos, describe what the
  photos show and keep the rest to the place itself.`
    : `- Write only what you know happened. If the brief carries no trip context,
  ask for the itinerary and the photo URLs rather than inventing them.`
  return `## Content

${contextRules}
- Past tense, first person plural, the voice of the people who were there
  ("we took the F", "one sandwich between us, still too much"). Warm and
  specific; no travel-brochure adjectives, no hype.
- Follow the day in order. Each stop gets its time, a short paragraph, its
  photos, and how the travellers got to the next one when the context says.
- Numbers are welcome when they are real (steps, kilometres, stops, hours):
  big standalone figures on the cover or the closing spread.
- No "Sources & method" section: end with the day's totals and a short note
  on the photos instead.
- Byline: the context's (e.g. "A travel scrapbook"), else "${HTML_STORY_APP_META.travel.desk}", plus the date.`
}

function contentSection(app: HtmlStoryApp, hasContext: boolean): string {
  const meta = HTML_STORY_APP_META[app]
  if (app === 'vizf1') return vizf1ContentSection(hasContext)
  if (app === 'viznba') return viznbaContentSection(hasContext)
  if (app === 'travel') return travelContentSection(hasContext)
  if (app !== 'footshorts') {
    return `## Content

- Every number has a source. End with a "Sources & method" section of links.
- Byline "${meta.desk}" plus the date.
- Write plainly. No hype. Lead with the finding.`
  }
  const contextRules = hasContext
    ? `- **The match context at the end of this brief is your primary source.** Every
  scoreline, minute, scorer, stat and table row comes from it, verbatim: never
  round a score, move a goal to another minute, or derive a season claim the
  context does not make (quote an Opta insight instead). If a figure you want is
  not in the context, say so in the page rather than inventing it.
- Lead with WHY the result happened (17 shots for 1.8 xG is a different story
  from 4 shots for 1.8 xG), then the moments in the order the timeline gives them,
  then what it means for the table and the fixtures to come.
- Paraphrase the commentary; never present it as someone's quoted words.
- Link each match to its footshorts match page (the URL is in the context).`
    : `- Every number has a source. If the brief carries no match context, build the
  page from the sources you are given and link every figure to one.`
  return `## Content

${contextRules}
- Sources & method: end with a short section of links — the footshorts match
  pages, plus "Opta via theanalyst.com match centre" for the stats, insights and
  commentary, and "football-data.org" for fixtures and tables.
- Byline "${meta.desk}" plus the date.
- Write like a good match report, not a press release: plain, specific, no hype.
  Lead with the finding.`
}

/** A Football Desk spin's brief carries match context: how the page uses it. */
const FOOTSHORTS_SPIN_CONTEXT_RULES = [
  'The match context at the end of this brief is primary data: every scoreline, minute, scorer, stat and table row comes from it verbatim. Never round a score or derive a season claim it does not make.',
  'Paraphrase the commentary; never present it as someone\'s quoted words. Link each match to its footshorts match page (the URL is in the context).',
  'Credit "Opta via theanalyst.com match centre" for the stats, insights and commentary, and "football-data.org" for fixtures and tables.',
]

/** An NBA Desk spin's brief carries box scores: how the page uses them. */
const VIZNBA_SPIN_CONTEXT_RULES = [
  'The game context at the end of this brief is primary data: every score, quarter and stat line comes from it verbatim. Never round a percentage or derive a season claim it does not make.',
  'Link each game to its VizNBA game page (the URL is in the context).',
  'Credit "Box scores: ESPN" for the games, and NBA.com for any stat or standing you add.',
]

/** The rules a spin's appended context brings, per site. */
const SPIN_CONTEXT_RULES: Partial<Record<HtmlStoryApp, string[]>> = {
  footshorts: FOOTSHORTS_SPIN_CONTEXT_RULES,
  viznba: VIZNBA_SPIN_CONTEXT_RULES,
}

/** An OCW Desk spin's brief carries no context, only a resource to read: how the page uses it. */
const OCW_SPIN_RULES = [
  'The OCW resource in the assignment is the primary source for what the page explains: read it end to end, cite it by page, slide or timestamp, and link both it and its course page from the page.',
  'The page must stand without the PDF or video: a reader who never opens the resource still gets the idea, the numbers and the credit.',
  'OCW is CC BY-NC-SA 4.0: the credit line in the assignment goes on the page as written, and nothing on the page is sponsored or sold.',
]

/** A Landmark Desk spin's brief carries an award and either the work it names or the contribution it rewards: how the page uses them. */
const LANDMARK_SPIN_RULES = [
  'The assignment sets the focus. A work spin explains the work the award names: read it end to end, cite it by page, figure, theorem or chapter. A contribution spin explains what the citation rewards (a body of work or a result): the lead readings are its evidence, cited the same way. A Literature (book) spin reads one representative book as the way into a body of writing. Link the work or readings (free-to-read copies where there are) and the laureate page from the page.',
  'The official motivation or citation goes on the page verbatim, in quotation marks, attributed to the awarder; never paraphrase it inside quotation marks or alter it.',
  'Only a title the award\'s own record names is called the prize-winning work. A lead reading is called a lead reading; the page never argues that it won, and never treats its not having won as a finding.',
  'Prize and work metadata are CC0 (Nobel Prize Outreach, Wikidata, OpenAlex): credit them as the assignment says, link to nobelprize.org and the publisher, and never rehost a paper, a book or a Nobel document.',
  'A novel, poem or play still in copyright is quoted a few lines at most, attributed to the edition, page and translator; a reading of it (a theme, what a passage means) is the page\'s argument and is said as one, with the critics it draws on named.',
]

/** A 100 Desk spin's brief carries a ranked person and their live profile: how the page uses them. */
const HUNDRED_SPIN_RULES = [
  "The rank is Michael Hart's argument, not a fact: attribute it (\"Hart ranks\", \"Hart argues\") and test it against the record. His book is copyrighted: paraphrase it, quote a phrase at most, and cite the edition and page.",
  'The profile in the assignment (Wikidata dates and places, the Wikipedia summary, the pageviews) is where research starts, not a source to cite on its own: the life on the page comes from primary and scholarly sources. The Wikipedia text is CC BY-SA and never goes on the page.',
  'A portrait is a Wikimedia Commons file under its own licence: hotlink it credited, as its file page says, or draw none. A person the assignment says not to depict is never shown, in any image or illustration.',
  'Wikidata and pageviews data are CC0: credit them as the assignment says.',
]

/** An Evidence Desk spin's brief carries one study from the annotated collection and its citation record: how the page uses them. */
const EVIDENCE_SPIN_RULES = [
  "The collection's annotation is a lead, not a source: every number on the page comes from the paper itself (page, table or figure), and the page links the paper, never a press release or news story about it.",
  'Say what the design allows and no more: "caused" only for a randomized or natural experiment, and only for its sample and period; "is linked to" for everything else. A preprint or working paper is labelled wherever its finding appears.',
  'Where the field disputes a finding, the strongest other side is on the page, stated fairly. Content about suicide or self-harm follows safe-messaging guidance and ends with a crisis line.',
  'Citation counts are OpenAlex data (CC0): credit them as the assignment says, with the read date. A figure redrawn from a paper cites it; never paste a paper\'s figure.',
]

/** A Frontier Desk spin's brief carries one arXiv paper from AI Daily and its live record: how the page uses them. */
const FRONTIER_SPIN_RULES = [
  "AI Daily's gate fields (area, headline benchmark and numbers, compute, scale, what was released, why it matters) are a model's reading of the abstract: leads, not sources. Every number on the page comes from the paper itself (table or figure, and the version read), and the page links the arXiv page, never a press release or a post about it.",
  'An arXiv paper is a preprint: label it wherever its result appears, and report its claims as the authors\' ("the authors report") until a replication or a peer-reviewed version confirms them. A benchmark number goes on the page with its baseline and setting.',
  'Any figure about compute, energy, chips or money that the paper does not state names its public source and every assumption. Citation counts are OpenAlex data (CC0): credit them with the read date. Redraw a figure from the paper with a citation; never paste it.',
]

/** A Curious Desk spin's brief carries one approved claim with its grade, evidence quote and lineages: how the page uses them. */
const CURIOUS_SPIN_RULES = [
  "The desk's grade is computed from the sources found so far: print it with its meaning, and print the research's own grade beside it with the reason when they differ. A grade D or E claim is reported as repeated (\"it is widely said that\"), never as something that happened.",
  'Count lineages, not articles: sources that descend from one account (a wire story and its reprints, a book and the articles quoting it, an interview and its retellings) are one source on the page and in the lineage chart.',
  'The evidence quote (at most 300 characters) is the only verbatim text taken from the evidence document, and the page links the document itself and its archive copy, never a retelling of it. Anything else from a copyrighted source is paraphrased and cited.',
  'The supported core and the embellishment are told apart on the page, each with its grade and earliest source. A claim naming what may be a private living person sticks to the sourced record and may leave the name off. Citation and entity data are Crossref, Google Books and Wikidata (CC0): credit them as the assignment says.',
]

/** A Ledger spin's brief carries one past financial crime from the catalogue with its legal status and seed fields: how the page uses them. */
const LEDGER_SPIN_RULES = [
  'The legal status is on the page, beside the case name, with what it means, and every sentence about wrongdoing sits on its rung: proven with the judgment or order cited, settled with whether anything was admitted, otherwise "alleged" and attributed to the filing. An indictment, charge-sheet or complaint is an allegation; an attribution to a state or group is the named agency\'s claim.',
  'Name a living person as a wrongdoer only where a conviction or a regulator or court finding says so; otherwise describe the role. Give the accused party\'s account fairly. Never cite or guess at a suspicious activity report.',
  'Every amount says what it measures (defrauded, lost net of recoveries, laundered flow, fine, forfeiture, compensation, market value destroyed), in which currency, on what date and at what exchange rate; amounts of different kinds are compared, never added. A fine for weak controls is not a finding that a crime happened.',
  'The mechanism is told at red-flag level: what it looked like and who could have seen it, never a step-by-step method that would help someone evade controls. The catalogue\'s seed fields, note and links are leads: the page cites the official documents and court records the research found.',
]

function spinContextRules(spin: BriefSpin, app: HtmlStoryApp, hasContext: boolean): string[] {
  if (spin.randomizer === 'ledger') return LEDGER_SPIN_RULES
  if (spin.randomizer === 'curious') return CURIOUS_SPIN_RULES
  if (spin.randomizer === 'ocw') return OCW_SPIN_RULES
  if (spin.randomizer === 'landmark') return LANDMARK_SPIN_RULES
  if (spin.randomizer === 'hundred') return HUNDRED_SPIN_RULES
  if (spin.randomizer === 'evidence') return EVIDENCE_SPIN_RULES
  if (spin.randomizer === 'frontier') return FRONTIER_SPIN_RULES
  return hasContext ? (SPIN_CONTEXT_RULES[app] ?? []) : []
}

/** Demote `# ` and `## ` headings so the appended context nests under the brief's own. */
function demoteHeadings(markdown: string): string {
  return markdown.replace(/^(#{1,5}) /gm, (_m, hashes: string) => `${hashes}# `)
}

export function htmlStoryBrief({
  siteUrl,
  app = DEFAULT_HTML_STORY_APP,
  style,
  context,
  spin,
  mapboxToken,
  format,
  tone,
}: BriefOptions): string {
  const site = siteUrl.replace(/\/$/, '')
  const paged = format && format !== 'scroll' ? format : null
  // A paged format draws its maps as charts; the Mapbox sticky map is the scroll format's.
  const mapbox = paged ? null : storyMapboxToken(mapboxToken)
  // Travel's board lays a static Mapbox picture under the day's map chart, given a token.
  const travelBoard = app === 'travel' && paged === 'board'
  const hint = spin ? formatHintSection(spin.randomizer, format ?? 'scroll') : null
  const meta = HTML_STORY_APP_META[app]
  const siteName = site.replace(/^https?:\/\//, '')
  const hasContext = !!context?.trim()
  const eli5 = !!spin && isEli5Spin(spin)
  const storyPalette = eli5 && !(style && isLightPalette(style.palette)) ? ELI5_PALETTE : (style?.palette ?? HOUSE_PALETTES[app])
  // Precedence is stated once, near the top, whenever a format, a reader or a tone can clash with the generic rules.
  const precedence = spin || paged || tone === 'humorous' ? `\n> **Precedence:** ${PRECEDENCE_LINE}\n` : ''
  const toneBannerText = eli5 ? kidsToneBanner(tone) : toneBanner(tone)
  const assignment = spin
    ? `
${assignmentSection(spin)}

${researchProtocolSection(spin)}

${deliverablesSection(spin, site)}

${formatSection(spin)}
${hint ? `\n${hint}\n` : ''}`
    : ''
  const chrome =
    app === 'footshorts'
      ? `The only thing added is a slim Footshorts header (the mark and the app's
navigation) above your page and a Footshorts footer below it`
      : app === 'vizf1'
        ? `The only thing added is a slim VizF1 header (the flag mark and the app's
navigation) above your page and a VizF1 footer below it`
        : app === 'viznba'
          ? `The only thing added is a slim VizNBA header (the ball mark and the app's
navigation) above your page and a VizNBA footer below it`
          : app === 'travel'
            ? `It is private: only people with the trip's password can open it. The only
thing added is a slim Trips header (a compass mark and a link back to the
trip's journey map) above your page and a Trips footer below it`
            : `The only thing added is a slim vizmaya header (logo) above
your page and a vizmaya footer below it`
  const appMcp = app === 'vizmaya-fyi' ? '' : ` and \`app: "${app}"\``
  const storyKind =
    app === 'footshorts'
      ? 'football data story for Footshorts'
      : app === 'vizf1'
        ? 'Formula 1 data story for VizF1'
        : app === 'viznba'
          ? 'basketball data story for VizNBA'
          : app === 'travel'
            ? 'travel story (one trip, or one day of it) for the people it was shared with'
            : 'data story for vizmaya.fyi'
  const newsrooms =
    app === 'footshorts'
      ? ', The Athletic'
      : app === 'vizf1'
        ? ', The Race'
        : app === 'viznba'
          ? ', The Ringer'
          : app === 'travel'
            ? ', NYT Travel'
            : ''
  const [chartTitleGood, chartTitleBad] =
    app === 'footshorts'
      ? ['Arsenal had the ball, Chelsea had the chances', 'Possession and shots']
      : app === 'vizf1'
        ? ['Norris was faster on every stint but lost it in the pit lane', 'Lap times, laps 1–57']
        : app === 'viznba'
          ? ['The Knicks won the minutes Brunson sat', 'Score margin by minute']
          : app === 'travel'
            ? ['Most of the day was on foot', 'Distance by mode']
            : ['Exports doubled after 2019', 'Exports 2015–2024']
  const slugExample =
    app === 'footshorts'
      ? 'arsenal-chelsea-xg-gap-2026'
      : app === 'vizf1'
        ? 'norris-piastri-pit-wall-2026'
        : app === 'viznba'
          ? 'knicks-bench-minutes-2026'
          : app === 'travel'
            ? 'new-york-2026-day-3'
            : 'india-solar-boom-2026'
  const sourceTables =
    app === 'vizf1'
      ? 'timing and telemetry tables'
      : app === 'viznba'
        ? 'box scores (ESPN)'
        : app === 'travel'
          ? 'trip itinerary and photo library'
          : 'match tables'
  const unit = paged ? HTML_STORY_FORMAT_META[paged].unit : 'screen'
  const formatIntro = paged
    ? `
This story is ${formatTitle(paged)}, not a plain scrolling page. The site
hosts the runtime that makes it one; you write the content, its design and its
charts. "${formatHeading(paged)}" below says how.
`
    : ''
  const formatMeta = paged
    ? `
   - \`<meta name="${FORMAT_META_NAME}" content="${paged}">\` and the format's stylesheet
     (see "${formatHeading(paged)}").`
    : ''
  const mapsLine =
    paged === 'recap'
      ? `The 3D replay is the race's map (see "${formatHeading(paged)}").`
      : travelBoard
        ? `The day's map is a chart on the board's paper sheet (see "${formatHeading(paged)}").`
        : paged
    ? `For maps, draw a chart with D3-geo and world-atlas/us-atlas TopoJSON
  (see "${formatHeading(paged)}").`
    : mapbox
      ? `For maps, see Maps below; D3-geo with world-atlas/us-atlas TopoJSON is fine
  for a small static choropleth or locator.`
      : `For maps, use D3-geo with world-atlas/us-atlas TopoJSON, or Leaflet
  (\`https://unpkg.com/leaflet@1.9.4/dist/leaflet.js\` and \`.css\`) with
  OpenStreetMap's tiles (\`https://tile.openstreetmap.org/{z}/{x}/{y}.png\`,
  credited "© OpenStreetMap contributors"). Not MapLibre or another WebGL map
  library: their web workers can't talk to a page in the site's sandbox, so
  the map never gets its tiles. Don't use Mapbox: this deployment has no token for it.`
  const checks = [...(paged ? formatChecks(paged, app) : []), ...(eli5 ? kidsToneChecks(tone) : toneChecks(tone))].map((c) => `\n- ${c}`).join('')
  const tripMeta =
    app === 'travel'
      ? `
   - \`<meta name="${TRIP_META_NAME}" content="<trip slug>">\`: the trip the story belongs
     to (the trip context gives its slug). Required: the site serves the page only
     to people holding that trip's password, and refuses a page without it.`
      : ''

  return `# Writing a ${meta.name} HTML story

You are writing one finished ${storyKind} as a single,
self-contained HTML file. It is hosted exactly as you write it at
${site}/s/<slug>. ${chrome}, so don't add your own site logo,
masthead or site footer. Everything in between is yours: the design, the
charts, and the words.
${precedence}${toneBannerText}${eli5Banner(spin)}${formatIntro}${assignment}
## The hosting contract (must)

1. One complete document: \`<!doctype html>\`, \`<html lang="en">\`, \`<head>\`, \`<body>\`.
2. In \`<head>\`:
   - \`<meta charset="utf-8">\`
   - \`<meta name="viewport" content="width=device-width, initial-scale=1">\`
   - \`<title>\`: the story headline. It becomes the story's title.
   - \`<meta name="description">\`: a one-sentence summary.
   - \`og:title\`, \`og:description\`, \`og:image\` (absolute https URL, 1200×630) and \`twitter:card\` = \`summary_large_image\`.
     The \`og:image\` is the story's cover on listing cards. When the story is shared, the site's
     own preview card goes out instead: a screenshot of your page's first screen beside the title
     and description, made on publish. So the first screen (headline, hero, palette) is the preview.
   - \`<meta name="${THEME_META_NAME}" content="${themeMetaContent(storyPalette)}">\`:
     your page's colours, as hex. The ${meta.name} header, footer and logo are tinted
     to match. Copy it as given, and update it if you change the palette.${formatMeta}${tripMeta}
3. Every asset is inline or an absolute \`https://\` URL. There is no folder next
   to the page, so \`./chart.js\` or \`images/map.png\` will 404.
4. Load libraries from a CDN (jsdelivr, unpkg, cdnjs) with pinned versions.
5. The page runs in a sandbox: no cookies, and \`localStorage\`/\`sessionStorage\`
   throw. Wrap any storage use in try/catch, or don't use it.
6. Stay under ${MAX_HTML_BYTES / 1024 / 1024} MB. ${eli5
     ? 'A picture story\'s pictures are inline SVG or CSS, so there is nothing to upload. Never base64 an image into the page.'
     : 'Link photos and video by https URL (see "Photography and media"); never base64 them into the page.'}
7. It must work from 360px to 1600px wide with no horizontal scroll, and charts
   must redraw on resize.
8. Respect \`prefers-reduced-motion\`. Content must never be hidden if a script fails.

${app === 'travel' ? '' : eli5 ? eli5SearchSection() : searchSection(app, site, editorialHubPath(app))}
## Design direction

Aim for the bar of the best newsroom visual stories (The Pudding, FT, Reuters
Graphics, NYT Upshot${newsrooms}): editorial, calm, confident. One idea per ${unit}.

${styleSection(app, style, eli5)}
- ${eli5 ? 'One big picture and a few big words per screen.' : 'Lots of space.'} Big standalone numbers. Short paragraphs. Pull quotes sparingly.

${iconsSection(app)}

${eli5 ? eli5PicturesSection() : mediaSection(app, site, unit)}

${paged ? storyFormatSection(paged, app, { mapboxToken: travelBoard ? storyMapboxToken(mapboxToken) : null }) : motionSection(app, mapbox)}

${eli5 ? eli5ChartsSection() : `## Charts

- D3 v7 or Observable Plot for bespoke charts; ECharts is fine for standard
  ones. ${mapsLine}
- Each chart makes one point, and its title states that point ("${chartTitleGood}", not "${chartTitleBad}").
- Label lines and bars directly instead of using legends. Use at most 5–6 colours,
  grey for context and the accent for the subject.
- Bars start at zero. Show units. Use tabular numerals. Round sensibly.
- Put a source line under every chart, linked to the original.
- On phones, labels must not overlap or clip: shorten them, rotate nothing, and
  drop to fewer ticks. Test this.${spin ? chartRules(spin).map((r) => `\n- ${r}`).join('') : ''}`}
${mapbox && !eli5 ? `\n${mapsSection(app, mapbox)}\n` : ''}
${applyToneToVoice(spin ? (eli5 ? eli5ContentSection(meta.desk) : spinContentSection(meta.desk, spinContextRules(spin, app, hasContext))) : contentSection(app, hasContext), tone)}
${tone === 'humorous' ? `\n${eli5 ? kidsToneSection(tone) : toneSection(app, tone)}` : ''}${app === 'travel' ? '' : `\n${listenSection(unit)}\n`}${spin ? `\n${reelScriptSection(eli5)}${tone === 'humorous' ? (eli5 ? '\n\nWrite the script in the same gentle, silly voice as the page (see "Tone").' : '\n\nWrite the script in the same funny, sarcastic voice as the page (see "Tone").') : ''}${eli5 ? '\n\nWrite the script for the same five-year-old: the picture story told aloud in under 30 seconds, no word they would not know.' : ''}\n` : ''}
## Before you post: check your own work

If you can run a browser, render the page at 375×812 and 1440×900 and look at
the screenshots. Then fix:
- text or labels overflowing, overlapping, or cut off
- anything wider than the viewport
- console errors, and charts that are empty or blank
- low-contrast text
- images that don't load, or have no alt text or no credit line${checks}

If you can't render it, re-read your chart code for these specific failures.
${spin ? `\n${checklistSection(spin)}\n` : ''}
## Posting

Pick the first one you can do:
- **MCP tool**: call \`publish_html_story\` with \`slug\` and \`html\`${appMcp}.
- **HTTP**: \`POST ${site}/api/html-stories?slug=<slug>\` with the HTML as the
  body (\`Content-Type: text/html\`) and \`Authorization: Bearer $HTML_STORIES_TOKEN\`.
  Add \`&publish=1\` to make it public right away; otherwise it saves as a draft.
  The response lists \`warnings\`. Fix them and post again to the same slug.

A draft's \`url\` is a 404 until someone publishes it. The response to a draft save
also carries \`previewUrl\` (valid until \`previewExpiresAt\`): when you hand the
story to a person before it is public, give them \`previewUrl\`, never \`url\`.
It always shows the latest post. Need a fresh one? \`get_html_story_preview_link\`,
or \`GET ${site}/api/html-stories/preview?slug=<slug>\` with the same token.
- **Otherwise (a valid ending, not a failure)**: hand back the complete HTML file
  and any image files you made, with this checklist for whoever posts it:
  - [ ] Paste the HTML into the admin's HTML stories tab for ${siteName}${spin ? ` and tie it to spin \`${spin.id}\`` : ''}.
  - [ ] Upload each image file and replace its placeholder URL in the page (list each
    placeholder and the file that belongs there).
  - [ ] Add or confirm the credit and licence for every image you did not draw.
  - [ ] Set \`og:image\` to the 1200×630 cover once it is hosted.
  - [ ] Say what you could not do (no token, a rate-limited source, a missing tool).

Slugs are lowercase words joined by hyphens, e.g. \`${slugExample}\`.${
    app === 'travel' ? ' A trip story\'s slug starts with its trip\'s slug (`<trip>-day-3`, `<trip>-highlights`).' : ''
  }
Posting to an existing slug replaces it; older versions stay restorable.
${app === 'vizmaya-fyi' ? `\n${categorySection()}\n` : ''}${spin ? `\n${postingLines(spin)}\n` : ''}${
  hasContext
    ? `
---

# Source material

Everything below comes from the ${meta.name} ${sourceTables}. It is the story's
evidence; the rules above say how to use it.

${demoteHeadings(context!.trim())}
`
    : ''
}${
  spin
    ? `
---

${researchAppendix(spin)}
`
    : ''
}`
}

/**
 * How a vizmaya story is filed: one category, passed when posting (never a
 * tag in the page), which is how the home page groups stories.
 */
function categorySection(): string {
  return `### Category

File the story under exactly one category when you post it: \`category\` on
\`publish_html_story\`, or \`&category=<id>\` on the HTTP request. The home page
groups stories by it, and a story without one is left out of those sections.
Pick by what the story is mainly about, not by its source:
${STORY_CATEGORIES.map((c) => `- \`${c.id}\` (${c.label}): ${c.covers}`).join('\n')}`
}
