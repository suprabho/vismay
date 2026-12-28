/**
 * The brief's sections for the runtime-driven story formats (./formats): book,
 * board, deck, collage, quiz, trail, duel, mystery and recap. In a brief for one of them, the scroll format's "Motion and
 * scroll animation" section and its Mapbox sticky-map pattern are replaced by
 * the format's section here: what the reader does, what the hosted runtime
 * does, the page skeleton with the runtime's URLs, the authoring rules and
 * frame size, and "animate on enter" for charts and numbers. The hosting
 * contract, design direction, icons, charts and content sections stay.
 */

import type { RandomizerId } from '@vismay/randomizer/types'
import { HTML_STORY_APP_META, type HtmlStoryApp } from './apps'
import {
  HTML_STORY_FORMAT_META,
  formatExampleUrl,
  formatRuntimeUrls,
  suggestedFormatFor,
  type AuthorableHtmlStoryFormat,
  type PagedHtmlStoryFormat,
} from './formats'
import { MAPBOX_TOKEN_GLOBAL } from './mapbox'

const D3 = 'https://cdn.jsdelivr.net/npm/d3@7.9.0/dist/d3.min.js'

const TITLES: Record<PagedHtmlStoryFormat, string> = {
  book: 'a book',
  board: 'a pinned board',
  deck: 'a deck',
  collage: 'a cut-out collage',
  quiz: 'a quiz',
  trail: 'a trail game',
  duel: 'a card duel',
  mystery: 'a mystery card game',
  recap: 'a race recap',
}

/** "a book", "a race recap": what the story is, for the brief's intro. */
export function formatTitle(format: PagedHtmlStoryFormat): string {
  return TITLES[format]
}

/** The format section's heading, for cross-references from the rest of the brief. */
export function formatHeading(format: PagedHtmlStoryFormat): string {
  return `Story format: ${TITLES[format]}`
}

function skeleton(format: PagedHtmlStoryFormat, app: HtmlStoryApp, body: string): string {
  const { css, js } = formatRuntimeUrls(app, format)
  const d3 = format === 'board' ? `<script src="${D3}"></script>  <!-- for your charts; the board needs it too -->` : `<script src="${D3}"></script>`
  return `\`\`\`html
<head>
  …the tags from the hosting contract…
  <meta name="vizmaya:format" content="${format}">
  <link rel="stylesheet" href="${css}">
  <style>/* your design, after the format's stylesheet */</style>
</head>
<body>
${body}
${d3}
<script src="${js}"></script>
<script>/* your charts: Story.charts.<name> = … (see below) */</script>
</body>
\`\`\``
}

function bookSection(app: HtmlStoryApp): string {
  return `The reader turns pages: a tap on the right-hand page goes forward and on
the left-hand page goes back, a page can be dragged across, and the arrow keys
work. Wide screens show a two-page spread, phones one page at a time. Nothing
scrolls inside the book and nothing is scroll-triggered.

A hosted runtime does the book: the sheets and page turns, the controls,
running heads and folios, "Read as one page" (the same pages as one column,
which is also what readers without JavaScript get), full screen, keys, deep
links (\`#p=7\`), and keeping only the visible pages reachable by keyboard and
screen readers. You write the pages, their design and their charts.

${skeleton(
  'book',
  app,
  `<main class="stage" aria-label="<headline>, as a book">
  <div class="pages" data-title="<short title for the running heads>">
    <article class="page cover" data-unit data-label="Cover">…</article>
    <article class="page" data-unit data-head="The distance">…</article>
    …
  </div>
</main>`,
)}

- **One idea per page.** Every page is laid out at a fixed 400 × 580 (CSS
  pixels) and the book is scaled to fit the screen, so a page never reflows.
  It can't scroll either: if a page doesn't fit, split it in two. Plan 16 to 24
  pages. A text page holds a heading and about 90 words at 17–18px; a chart
  page holds a heading, one chart with an explicit height (\`style="height:280px"\`)
  and a source line. The runtime warns in the browser console when a page
  overflows.
- **Spreads.** Page 1 sits alone on the right, like a cover; then pages 2–3,
  4–5 and so on face each other. Put a chart on the right-hand page and its
  words on the left.
- **Pages** are the direct children of \`.pages\`, in reading order. Optional:
  \`data-head\` (the running head on a right-hand page; left-hand pages show
  \`data-title\`), \`data-label\` (what the page counter announces), \`.bare\` (no
  running head or folio: title pages, full-page quotes; \`.cover\`, \`.endpaper\`
  and \`.backcover\` are bare too), \`.book-only\` (in the book but not in the
  one-column view: a "how to read" endpaper, a back cover), and \`data-goto="1"\`
  on a button to jump to a page.
- **Design the paper.** Give \`.page\` its background (a paper colour, a little
  texture from gradients), its padding (about \`46px 42px 50px\` leaves room for
  the running head and folio) and its type. A cover in cloth or leather,
  endpapers, drop caps and a ruled ledger make it feel like a book. Tokens for
  your \`:root\`: \`--book-paper\` (blank page backs on phones: your paper
  colour), \`--book-table\` (what the book lies on: a colour or a gradient),
  \`--book-head\` (running heads and folios).
- **The one-column view.** Without the runtime, or after "Read as one page",
  the pages stack up to 620px wide and size to their content, and charts become
  4:3 (set \`--chart-ratio\` on a chart to change that). Read the story that way
  once. Add \`html:not(.book-on) .book-only { display: none }\` to your own CSS,
  so it holds even if the format's stylesheet can't load.`
}

function boardSection(app: HtmlStoryApp): string {
  return `The story is one large board of pinned sheets, index cards and sticky
notes. The reader follows a guided tour while the camera flies between items,
or drags and zooms around the board freely. Design it for a laptop first;
phones get tighter frames.

A hosted runtime does the board: the camera (it pulls back, travels and pushes
in between frames), the tour panel, strings from cards to what they point at,
pins, a minimap, a Whiteboard switch, "Read as one page" (every item in markup
order as one column, which is also what readers without JavaScript get), full
screen, keys (←/→, Esc for the whole board, + and −), deep links (\`#step=5\`),
and gestures that leave scrolling to the page (⌘/Ctrl + wheel, or two
fingers, move the board). It loads d3 itself if the page hasn't.

${skeleton(
  'board',
  app,
  `<main class="stage" aria-label="<headline>, as a pinned board">
  <div class="world" data-width="3400" data-height="2240">
    <div class="item bare" id="title" style="--x:150;--y:120;--w:720"><h1>…</h1><p>…</p></div>
    <div class="item paper" id="trip" style="--x:150;--y:680;--w:700;--r:-1">
      <h3>A week by galley. Ten years by Homer.</h3>
      <div class="chart" style="height:330px" data-chart="trip" data-alt="…"></div>
      <p class="src">Source: …</p>
    </div>
    <div class="item sticky gold" id="miles" style="--x:660;--y:520;--w:300;--r:3">…</div>
    <div class="item index" id="troy" data-pin-to="map:0" style="--x:2620;--y:250;--w:270;--r:2">…</div>
    <span class="zone-label" style="--x:160;--y:620">how long should it take?</span>
  </div>
  <ol class="tour board-only">
    <li data-unit data-target="board"><h2>…</h2><p>…</p></li>
    <li data-unit data-target="miles trip" data-target-sm="trip"><h2>…</h2><p>…</p></li>
    …
  </ol>
</main>`,
)}

- **The world** is a fixed canvas, 3400 × 2240 by default (\`data-width\`,
  \`data-height\`). Place each item with inline \`--x\` and \`--y\` (its top-left
  corner, in world pixels), \`--w\` (its width) and an optional \`--r\` (a tilt
  in degrees, within ±3). Its height is its content's. Leave 40px or more
  between items and group them into zones; a \`.zone-label\` names a zone.
- **Items** go in reading order in the markup: that is the order of the
  one-column view. Kinds: \`.paper\` (large sheets for charts and maps, under
  the strings), \`.index\` (ruled index cards, over the strings), \`.sticky\` with
  \`.gold\`, \`.rose\`, \`.blue\` or \`.sage\` (notes, on top), and \`.bare\` (a title
  or text straight on the board: no card, no pin, not clickable). \`.tape\`
  swaps the pin for tape. Each kind has a default look; restyle any of it.
- **Strings.** \`data-pin-to="troy"\` runs a string from this item's pin to the
  pin of the item with id \`troy\`; \`data-pin-to="map:6"\` runs it to point \`6\`
  of the chart in the item \`map\`, which the chart returns from \`anchor(key)\`
  (see below). Space-separate several.
- **The tour** is \`<ol class="tour board-only">\` with 8 to 14 steps, each
  \`<li data-unit data-target="id id …">\` with a heading and two or three
  sentences. The camera frames the union of those items; \`data-target="board"\`
  frames the whole board (use it for the first and last steps). Give a step
  \`data-target-sm\`, a tighter set of items, whenever its group is wider than
  one card: on a phone the panel takes the bottom 40% of the screen.
- **Legibility.** Items are read at whatever zoom frames them: body text 15px
  or more at world scale, headings 23–34px, a chart sheet 700–1200px wide.
- **Tokens** for your \`:root\`: \`--board-felt\`, \`--board-felt-2\` and
  \`--board-edge\` (the surface and its frame), \`--board-string\`,
  \`--board-pin\`, \`--board-label\`, \`--board-paper\`, \`--board-card\`,
  \`--board-ink\`, \`--board-ink-muted\`, \`--sticky-gold\` and the other sticky
  colours. The Whiteboard switch swaps the surface, string, pin and label
  tokens.`
}

/** The travel story told as a board: the git copy of the reference page, private to its trip. */
export const TRAVEL_BOARD_EXAMPLE = {
  slug: 'new-york-2026-day-3-board',
  trip: 'new-york-2026',
  path: 'apps/travel/web/content/html-stories/new-york-2026-day-3-board.html',
}

/**
 * Travel's board: one day of a trip pinned to a corkboard. The day's map is
 * the spine (a paper sheet whose chart projects the stops and anchors the
 * strings), each stop is a card with its photos taped around it, and the tour
 * walks the day in order. The map can lay a Mapbox Static Images picture
 * under its route when the deployment has a public token: a still image
 * scales with the board, where a live map canvas wouldn't.
 */
function travelBoardSection(app: HtmlStoryApp, mapboxToken: string | null): string {
  const tokenExpr = `window.${MAPBOX_TOKEN_GLOBAL} || '${mapboxToken ?? ''}'`
  const basemap = mapboxToken
    ? `- **Under the route, a real map.** Put a Mapbox Static Images picture
  under your SVG, at the same centre and zoom as your projection:
  \`https://api.mapbox.com/styles/v1/mapbox/light-v11/static/<lng>,<lat>,<zoom>,0/<w>x<h>@2x?access_token=<token>\`
  (\`w\` and \`h\` are the chart's size, at most 1280; the zoom may be
  fractional). A Web Mercator projection matches it exactly:
  \`d3.geoMercator().center([lng, lat]).scale(512 * Math.pow(2, zoom) / (2 * Math.PI)).translate([w / 2, h / 2])\`.
  Read the token as \`${tokenExpr}\`, exactly like that: the site sets
  \`window.${MAPBOX_TOKEN_GLOBAL}\` on the posted page, so a rotated token
  reaches it without a re-post. Warm it toward the paper with a CSS filter
  (\`sepia(.3) saturate(.8)\`), keep the Mapbox logo and attribution that
  come in the image, and draw the schematic below anyway, so a failed or
  refused image still leaves a map. Not Mapbox GL or Leaflet: a live map
  canvas doesn't belong inside a board that scales.`
    : `- **No live map.** This deployment has no Mapbox token, and a live map
  canvas (Mapbox GL, Leaflet) doesn't belong inside a board that scales. The
  schematic is the map: draw it carefully.`
  return `The story is the day pinned to one board: a traveller's corkboard
with the day's map as its spine, every stop a card with its photos taped
around it, a ticket stub or a tape note where the day left one, and strings
running from each stop's card to its place on the map. The reader follows the
day as a guided tour while the camera flies from stop to stop, or drags and
zooms around the board freely. Design it for a laptop first; phones get
tighter frames.

A hosted runtime does the board: the camera (it pulls back, travels and pushes
in between frames), the tour panel, the strings, pins, a minimap, a Whiteboard
switch, "Read as one page" (every item in markup order as one column, which is
also what readers without JavaScript get), full screen, keys (←/→, Esc for the
whole board, + and −), deep links (\`#step=5\`), and gestures that leave
scrolling to the page (⌘/Ctrl + wheel, or two fingers, move the board). It
loads d3 itself if the page hasn't. You write the board: the items, their
design, the map chart and the tour.

${skeleton(
  'board',
  app,
  `<main class="stage" aria-label="<the day's headline>, as a pinned board">
  <div class="world" data-width="5600" data-height="3800">
    <div class="item bare" id="title" style="--x:120;--y:110;--w:900">
      <p class="eyebrow">Day 3 · Mar 14, 2026</p><h1>New York</h1><p class="lede">…</p>
    </div>
    <div class="item paper tape" id="map" style="--x:2000;--y:150;--w:980">
      <div class="chart" data-chart="route" style="height:1280px" data-alt="Map of the day's route: …"></div>
      <p class="src">© Mapbox © OpenStreetMap · straight lines between the stops, in order</p>
    </div>
    <!-- one cluster per stop: its card, pinned and strung to the map, and its photos, taped -->
    <article class="item index" id="s1" data-pin-to="map:1" style="--x:160;--y:900;--w:380;--r:-1">
      <p class="when"><b>01</b> 7:50 AM</p><h3>The Brooklyn Bridge</h3>
      <p class="via"><i class="ph ph-train" aria-hidden="true"></i>F train · 11 min</p><p>…</p>
    </article>
    <figure class="item photo tape" id="s1-a" style="--x:580;--y:860;--w:460;--r:-2">
      <button type="button" data-full="https://…/d3-….jpg" aria-label="Open photo: …">
        <img src="https://…" alt="…" width="2560" height="1182" loading="lazy" decoding="async">
      </button>
      <figcaption>The bridge from below <time>8:02 AM</time></figcaption>
    </figure>
    <div class="item sticky gold" id="s3-note" style="--x:…;--y:…;--w:300;--r:3"><p>split one sandwich.</p></div>
    <span class="zone-label" style="--x:160;--y:820">brooklyn, first light</span>
    …
  </div>
  <ol class="tour board-only">
    <li data-unit data-target="board"><h2>…the day in one line…</h2><p>…</p></li>
    <li data-unit data-stop="1" data-target="s1 s1-a s1-b" data-target-sm="s1-a"><h2>…</h2><p>…</p></li>
    …
    <li data-unit data-target="board"><h2>The whole day</h2><p>…</p></li>
  </ol>
</main>`,
)}

- **The world** is a fixed canvas, 3400 × 2240 by default; a full day of
  photos wants more room (\`data-width\`, \`data-height\`; the reference page
  is 5600 × 3800). Place each item with inline \`--x\` and \`--y\` (its top-left
  corner, in world pixels), \`--w\` (its width) and an optional \`--r\` (a tilt
  in degrees, within ±3). Its height is its content's. Leave 40px or more
  between items.
- **Lay the day out in time.** The map is the spine; the stops go around it
  in the order they happened (morning on one side, evening on the other, or
  clockwise from the title), each stop a cluster: its card and its photos
  together, with a \`.zone-label\` in the handwriting font naming a stretch of
  the day ("brooklyn, first light", "museum mile"). Put a cluster on the side
  of the map where its stop is, when you can, so its string stays short.
- **Items** go in reading order in the markup: the order of the one-column
  view, so cluster by cluster, the day in order. Kinds: \`.paper\` (the map
  sheet, under the strings), \`.index\` (a stop's card: its number, time, how
  the travellers got there, a short paragraph, whose pick it was), photos
  (any element: a \`<figure class="item photo tape">\` mounted like a print or
  a polaroid, taped rather than pinned), \`.sticky\` with \`.gold\`, \`.rose\`,
  \`.blue\` or \`.sage\` (a tape note, the day's numbers), and \`.bare\` (the
  title, straight on the cork: no card, no pin, not clickable). A ticket stub
  or a postmark is an item too, styled your way.
- **Strings.** Every stop card carries \`data-pin-to="map:<n>"\`: the runtime
  runs a string from the card's pin to stop \`n\` on the map, which your map
  chart returns from \`anchor(n)\` (see below). Strings tie cards to places;
  don't string the photos.
- **The map is a chart** (\`Story.charts.route\`), drawn in SVG on the paper
  sheet: project the stops' \`[lng, lat]\` from the trip context with Web
  Mercator, fit to the day's stops with some margin, and draw the water and
  the land as a simple schematic (a few hand-placed shoreline points are
  enough for a city), the route as a dashed line joining the stops in order
  (the stay first and last when the day starts and ends there), and a
  numbered circle per stop with a short label. Return
  \`anchor: function (n) { return [x, y] }\` (stop \`n\`'s pixel position) for the
  strings. Make it tall and big: 900–1000px wide, as tall as the day's shape
  needs, with labels that don't collide.
${basemap}
- **The tour walks the day.** \`<ol class="tour board-only">\`: a first step on
  the whole board (\`data-target="board"\`: the day in one line), a step on the
  map (the shape of the day), one step per stop in order (\`data-target\` its
  card and photos), and a last step on the whole board. On a phone the panel
  takes the bottom 40% of the screen, so only one item fits at a readable
  size: give every step \`data-target-sm\` with the stop's best photo (or its
  ticket, or the card when the stop has no photo), and let the step's own
  text carry the words there. Each step has a heading and one to three
  sentences that add to the card rather than repeat it: the times the photos
  give, what happened between this stop and the next. Give each stop's step
  \`data-stop="<n>"\` and listen for \`story:enter\` on it to move the map
  along: the route drawn up to that stop and the stop highlighted (the
  runtime enters the step every time it is shown).
- **Photos.** Mount each like a print: a white border, a caption in the
  handwriting font with the time it was taken, a little tilt, a strip of tape.
  Link them at a display size (Supabase's
  \`/storage/v1/render/image/public/…?width=900&resize=contain\` for the
  story-assets bucket) with the original as the lightbox's \`data-full\`, and
  give each \`<img>\` its real \`width\` and \`height\` (phone photos are often
  portrait) so items keep their size before the image arrives. Don't wrap
  a whole photo in a button: the board can't be dragged by a button. A tap
  on a far-off print flies the camera there (the runtime does that); a tap
  on a print that is already close, or on a small corner button, opens it
  large in a lightbox (decide in a capture-phase click listener and call
  \`preventDefault()\`, which the runtime respects). A clip plays (muted, looped) when its stop's step is entered and
  pauses when the tour moves on; never under reduced motion.
- **Legibility.** Items are read at whatever zoom frames them: card text 16px
  or more at world scale, headings 26–34px, photos 300–560px wide, the map
  900–1000px wide.
- **Tokens** for your \`:root\`: \`--board-felt\`, \`--board-felt-2\` and
  \`--board-edge\` (the surface and its frame: cork and a wooden frame suit a
  trip), \`--board-string\`, \`--board-pin\`, \`--board-label\`, \`--board-paper\`,
  \`--board-card\`, \`--board-ink\`, \`--board-ink-muted\`, \`--sticky-gold\` and the
  other sticky colours. The Whiteboard switch swaps the surface, string, pin
  and label tokens.`
}

function deckSection(app: HtmlStoryApp): string {
  return `The reader steps through slides (a tap on the right of a slide or a
swipe goes on, the left fifth goes back; the arrow keys and Space work too), or
switches to a stack of cards and swipes them away.

A hosted runtime does the deck: the frames and the scaling, the slide and card
transitions, folios, a progress bar, the controls (a Slides/Cards switch,
"Read as one page", full screen), swipes, keys and deep links (\`#s=4\`,
\`#s=4&cards\`). "Read as one page" shows every slide in its frame, scaled into
one column; readers without JavaScript get the same column, unscaled.

${skeleton(
  'deck',
  app,
  `<main class="stage" aria-label="<headline>, as a deck">
  <div class="deck" data-title="<short title for the folios>">
    <section class="slide s-title bare" data-unit aria-label="Title">…</section>
    <section class="slide" data-unit aria-label="The cost">
      <div class="in"><div class="cols">
        <div><h2>720 men leave Troy. One comes home.</h2><p>…</p><p class="src hide-portrait">Source: …</p></div>
        <div><div class="chart" data-chart="attrition" data-alt="…"></div></div>
      </div></div>
    </section>
  </div>
</main>`,
)}

- **One point per slide**, 10 to 16 slides. A slide with more than a
  headline, two short paragraphs and one chart (or one big number, or one
  quote) holds two points: split it.
- **Three frames, one markup.** Every slide is a size container
  (\`container: slide / size\`) laid out at a fixed frame and scaled to fit:
  1280 × 720 for slides on a wide screen, 450 × 780 for slides on a phone or a
  narrow window, and 460 × 680 for every card in card mode. Write the landscape
  layout first, then adapt it inside
  \`@container slide (orientation: portrait) { … }\` (smaller type, stacked
  columns). Nothing may overflow any of the three frames: the runtime measures
  every slide at each one and warns in the browser console.
- **Helpers.** \`.in\` is the slide's padded inner box (a flex column filling
  the slide). \`.cols\` puts text beside a chart (34% and the rest) and stacks
  them in portrait; a \`.chart\` in it takes the remaining height, so it needs
  no fixed height. \`.hide-portrait\` hides an extra (a source line, a legend)
  in portrait frames. \`.bare\` slides get no folio (title slides, full-bleed
  colour).
- **Paint every slide.** Give \`.slide\` its background, border and text
  colour, and vary them for emphasis: a full-bleed colour band, a quote on the
  accent, a title slide with a faint chart behind it. \`--deck-table\` is what
  the deck sits on.`
}


function collageSection(app: HtmlStoryApp): string {
  return `The story is a cut-out collage: a kraft board with torn-paper pieces taped
to it, the way a scrapbook or a ransom note is made. Each scene is a plate: a
torn sheet of notes beside a cut-paper figure, alternating sides down the
page. The page scrolls as usual, but nothing glides. Pieces land, bars
stretch, stamps press down and numbers tick up in held poses, like stop-motion
paper, as the reader scrolls them into view. The charts are cut from paper
too: strips, blocks, strata, a dashed thread for a route. A rubber stamp on
every scene says how firm its claim is.

A hosted runtime does the collage: the board and its grain, the torn edges,
tape, slips, stamps and number patches, the stop-motion choreography from
scroll position, the cover's parallax, a sewing-thread progress rail down the
left edge with a knot per scene, and registered charts and count-ups that play
when their scene comes up the screen. Readers without JavaScript, or with
reduced motion, see every piece in its finished place. You write the pieces:
their words, their colours, their charts.

${skeleton(
  'collage',
  app,
  `<main class="stage" aria-label="<headline>, as a cut-out collage">
  <header class="cover wrap" data-unit>
    <div class="cover-grid">
      <div class="cover-text">
        <span class="slip dark enter par" data-par=".55" style="--d:.05s;rotate:-2deg">Where · What kind of story</span>
        <h1>
          <span class="strip dark enter par" data-par=".32" data-parx="-.08" style="--d:.15s;--ex:-30px">The first half of the headline</span>
          <span class="ransom enter" style="--d:.6s;--ey:40px" aria-hidden="true"><span class="boil par" data-par=".22">4</span><span class="boil par" data-par=".5">4</span></span><span class="sr">44</span>
          <span class="strip light enter par" data-par=".26" style="--d:.85s;--ey:20px">…the rest.</span>
        </h1>
        <div class="piece enter par" data-par=".12" style="--d:1s;--tilt:-.6deg"><span class="tape"></span><div class="paper" style="--cut:var(--torn-all)"><p>…the dek…</p></div></div>
        <p class="byline">…</p>
      </div>
      <figure class="piece enter" style="--d:.2s;--tilt:1.6deg;margin:0"><span class="tape r"></span><div class="paper cool">
        <div class="chart" data-chart="map" data-alt="…" style="height:420px"></div>
        <figcaption class="typed">…</figcaption>
      </div></figure>
    </div>
  </header>

  <section class="scene wrap" data-unit data-knot="1" aria-labelledby="s1-h">
    <div class="notes">
      <span class="bignum par" data-drift=".22" aria-hidden="true">1</span>
      <div class="piece fly" style="--nt:-1.2deg;--fx:-50px;--fy:40px"><span class="tape"></span><div class="paper">
        <div class="meta"><span class="slip dark">1 · Where this scene is</span><span class="stamp documented">Documented</span></div>
        <h2 id="s1-h">…the claim, with its <span class="n">44,000</span> in a patch…</h2>
        <p>…</p>
        <p class="aside">…what is argued, who says so…</p>
      </div></div>
    </div>
    <figure class="plate"><div class="piece" style="--pt:1.4deg"><span class="tape r"></span><div class="paper warm halftone" style="--cut:var(--torn-all)">
      <p class="plate-title">…what the figure shows…</p>
      <div class="cmp">
        <div class="crow"><div class="crow-h"><span>…</span><b>44,000+</b></div>
          <div class="ctrack"><div class="cbar grow" style="width:88%"></div></div></div>
        <div class="crow"><div class="crow-h"><span>…</span><b data-count="10000">10,000</b></div>
          <div class="ctrack"><div class="cbar grow fuzzy" style="width:20%;background:var(--collage-paper)"></div></div></div>
        <div class="ctick" aria-hidden="true"><span style="left:0">0</span><span style="left:50%">25k</span><span style="left:100%">50k</span></div>
      </div>
      <p class="plate-note">…scale, caveat…</p>
    </div></div></figure>
  </section>
  <section class="scene flip wrap" data-unit data-knot="2" aria-labelledby="s2-h">…</section>
  …
  <section class="band wrap" data-unit aria-labelledby="num-h">
    <div class="head"><span class="slip" style="rotate:-1.5deg;justify-self:start">Numbers</span><h2 id="num-h">…</h2></div>
    <div class="tiles">
      <div class="piece tile fly" style="--fy:70px"><div class="paper accent"><b data-count="812728">812,728</b><p>…</p><span class="src">…</span></div></div>
      …
    </div>
  </section>
  <footer class="end wrap">
    <div class="piece sheet" style="--tilt:-.3deg"><span class="tape l"></span><span class="tape r"></span><div class="paper"><h2>The route table</h2><div class="tablewrap"><table>…</table></div></div></div>
    <div class="piece sheet" style="--tilt:.4deg"><span class="tape"></span><div class="paper"><h2>Method and caveats</h2>…</div></div>
    <div class="piece sheet" style="--tilt:-.2deg"><span class="tape l"></span><div class="paper"><h2>Sources</h2><ul>…</ul></div></div>
    <p class="colophon">…</p>
  </footer>
</main>`,
)}

- **Scenes, not screens.** Plan a cover, one plate that sets the whole scale
  (a ruler, a map), 5 to 8 scenes, a band of numbers and the end matter (a
  table of everything the story visited, a method-and-caveats sheet, the
  sources). A scene is \`<section class="scene wrap" data-unit data-knot>\`:
  \`.notes\` (a \`.piece.fly\` with a \`.tape\` and a torn \`.paper\`: a numbered
  \`.slip\`, a \`.stamp\`, an \`h2\` that states the claim, a paragraph or two, an
  \`.aside\` for what is argued) beside a \`.plate\` (a \`.piece\` with a coloured
  \`.paper\` holding one figure, its \`.plate-title\` and a \`.plate-note\`). Add
  \`.flip\` to every other scene so the notes change sides. Every section is a
  \`data-unit\`; every scene has \`data-knot\` (its number on the thread rail).
- **The paper kit.** \`.piece\` is the thing on the board (\`--tilt\`, a
  shadow); \`.paper\` inside it is the torn sheet (\`--cut: var(--torn-all)\`,
  \`var(--torn-tb)\` (the default: torn top and bottom) or \`var(--torn-t)\`;
  colours \`.accent\`, \`.warm\`, \`.dark\`, \`.cool\`; textures \`.halftone\`,
  \`.ruled\`). \`.halftone\` goes only on a sheet that holds a figure (a
  \`.plate\`), never on one with running text: its dots sit over the words. \`.tape\` sits across the top edge (\`.l\` or \`.r\` for a corner).
  \`.slip\` is a typed label on a cut strip (\`.dark\`, \`.accent\`). \`.n\` sets a
  number on a patch of paper that slides in as it is read. \`.strip\` cuts a
  headline into ransom-note bands (\`.dark\`, \`.light\`, \`.accent\`) and
  \`.ransom\` makes one number out of cut digits (\`.plain\` for a comma).
  \`.bignum\` is the big outlined scene number behind the notes. Five papers
  at most, one accent, and tilts within ±2°: it is a composition, not a mess.
- **Cut the charts from paper first.** Comparison strips: \`.cmp\` of \`.crow\`
  (a \`.crow-h\` with the label and the value, then a \`.ctrack\` of \`.cbar\`s
  placed with inline \`left\` and \`width\` percentages), and a \`.ctick\` axis;
  \`.hatch\` for a claimed range, \`.fuzzy\` for an estimate with soft ends. A
  stack of blocks (\`.cstack\` of \`.blk\`, one block one unit, \`data-seq=".blk"\`
  on the stack to drop them one at a time). The format styles \`.cstack\` as
  a single bottom-up column of torn, tilted blocks, so never reuse \`.cstack\`
  or \`.blk\` for a waffle or wrapping grid of squares: your own flex or grid
  rules won't undo its \`flex-direction\`, \`clip-path\` and \`rotate\`, and the
  grid collapses into one tall column. Give a waffle its own class names
  (say \`.waffle\` of \`.sq\`). Strata, a vein, a silhouette:
  inline SVG polygons in the paper colours. Anything that needs a real
  scale (a map, a log axis, 120 squares, a line over time) is a registered
  chart (below) on its own coloured paper: every paper sets \`--c-ink\`,
  \`--c-muted\`, \`--c-grid\`, \`--c-hi\`, \`--c-paper\`, \`--c-halo\` and
  \`--font-chart\` for it, so one chart reads on any sheet.
- **Stop-motion, not easing.** Choreography is a class and an inline
  variable or two: \`.fly\` (the piece lands; \`--fx\`, \`--fy\`, \`--fr\`),
  \`.grow\` on a bar (stretches from the left), \`.swim\` on a cut-out (crosses
  its sheet; \`--sw\`), \`.ring\` on an SVG circle; inside a \`[data-seq]\`
  container, \`.seq-drop\`, \`.seq-slide\` and \`.seq-pop\` play one after
  another. \`.tape\`, \`.stamp\` and \`.n\` move on their own. On the cover,
  \`.enter\` lands a piece on load (\`--d\` staggers; \`--ex\`, \`--ey\`), \`.boil\`
  jitters a cut-out, \`data-par\` and \`data-parx\` give it parallax; a
  \`.bignum\` takes \`data-drift\`. Everything has a finished default, so a
  piece is never hidden waiting for a scroll. Don't animate running text, and
  don't add your own scroll handler: \`Story.collage.add(selector, '--p',
  from, to, steps)\` registers a new motion class instead.
- **Say how firm it is.** Every scene's \`.stamp\` is \`.documented\` (a lab
  date, a record, a census), \`.contested\` (rival claims, a disputed date) or
  \`.inferred\` (an estimate, a tradition). Hatch a claimed range, soften an
  estimate, draw a disputed span as a dashed vein, and put the contest in
  the \`.aside\`. The method sheet at the end says which numbers are fact,
  which are interpretation, and what was left off.
- **Type and colour.** Three faces: a condensed display for headlines and
  big numbers, a serif for the notes, a typewriter for slips, axes, sources
  and anything "typed". The defaults are Bricolage Grotesque, Newsreader and
  Courier Prime (load them from Google Fonts), set as \`--collage-display\`,
  \`--collage-body\` and \`--collage-typed\`. The board is kraft; the papers are
  newsprint, the accent (your \`vizmaya:theme\` accent), a warm ochre, a near
  black and a cool blue (the theme's \`accent2\`). Keep the theme meta in step
  with the board: background is the board, surface the paper.
- **Photos belong on the board too.** A real photograph is a print: a
  \`<figure class="piece">\` with a \`.tape\` and a \`.paper\` holding the
  \`<img>\` and a typed \`<figcaption>\` with its credit. Cut-outs are for what
  no photograph shows.
- **Tokens** for your \`:root\`: \`--collage-board\`, \`--collage-board-deep\`,
  \`--collage-ink\`, \`--collage-ink-soft\` (text straight on the board),
  \`--collage-paper\`, \`--collage-paper-ink\`, \`--collage-paper-soft\`,
  \`--collage-accent\` / \`-ink\`, \`--collage-warm\` / \`-ink\`, \`--collage-dark\`
  / \`-ink\` / \`-soft\`, \`--collage-cool\` / \`-ink\`, \`--collage-tape\`,
  \`--collage-shadow\`. \`data-surface="dark"\` on the stage swaps the kraft
  for slate.
- **Phones.** Under 820px a scene stacks (notes, then plate) and the cover
  goes to one column. Keep a plate's figure legible at 340px wide: shorten
  labels, fewer ticks, and \`.tablewrap\` around any table wider than that.
  The thread rail takes the left 10px, so nothing touches the left edge.`
}

function quizSection(app: HtmlStoryApp): string {
  return `The story is a quiz the reader plays. It opens on a start screen, then
shows one question at a time. The reader answers; the answer is marked at
once, and an explanation opens under it: that explanation is where the story
is told, a fact, a chart or a source at a time. A last screen gives the score,
says what it means, and breaks it down by topic. The reader should finish
knowing how well they understand the subject, and understanding it better
than when they started.

A hosted runtime does the game: one screen at a time, the option buttons and
their marking (a tick or a cross as well as a colour), choose-all questions
and sliders for estimates, the running score, a progress pip per question, a
streak count, the Next button (locked until the question is answered), keys
(A–D or 1–9 to answer, Enter and → to go on), the result screen (the score
counting up, the one verdict the score earned, a by-topic breakdown, the list
of answers to revisit), "Play again", "Share your score", and "Review every
answer" (every screen as one column, which is also what readers without
JavaScript get: right options marked and explanations open). You write the
questions, their explanations, the verdicts, their design and their charts.

${skeleton(
  'quiz',
  app,
  `<main class="stage" aria-label="<headline>, a quiz">
  <div class="quiz" data-title="<short title, used when the score is shared>">
    <section class="q-intro" data-unit>
      <p class="kicker">Quiz · <subject></p>
      <h1>…the headline, as a challenge…</h1>
      <p class="dek">…what it covers, in a sentence…</p>
      <p>10 questions · about 3 minutes</p>
      <button type="button" data-start>Start the quiz</button>
    </section>

    <section class="question" data-unit data-topic="The voyage">
      <p class="kicker">The voyage</p>
      <h2>How long would an ancient galley have needed for the trip?</h2>
      <ol class="options">
        <li>Under a day</li>
        <li data-correct>Six to fourteen days</li>
        <li>Three to four months</li>
        <li>Two years</li>
      </ol>
      <div class="explain" data-no-narrate>
        <p>…why, and what the wrong answers really are…</p>
        <div class="chart" data-chart="trip" style="height:220px" data-alt="…"></div>
        <p class="src">Source: …</p>
      </div>
    </section>

    <section class="question" data-unit data-topic="The voyage">
      <h2>In a straight line, how far is it from Troy to Ithaca?</h2>
      <div class="estimate" data-answer="565" data-min="100" data-max="2000" data-by="5"
           data-tolerance="75" data-suffix="nautical miles">
        <p>About 565 nautical miles.</p>
      </div>
      <div class="explain" data-no-narrate>…</div>
    </section>
    …

    <section class="q-result" data-unit data-no-narrate>
      <h2>…</h2>
      <div class="q-score"></div>
      <div class="band" data-min="0" data-label="Lotus-eater"><h3>Lotus-eater</h3><p>…</p></div>
      <div class="band" data-min="40" data-label="Deckhand"><h3>Deckhand</h3><p>…</p></div>
      <div class="band" data-min="70" data-label="Navigator"><h3>Navigator</h3><p>…</p></div>
      <div class="band" data-min="90" data-label="Odysseus himself"><h3>Odysseus himself</h3><p>…</p></div>
      <div class="after"><h3>Sources and method</h3><ol>…</ol></div>
    </section>
  </div>
</main>`,
)}

- **Screens** are the \`data-unit\` children of \`.quiz\`, in order: one
  \`.q-intro\`, the \`.question\`s, one \`.q-result\` last. Any other
  \`data-unit\` between questions is a plain screen (a short passage that sets
  up the next few questions). A screen is as wide as \`--quiz-width\` (720px)
  and scrolls if it is taller than the window, so nothing has to fit a frame;
  still, keep a question and its options on one phone screen.
- **8 to 12 questions**, each one thing worth knowing. Test understanding,
  not trivia: ask what a number means, which of two things is bigger, what
  happened next, what the evidence supports. Start with one most readers get,
  put the hardest in the last third, and end on the one with the best answer.
  Group them with \`data-topic\` (2 to 4 topics, each with at least two
  questions): the result breaks the score down by topic, which is what tells
  the reader where their knowledge is thin.
- **Choice questions.** \`<ol class="options">\` with 3 or 4 \`<li>\`, the
  right one marked \`data-correct\`. Every wrong option must be plausible, and
  best of all true of something else (the explanation then says what). Keep
  options the same length and shape, never "all of the above", and vary where
  the right one sits. Mark several \`data-correct\` (or put \`data-multi\` on
  the question) for "choose every answer that applies": the reader ticks
  options and checks, and scores (right picks − wrong picks) ÷ right answers.
  \`data-shuffle\` on \`.quiz\` or on one \`.options\` list shuffles the options
  on each play; leave it off when the order means something (numbers
  ascending, a timeline). An option holds a line of text, or an image with
  its \`alt\`.
- **Estimates.** For "how many", "how far", "what share", let the reader
  guess on a slider: \`<div class="estimate" data-answer data-min data-max>\`,
  with \`data-by\` (the slider's increment), \`data-tolerance\` (full marks
  within this distance of the answer, half marks within twice it; default 5%
  of the range), \`data-prefix\` and \`data-suffix\` (\`$\`, \`%\`,
  \`nautical miles\`) and \`data-from\` (where the handle begins; default the
  middle). Don't centre the range on the answer. Inside the element write the
  answer as a sentence: it is what the one-column view shows. One to three
  estimates in a quiz; they are the questions readers remember.
- **The explanation is the story.** Every question has a \`.explain\`: two to
  four sentences that give the answer, why it is so, and why the tempting
  wrong option is wrong, then a source line. It reads the same whether the
  reader was right or wrong, so don't write "Correct!" (the runtime says
  that). Give the three or four best ones a chart or a big number: they play
  when the answer is revealed.
- **Accuracy is the game.** Each question has exactly one defensible answer
  (or one defensible set). If experts dispute it, ask what the dispute is, not
  who is right. Check every \`data-correct\` and \`data-answer\` against your
  source twice: a wrong key is worse than a wrong sentence, because the page
  tells the reader they were wrong.
- **Points.** A question is worth 1; \`data-points="2"\` weights one. The score
  is points earned over points possible.
- **The result.** \`.q-score\` is filled by the runtime (the score, the
  percentage, a meter). Write 3 or 4 \`.band\`s, each with \`data-min\` (the
  lowest percentage it covers; one must be \`0\`) and \`data-label\` (two or
  three words, used in the share text): a name for the level and two
  sentences that say honestly what the reader knows and what to look at
  again. Only the band the score reaches is shown. Be kind at the bottom and
  specific at the top. After the bands put what holds for every reader: the
  takeaway, the sources and method. The runtime adds the by-topic breakdown,
  the answer list and the buttons after the bands; to place them yourself,
  put empty \`<div class="q-topics">\`, \`<div class="q-review">\` and
  \`<div class="q-actions">\` where you want them.
- **The start screen** is the story's first screen and its share image: the
  headline as a challenge, what the quiz covers, how many questions and how
  long, and one \`<button data-start>\`. No question or answer on it.
- **Don't give the answers away.** Nothing before a question may contain its
  answer (the intro, an earlier explanation, the \`<meta name="description">\`).
  Put \`data-no-narrate\` on every \`.explain\` and on the result, so the
  Listen player reads the questions and not their answers.
- **Design.** Style \`.question\`, \`.q-opt\` (an option's button: the runtime
  wraps each \`<li>\`'s content in one, with a \`.q-key\` letter), \`.explain\`,
  \`.q-verdict\` ("Correct", "Not quite…"), \`.band\` and \`.q-score-num\` your
  way; the format's defaults are plain and at zero specificity, so your rules
  win. After an answer the question gets \`.is-answered\` and \`.is-right\`,
  \`.is-partial\` or \`.is-wrong\`, and each option \`.is-right\`, \`.is-wrong\`,
  \`.is-picked\` or \`.is-missed\`. Tokens for your \`:root\`: \`--quiz-right\`,
  \`--quiz-wrong\`, \`--quiz-partial\`, \`--quiz-card\` (an option's
  background), \`--quiz-width\`. Right and wrong must not rely on red and
  green alone; the runtime's tick and cross stay.
- **Nothing is stored.** The site's sandbox has no storage, so a reload
  starts again and there is no leaderboard; don't promise one. To react to
  the game, listen for \`quiz:answer\` on a question (\`event.detail\`:
  \`index\`, \`earned\`, \`points\`, \`correct\`) and \`quiz:complete\` on
  \`.quiz\` (\`score\`, \`max\`, \`percent\`, \`band\`, \`topics\`, \`answers\`).
- **The one-column view.** Without the runtime every screen stacks, right
  options are marked and explanations are open, so the page reads as an
  illustrated Q&A. Add \`html:not(.quiz-on) [data-start] { display: none }\`
  to your own CSS, so the start button is gone even if the format's
  stylesheet can't load.`
}

function trailSection(app: HtmlStoryApp): string {
  return `The story is a board game the reader plays: a dice race along a trail of
numbered squares, from where the story starts to where it ends, for two to
four players on one device (friends passing a phone round, or one reader
against the computer). The story is in the squares. A square can carry a
player forward, send them back, cost them a turn, give them another roll or
ask them a question, and every one of those is a real moment of the story
with a line on what happened and why. A game takes five to ten minutes, and
the players should finish knowing how the journey went: what helped, what it
cost, and in what order.

A hosted runtime does the game: the start screen's player picker (2 to 4,
against the computer or friends), the board (it lays your squares out as a
grid that winds from bottom left to the top, sized to the screen), a solid
line for every move forward and a dotted one for every move back, the pieces
and their hops, the die and the Roll button, whose turn it is, a square's
card over the board when someone lands on it, the question buttons and their
marking, missed turns and extra rolls, the result screen (who got home first,
the standings, Play again, Share), reading any square by tapping its tile,
and "Read the whole trail" (every square in one column, which is also what
readers without JavaScript get). You write the squares, the start and result
screens, their design and their charts.

${skeleton(
  'trail',
  app,
  `<main class="stage" aria-label="<headline>, a game">
  <div class="trail" data-title="<short title, used when the result is shared>" data-squares="44">
    <section class="t-intro" data-unit>
      <p class="kicker">Game · <subject></p>
      <h1>…the headline, as a race…</h1>
      <p class="dek">…what the journey is, in a sentence…</p>
      <div class="t-setup"></div>   <!-- the runtime's player picker goes here -->
      <button type="button" data-start>Play</button>
      <p class="how">Roll, move, and do what the square says. First home wins.</p>
      <ol class="players">
        <li data-color="#c9a24b"><i class="ph ph-anchor" aria-hidden="true"></i>Odysseus</li>
        <li data-color="#4fa592"><i class="ph ph-sailboat" aria-hidden="true"></i>Eurylochus</li>
        …up to four…
      </ol>
    </section>

    <ol class="squares">
      <li class="square" data-unit data-at="1" data-label="Troy">
        <i class="ph ph-flag-pennant sq-art" aria-hidden="true"></i>
        <h3>Troy</h3>
        <p>…where everyone starts, and what is at stake…</p>
      </li>
      <li class="square" data-unit data-at="13" data-label="Aeolus" data-move="+5">
        <i class="ph ph-wind sq-art" aria-hidden="true"></i>
        <h3>The bag of winds</h3>
        <p>…what happened here and why it carries a player forward…</p>
        <p class="src">Source: …</p>
      </li>
      <li class="square" data-unit data-at="19" data-label="The bag opens" data-to="14">…a setback, back to square 14…</li>
      <li class="square" data-unit data-at="24" data-label="Circe" data-skip>…miss a turn…</li>
      <li class="square" data-unit data-at="23" data-label="Hermes" data-again>…roll again…</li>
      <li class="square question" data-unit data-at="30" data-label="The Sirens" data-right="+3" data-wrong="-1">
        <i class="ph ph-music-notes sq-art" aria-hidden="true"></i>
        <h3>…the question…</h3>
        <ol class="options">
          <li>…</li>
          <li data-correct>…</li>
          <li>…</li>
        </ol>
        <div class="explain" data-no-narrate>
          <p>…the answer, why, and what the tempting wrong option really is…</p>
          <p class="src">Source: …</p>
        </div>
      </li>
      <li class="square" data-unit data-at="32" data-label="The strait"><i class="ph ph-spiral sq-art" aria-hidden="true"></i></li>
      …
      <li class="square" data-unit data-at="44" data-label="Ithaca">…the finish…</li>
    </ol>

    <section class="t-result" data-unit data-no-narrate>
      <h2>…</h2>
      <p class="t-winner"></p>
      <ol class="t-standings"></ol>
      <p class="t-stats"></p>
      <p data-when="win">…shown to a reader who beat the computer, and after any game between friends…</p>
      <p data-when="lose">…shown to a reader the computer beat…</p>
      <div class="after"><h3>Sources and method</h3><ol>…</ol></div>
    </section>
  </div>
</main>`,
)}

- **The board is the story's spine.** Pick a story with a start, an end and
  an order between them: a voyage, a career, a campaign, a season, a
  project, a life. Square 1 is where it begins and the last square where it
  ends; everything between is in the order it happened. If the story has no
  order, it isn't a trail: write a quiz or a deck.
- **30 to 50 squares** (\`data-squares\` on \`.trail\`; 44 is a good default).
  You only write the squares that say something: give each a \`data-at\` (its
  number), and the ones you leave out are plain tiles. Number every square
  you write, so adding one later doesn't shift the rest.
- **About a third of the squares do something**, one effect each:
  - \`data-move="+5"\` or \`data-move="-6"\` moves whoever lands there forward
    or back; \`data-to="14"\` sends them to a square by number (use it when the
    destination means something: blown back to the island you just left).
  - \`data-skip\` costs the next turn (\`data-skip="2"\`: two): a delay, a
    detention, a winter.
  - \`data-again\` gives another roll: a small piece of luck.
  - \`class="square question"\` with \`<ol class="options">\` asks a question;
    \`data-right="+3"\` and \`data-wrong="-2"\` (the defaults) say what each
    answer does. Use \`data-wrong="0"\` for a question that can only help.
  A good board has 5 to 8 moves forward, 5 to 8 back, 2 or 3 missed turns or
  extra rolls and 3 to 5 questions, spread along the whole trail, with a few
  plain squares between any two.
- **The size of a move is your judgement of the moment.** A small mistake is
  2 or 3 squares, a disaster 5 to 8, and nothing sends a player back more
  than a quarter of the board. Say in "Sources and method" that the distances
  are the game's judgement, not data. Never invent an event to fill a gap:
  a plain square is fine.
- **Only a square reached by the dice triggers.** A move never chains, so
  send every \`data-move\` and \`data-to\` to a plain square (and have a right
  answer land on one too). Put a named, plain square where a big move lands
  (\`data-label="Aeolia, again"\`), with a line of its own: it is read when a
  player taps it.
- **Every square that does something says why.** A heading (the moment, not
  "Go back 5") and two or three sentences: what happened, what it cost or
  saved, and a source line. The card opens over the board when a player lands
  there and stays until they press Continue, so the whole table reads it.
  Keep it short enough to fit a phone screen without scrolling; give the two
  or three biggest moments a big number (\`<span data-count="600">600</span>\`)
  or a small chart, which plays when the card opens. The runtime adds the
  square's number and what it does ("Back 5 to square 14") above your heading
  and says who landed; don't write either.
- **Questions** are the one place knowing the story changes the race. One
  right answer, marked \`data-correct\`, among 3 or 4 plausible options (best
  of all, options that are true of something else, which the explanation then
  says). Ask about the moment the square stands for, and place the question
  on the trail where that moment happens. A question is asked once a game:
  whoever lands there first answers it, in front of everyone, and after that
  the square is spent. Its \`.explain\` opens once it is answered and reads the
  same whoever answered and however; put \`data-no-narrate\` on it.
- **Don't give the answers away.** Nothing a player can read before a
  question may contain its answer: not the start screen, not the
  \`<meta name="description">\`, and not the card of an earlier square (players
  read those as the game goes, and can tap any tile).
- **Tiles.** \`data-label\` is the square's name on its tile: one to three
  short words, 14 characters at most (phones hide it and show only the
  picture). A child with class \`sq-art\` is the tile's picture: a Phosphor
  icon (\`<i class="ph ph-wind sq-art" aria-hidden="true">\`), an emoji, or a
  small \`<img>\`; it shows on the tile and nowhere else. A square that does
  something and has no picture gets an arrow, a question mark or an hourglass.
  A square can be only a name and a picture (\`<li class="square" data-unit
  data-at="32" data-label="The strait">…</li>\`): scenery that makes the board
  a place. Label the start, the finish, every square with an effect and a few
  plain ones.
- **The pieces.** \`<ol class="players">\` on the start screen names up to four
  pieces, in order: \`<li data-color="#hex">Name</li>\`, with an \`<i>\`,
  \`<img>\` or \`<svg>\` inside as the piece's face (else its initial). Name
  them from the story (four captains, four parties, four cars), give them
  four colours that read against your tiles, and make their faces differ, so
  nobody tells them apart by colour alone. The reader plays the first.
  Without the list the pieces are Player 1 to 4.
- **The start screen** is the story's first screen and its share image: the
  headline as a race, the journey in a sentence, then
  \`<div class="t-setup"></div>\` and \`<button data-start>\` (keep both on the
  first phone screen), then how to play in two sentences and the pieces.
- **The result.** The runtime fills \`.t-winner\` (who got home first),
  \`.t-standings\` (everyone, with their square, rolls and questions) and
  \`.t-stats\`, and adds Play again and Share. Write a \`data-when="win"\` and
  a \`data-when="lose"\` line (one is shown: a reader beaten by the computer
  gets "lose", everyone else "win"), then what holds for every player: what
  the journey really cost or took, with a chart if one says it best, and the
  sources and method. Put \`data-no-narrate\` on the section.
- **Rules you can change** on \`.trail\`: \`data-die="6"\` (the die's sides),
  \`data-exact\` (the finish needs an exact roll; leave it off unless the
  story is about a hard landing), \`data-players="2"\` (how many the picker
  starts on), \`data-bot="0.6"\` (how often the computer answers a question
  right).
- **Design.** The board is yours to dress. Style \`.t-tile\` (a tile: it gets
  \`data-kind\` = \`plain\`, \`lift\`, \`slide\`, \`skip\`, \`again\`,
  \`question\`, \`start\` or \`finish\`, and \`.is-spent\` once its question is
  asked), \`.t-num\`, \`.t-art\`, \`.t-label\`, \`.t-board\` (give it a
  background: a sea, a map, a pitch), a square's card (\`.square\`, with the
  same \`data-kind\`), \`.t-opt\` (a question's option), \`.explain\`,
  \`.t-winner\` and \`.t-standings\`; the format's defaults are plain and at
  zero specificity, so your rules win. Don't position tiles or size the
  board: the runtime lays it out for the screen. Tokens for your \`:root\`:
  \`--trail-lift\` (moves forward: tiles, lines, chips), \`--trail-slide\`
  (moves back and missed turns), \`--trail-ask\` (questions and extra rolls),
  \`--trail-tile\`, \`--trail-card\`, \`--trail-p1\` to \`--trail-p4\` (the
  pieces, when \`.players\` gives no colour). Forward and back must not rely on
  colour alone; the runtime's solid and dotted lines and its arrows stay.
- **Nothing is stored, and nobody is online.** The site's sandbox has no
  storage and the game is played on one device, so a reload starts again and
  there is no leaderboard or room to join; don't promise either. To react to
  the game, listen on \`.trail\` for \`trail:move\` (\`event.detail.events\`:
  each \`roll\`, \`move\`, \`skip\`, \`again\`, \`ask\`, \`answer\`, \`win\` and
  \`turn\`, with the player \`p\` and the squares) and \`trail:complete\`
  (\`winner\`, \`rolls\`, \`players\`).
- **The one-column view.** Without the runtime the start screen, every
  square you wrote (with its number and what it does), and the result stack
  into one page, right options marked and explanations open: the story in
  order. Read it top to bottom; it must stand as an article. Add
  \`html:not(.trail-on) [data-start] { display: none }\` to your own CSS, so
  the start button is gone even if the format's stylesheet can't load.`
}

/** What a duel deals on each site: the rows its brief can already carry. */
function duelDeck(app: HtmlStoryApp): string {
  if (app === 'footshorts') {
    return `- **What to deal here.** When this brief carries matches, deal from them: a
  card a team of the matchday or a row of the league table, or a card a
  player where the match context gives every one of them the same numbers.
  Take every figure from the context's tables as printed; a stat the context
  has for some cards and not others is not a stat of this deck.\n`
  }
  if (app === 'vizf1') {
    return `- **What to deal here.** When this brief carries sessions, deal from them: a
  card a driver (or a card a team), with numbers the race context states for
  every one of them: grid and finishing position, best lap, pit stops, laps
  led, top speed, points. Lap times and positions are "lower wins" stats
  (\`data-low\`). Take every figure from the context as printed.\n`
  }
  if (app === 'viznba') {
    return `- **What to deal here.** When this brief carries games, deal from them: a
  card a player, from the box score's player lines (points, rebounds,
  assists, minutes, plus-minus, turnovers as a "lower wins" stat). Leave out
  players who did not play. Take every figure from the context as printed.\n`
  }
  return ''
}

function duelSection(app: HtmlStoryApp): string {
  return `The story is a card game the reader plays, for two to four players on one
device (friends passing a phone round, or one reader against the computer).
Each card is one row of data: a player, a driver, a country, a ship. The deck
is shuffled and dealt. Whoever has the call looks at their top card and picks
the stat they think it wins on; every player's top card is turned over, and
the best number on that stat takes all of them and calls next. The data is
the game: nothing is invented, and the numbers on the cards decide every
round. A game takes about five minutes, and the players should finish knowing
the set: who leads on what, by how much, and which famous card is ordinary
at everything but one thing.

A hosted runtime does the game: the start screen's player picker (2 to 4,
against the computer or friends), the shuffle and the deal, the table (a seat
a player, with the top card of each pile, face down until the stat is
called), calling a stat by pressing its row, the computer's calls, turning
the cards over and marking who won, the pot when a round is level, who calls
next, the last round, the result screen (who holds the most cards, the
standings, Play again, Share), reading any face-up card by tapping it, and
"Read the deck" (every card in a grid with where it ranks on each stat, which
is also what readers without JavaScript get, minus the ranks). You write the
cards, the stats, the start and result screens, their design and their
charts.

${skeleton(
  'duel',
  app,
  `<main class="stage" aria-label="<headline>, a card game">
  <div class="duel" data-title="<short title, used when the result is shared>">
    <section class="d-intro" data-unit>
      <p class="kicker">Card game · <subject></p>
      <h1>…the headline…</h1>
      <p class="dek">…what the deck is, in a sentence…</p>
      <div class="d-setup"></div>   <!-- the runtime's player picker goes here -->
      <button type="button" data-start>Deal the cards</button>
      <p class="how">Pick the number you think your card wins on. The best one takes the round.</p>
      <ul class="d-stats">
        <li data-stat="width"><b>Width</b> Diameter in kilometres.</li>
        <li data-stat="density"><b>Density</b> Kilograms per cubic metre. Water is 1,000.</li>
        <li data-stat="lap" data-low><b>Lap</b> Earth days to go once round the Sun.</li>
        …4 to 6 stats; data-low where the lower number wins…
      </ul>
      <ol class="players">
        <li data-color="#f2b84b"><i class="ph ph-binoculars" aria-hidden="true"></i>Galileo</li>
        …up to four…
      </ol>
    </section>

    <ol class="cards">
      <li class="card" data-unit data-id="titan" data-color="#e0a03c">
        <i class="ph ph-planet c-art" aria-hidden="true"></i>
        <p class="c-kicker">Moon of Saturn</p>
        <h3>Titan</h3>
        <dl class="c-stats">
          <dt>Width</dt><dd data-stat="width" data-value="5150">5,150 km</dd>
          <dt>Density</dt><dd data-stat="density" data-value="1880">1,880 kg/m³</dd>
          <dt>Lap</dt><dd data-stat="lap" data-value="15.945421">15.9 days</dd>
          …the same stats, in the same order, on every card…
        </dl>
        <p class="c-note">…one or two sentences on what this card's numbers say…</p>
      </li>
      …20 to 32 cards…
    </ol>

    <section class="d-result" data-unit data-no-narrate>
      <h2>…</h2>
      <p class="d-winner"></p>
      <ol class="d-standings"></ol>
      <p class="d-recap"></p>
      <p data-when="win">…shown to a reader who beat the computer, and after any game between friends…</p>
      <p data-when="lose">…shown to a reader the computer beat…</p>
      <p data-when="draw">…shown when the game ends level (optional)…</p>
      <div class="after"><h3>Sources and method</h3><ol>…</ol></div>
    </section>
  </div>
</main>`,
)}

- **The deck is a set of like things.** One kind of thing, one card each: the
  players of a match, the drivers of a season, the G20, the ships of a fleet.
  A reader must be able to hold any two cards side by side and find the
  comparison fair. If the story is a sequence of events, it isn't a deck:
  write a trail game or a book.
- **Every number is real, and means the same on every card.** Take each stat
  from one source and one definition (the same season, the same unit, the
  same way of counting) for the whole deck. Never estimate, round up or
  borrow a figure to fill a hole: leave the card out, or drop the stat. A
  card with no number for a stat loses every round that stat is called in.
${duelDeck(app)}- **20 to 32 cards.** Everyone is dealt the same number and the rest stay in
  the box, so 20, 24 or 28 deal cleanly to two and four players. Under 12
  there is no game; over 40 most cards are never seen.
- **4 to 6 stats, each ranking the deck its own way.** This is the design
  work, and the lint checks it by playing the deck (below):
  - Pick stats that put *different* cards on top. If one card is the best at
    everything, whoever is dealt it cannot lose it. Give the stars something
    to lose on: age, cost, fouls, errors, time taken, a per-game rate next to
    a total.
  - No twins. Two stats that rank the deck the same way (goals and shots on
    target, wins and points) are one choice shown twice: keep one.
  - No flat stats. A stat most cards share a value on (red cards, titles
    won, anything that is mostly zero) ends rounds level. Prefer measures
    with a different number on nearly every card.
  - \`data-low\` on a stat's \`<li>\` in \`.d-stats\` means the lower number wins
    (a lap time, an age, goals conceded). Decide which way each stat wins and
    say so in its line; the runtime adds an arrow and "Higher wins" or "Lower
    wins" to it and to every card's row.
- **\`.d-stats\` is the legend** and the order of play: a \`<li
  data-stat="key">\` a stat, with its name in a \`<b>\` (one or two words: it
  is the row's label on a phone) and then what it measures, in what unit,
  over what period. Put it on the start screen.
- **A stat on a card** is \`<dt>Label</dt><dd data-stat="key"
  data-value="15.945421">15.9 days</dd>\`: \`data-value\` is the number that
  is compared (plain digits, a dot for decimals, no commas or units), and the
  text is what the players read (rounded, with its unit). Every card lists
  every stat, with the same keys, in the order of \`.d-stats\`. Write the
  cards in the markup; don't build them with a script.
- **A card says something.** Its heading is its name. \`.c-kicker\` is a short
  line above it (the team, the role, the kind of thing). \`.c-note\` is one or
  two sentences on what this row's numbers say: the stat it tops, the one
  that gives it away, the gap to the next card. This is where the story is
  told, a card at a time; keep it short enough that the whole card fits a
  phone screen. Give the two or three most surprising cards a line worth
  quoting.
- **A card's look.** A child with class \`c-art\` is its picture: a photo or
  crest (\`<img class="c-art" …>\`, credited in the sources), a Phosphor icon,
  or a shape you draw in CSS; it shows at the top of the card on the table
  and in the deck. \`data-color\` on the card is its own colour (a team's, a
  country's): the stripe along its top, and \`var(--c)\` in your CSS. Make
  cards that differ at a glance.
- **The rules, as the runtime plays them.** Cards are shuffled and dealt
  face down. The first player has the first call. The caller sees their top
  card and calls a stat; every player's top card is turned over; the best
  number takes all of them, puts them under their pile and calls next. A
  level round sends the cards to a pot, which goes to whoever wins the next
  round. A player with no cards is out. The game ends when one player holds
  every card, or after the last round (\`data-rounds\` on \`.duel\`; left off,
  enough rounds for every card to come up about twice), when the most cards
  wins. Against the computer the reader always sees their own top card;
  between friends only the caller's card is face up.
- **The lint plays the deck 300 times** with every call the best one for the
  card in hand, and warns when one card wins nearly every round it is played
  in, when a card never wins, when one stat is the right call most of the
  time, when a stat is never worth calling, or when too many rounds are
  level. A warning there is about the deck, not the page: change a stat,
  don't change a number.
- **The players.** \`<ol class="players">\` on the start screen names up to
  four players, in order: \`<li data-color="#hex">Name</li>\`, with an
  \`<i>\`, \`<img>\` or \`<svg>\` inside as the player's face (else their
  initial). Name them from the story, with four colours that read against
  your page. The reader plays the first. Without the list they are Player 1
  to 4.
- **The start screen** is the story's first screen and its share image: the
  headline, the deck in a sentence, then \`<div class="d-setup"></div>\` and
  \`<button data-start>\` (keep both on the first phone screen), how to play
  in two sentences, the stats and the players.
- **The result.** The runtime fills \`.d-winner\` (who won, with how many
  cards), \`.d-standings\` (everyone, with their cards and rounds won) and
  \`.d-recap\` (the stat called most and the card that won most), and adds
  Play again and Share. Write a \`data-when="win"\` and a \`data-when="lose"\`
  line (one is shown: a reader beaten by the computer gets "lose", everyone
  else "win"; a \`data-when="draw"\` line is shown instead when the game ends
  level), then what holds for every player: what the numbers show about the
  set, with a chart if one says it best, and the sources and method (every
  stat's source, its definition and its date). Put \`data-no-narrate\` on the
  section.
- **Settings** on \`.duel\`: \`data-rounds="21"\` (the last round),
  \`data-players="2"\` (how many the picker starts on), \`data-bot="0.75"\`
  (how often the computer calls its card's best stat; the rest of the time it
  calls any).
- **Design.** The cards are yours to dress. Style \`.card\` (a written card:
  the deck, and the card that opens when a player taps one) and \`.d-face\`
  (the same card on the table; it gets \`.is-pick\` while its player is
  choosing, then \`.is-win\`, \`.is-lose\` or \`.is-tie\`), \`.d-face-art\`,
  \`.d-face-kicker\`, \`.d-face-name\`, \`.d-row\` (a stat on the table: a
  button; \`.is-called\` on the round's stat), \`.d-back\` (the back of a
  card: give the deck a back of its own), \`.d-seat\`, \`.d-winner\` and
  \`.d-standings\`; the format's defaults are plain and at zero specificity,
  so your rules win. Don't position the seats or size the cards: the runtime
  lays the table out for the screen. Tokens for your \`:root\`:
  \`--duel-win\`, \`--duel-lose\`, \`--duel-tie\` (a round's marks),
  \`--duel-card\` (a card's background), \`--duel-back\`, \`--duel-p1\` to
  \`--duel-p4\` (the players, when \`.players\` gives no colour). Winning and
  losing must not rely on colour alone; the runtime's ✓, ✕ and = stay.
- **Nothing is stored, and nobody is online.** The site's sandbox has no
  storage and the game is played on one device, so a reload starts again and
  there is no leaderboard or room to join; don't promise either. To react to
  the game, listen on \`.duel\` for \`duel:move\` (\`event.detail.events\`:
  each \`call\`, \`show\`, \`take\`, \`tie\`, \`out\`, \`win\`, \`draw\` and
  \`turn\`, with the player \`p\`, the stat and the cards) and
  \`duel:complete\` (\`winner\`, \`rounds\`, \`players\`).
- **The deck as one page.** Without the runtime the start screen, the stats,
  every card with its numbers and its line, and the result stack into one
  page: a reference table you can read. It must stand as an article. Add
  \`html:not(.duel-on) [data-start] { display: none }\` to your own CSS, so
  the start button is gone even if the format's stylesheet can't load.`
}

/** What a mystery deals on each site: the duel's rows, read as clues. */
function mysteryDeck(app: HtmlStoryApp): string {
  const deal = duelDeck(app)
  return deal ? deal.replace('- **What to deal here.**', '- **What to deal here** (as for a card duel).') : ''
}

function mysterySection(app: HtmlStoryApp): string {
  return `The story is a guessing game the reader plays, alone or with up to three
others on one device (friends passing a phone round, or against the
computer). Each card is one row of data: a planet, a country, a club, a
player. A card is drawn in secret and its clues come out one at a time, the
vaguest first: one of its numbers and where that number ranks among the
whole deck ("2,376 km: 13th highest of 20"), then the next number, then the
lines you wrote about it. Everyone guesses from the line-up of every card in
the deck, and the earlier the right guess, the more it scores. Each player
gets one guess a card, so guessing early is a gamble. The data is the game:
nothing is invented, and the clues are the card's own numbers. A game is five
cards and takes about five minutes; players should finish knowing which
numbers give a card away and which hide it among the others.

A hosted runtime does the game: the start screen's player picker (just me, or
2 to 4 against the computer or friends), the secret draw, the order of the
clues (each card's numbers from the one most other cards sit near to the one
that singles it out, then your written clues in your order), each clue's rank
in the deck, the line-up to guess from, turns and passes, the computer's
guesses, ruling out a wrong guess for everyone, the score, turning the card
over (tap it to read the card), the result screen (the score, the standings,
each card and who named it on which clue, Play again, Share), and "Read the
deck" (every card in a grid with its numbers and clues, which is also what
readers without JavaScript get). You write the cards, the stats, the written
clues, the start and result screens, their design and their charts.

${skeleton(
  'mystery',
  app,
  `<main class="stage" aria-label="<headline>, a guessing game">
  <div class="mystery" data-title="<short title, used when the result is shared>">
    <section class="m-intro" data-unit>
      <p class="kicker">Mystery card · <subject></p>
      <h1>…the headline…</h1>
      <p class="dek">…what the deck is, in a sentence…</p>
      <div class="m-setup"></div>   <!-- the runtime's player picker goes here -->
      <button type="button" data-start>Draw the first card</button>
      <p class="how">A card is drawn in secret and its numbers come out one at a time. Name it early for more points: one guess a card.</p>
      <ul class="d-stats">
        <li data-stat="width"><b>Width</b> Diameter in kilometres.</li>
        <li data-stat="density"><b>Density</b> Kilograms per cubic metre. Water is 1,000.</li>
        …4 to 6 stats; data-low where the lowest ranks first…
      </ul>
      <ol class="players">…optional: up to four, as in a card duel…</ol>
    </section>

    <ol class="cards">
      <li class="card" data-unit data-id="titan" data-color="#e0a03c">
        <i class="ph ph-planet c-art" aria-hidden="true"></i>
        <p class="c-kicker">Moon of Saturn</p>
        <h3>Titan</h3>
        <dl class="c-stats">
          <dt>Width</dt><dd data-stat="width" data-value="5150">5,150 km</dd>
          <dt>Density</dt><dd data-stat="density" data-value="1880">1,880 kg/m³</dd>
          …the same stats, in the same order, on every card…
        </dl>
        <p class="c-note">…one or two sentences on what this card's numbers say…</p>
        <ol class="c-clues">
          <li>Christiaan Huygens found it in 1655.</li>
          <li>Lakes and rivers of liquid methane lie on its surface.</li>
        </ol>
      </li>
      …16 to 32 cards…
    </ol>

    <section class="m-result" data-unit data-no-narrate>
      <h2>…</h2>
      <p class="m-winner"></p>
      <ol class="m-standings"></ol>
      <ol class="m-recap"></ol>
      <p data-when="solo">…shown after a game alone…</p>
      <p data-when="win">…shown to a reader who beat the computer, and after any game between friends…</p>
      <p data-when="lose">…shown to a reader the computer beat…</p>
      <p data-when="draw">…shown when the game ends level (optional)…</p>
      <div class="after"><h3>Sources and method</h3><ol>…</ol></div>
    </section>
  </div>
</main>`,
)}

- **The deck is written exactly as a card duel's.** \`.d-stats\` names the
  stats, every \`<li class="card">\` has a heading, a \`<dl class="c-stats">\`
  of \`<dd data-stat="key" data-value="…">\`, a \`.c-kicker\`, a \`.c-art\` and
  a \`.c-note\`. A duel deck becomes a mystery by changing its wrapper and its
  start and result screens, and adding the written clues.
- **The deck is a set of like things the reader might know.** One kind of
  thing, one card each, famous enough that a player has a hunch: the planets,
  the G20, the clubs of a league, the players of a final. The line-up shows
  every card's name and picture, so a reader is choosing among names they can
  read.
- **Every number is real, and means the same on every card.** One source and
  one definition per stat for the whole deck. Never estimate a figure to
  fill a hole: a card without a number gives one clue fewer.
${mysteryDeck(app)}- **16 to 32 cards.** Under 12 the line-up is a coin toss; over 40 it no longer
  fits a phone.
- **4 to 6 stats that spread the deck.** A number is a clue through its rank,
  so pick stats with a different number on nearly every card, that rank the
  deck in different orders. The runtime puts each card's vaguest number first
  (the one most other cards sit close to), so a card that leads the deck on
  one stat still starts hidden. \`data-low\` on a stat's \`<li>\` ranks the
  lowest number first (a lap time, an age).
- **Written clues: two or three a card, in \`<ol class="c-clues">\`, the
  vaguest first.** They come out after the numbers, and they are where the
  story is told. Start with a fact several cards share (who found it, its
  decade, its continent), end with the one only this card fits. Never name
  the card, and never repeat a number from its stats. Every clue is a fact
  from your sources, as exact as a number.
- **A card says something.** \`.c-note\` is one or two sentences on what this
  card's numbers say. It shows when the card is turned over and in the deck,
  never as a clue.
- **A card's look.** \`c-art\` is its picture (an \`<img>\`, a Phosphor icon,
  a CSS shape), shown in the line-up at about 34px and on the turned card;
  pick art that tells cards apart at that size. \`data-color\` is the card's
  own colour, \`var(--c)\` in your CSS.
- **The rules, as the runtime plays them.** Five cards a game
  (\`data-rounds\`), none twice. A card is drawn and its first clue shown.
  Players take turns, starting with a different player each card: guess a
  card from the line-up, or pass. A right guess scores a point for every
  clue still to come, plus one, and ends the card. A wrong guess rules that
  card out of the line-up for everyone and ends that player's go at this
  card. When every player still in has passed, the next clue comes out. When
  the clues run out, or everyone has guessed wrong, the card is turned over
  and nobody scores. Most points after the last card wins; alone, the score
  is out of the most the five cards could have scored.
- **The lint plays the deck 300 times** with two players guessing from
  fuzzy memory of the ranks, and warns when cards are named on their first
  clue, when cards are drawn and never named, when one card is rarely named,
  or when two cards have the same numbers. A warning there is about the deck:
  change a stat or sharpen a written clue, never a number.
- **The start screen** is the story's first screen and its share image: the
  headline, the deck in a sentence, \`<div class="m-setup"></div>\` and
  \`<button data-start>\` (keep both on the first phone screen), how to play
  in two sentences, and the stats.
- **The result.** The runtime fills \`.m-winner\` (the score, or who won),
  \`.m-standings\` (everyone's points; hidden alone) and \`.m-recap\` (each
  card drawn, who named it and on which clue), and adds Play again and Share.
  Write \`data-when\` lines: \`solo\` after a game alone, \`win\` and \`lose\`
  against the computer (and \`win\` between friends), \`draw\` when it ends
  level. Then what holds for every player: which numbers give the deck away,
  with a chart if one says it best, and the sources and method. Put
  \`data-no-narrate\` on the section.
- **Settings** on \`.mystery\`: \`data-rounds="5"\` (cards a game),
  \`data-players="1"\` (where the picker starts), \`data-bot="0.6"\` (how
  sharp the computer is, 0 to 1).
- **Design.** Style \`.card\` (a written card: the deck, and the card that
  opens when the mystery is turned over), \`.m-back\` (the face-down mystery
  card: give it the deck's own back), \`.m-face\`, \`.m-face-art\`,
  \`.m-face-name\` (the turned card; \`.is-solved\` when someone named it),
  \`.m-clue\` (\`.is-stat\` with \`.m-clue-label\`, \`.m-clue-val\` and
  \`.m-clue-rank\`, or \`.is-text\`), \`.m-suspect\` (a line-up button;
  \`.is-picked\`, \`.is-out\` and \`.is-answer\`), \`.m-suspect-art\`,
  \`.m-suspect-name\`, \`.m-winner\`, \`.m-standings\` and \`.m-recap\`. The
  defaults are plain and at zero specificity. Tokens for your \`:root\`:
  \`--mystery-right\`, \`--mystery-wrong\`, \`--mystery-card\`,
  \`--mystery-back\`, \`--mystery-p1\` to \`--mystery-p4\`. Right and wrong must
  not rely on colour alone; the runtime strikes out a wrong guess.
- **Nothing is stored, and nobody is online.** A reload starts again; don't
  promise a leaderboard. To react to the game, listen on \`.mystery\` for
  \`mystery:move\` (\`event.detail.events\`: each \`guess\`, \`pass\`,
  \`clue\`, \`turn\`, \`solve\`, \`reveal\`, \`next\`, \`win\`, \`draw\` and
  \`done\`) and \`mystery:complete\` (\`winner\`, \`score\`, \`best\`,
  \`players\`, \`rounds\`).
- **The deck as one page.** Without the runtime the start screen, the stats,
  every card with its numbers, its line and its clues, and the result stack
  into one page. It must stand as an article. Add
  \`html:not(.mystery-on) [data-start] { display: none }\` to your own CSS.`
}

function enterSection(format: PagedHtmlStoryFormat, app: HtmlStoryApp): string {
  const unit = HTML_STORY_FORMAT_META[format].unit
  const travelBoard = isTravelBoard(format, app)
  const verb =
    format === 'book'
      ? 'turned to'
      : format === 'board'
        ? 'flown to'
        : format === 'recap' || format === 'collage'
          ? 'scrolled to'
          : 'shown'
  const board =
    format === 'board'
      ? `
- The board draws every chart in its start state when it loads, so the
  overview shows the whole board; \`play()\` runs when the reader gets close.
  Make the start state readable (axes and labels drawn, data at zero).
- A chart can also return \`anchor: function (key) { return [x, y] }\` in its
  own pixels (a map projects place \`key\`), for strings to pin to.`
      : ''
  const trigger =
    format === 'quiz'
      ? `Nothing here is scroll-triggered. A chart in a question's prompt builds and
plays once, when the question is shown; a chart inside its \`.explain\` waits
for the answer and plays when the explanation opens`
      : format === 'trail'
      ? `Nothing here is scroll-triggered. A chart on the start or result screen builds
and plays once, when that screen is shown; a chart in a square builds and
plays when its card opens (inside a question's \`.explain\`: when it is
answered)`
      : format === 'duel'
      ? `Nothing here is scroll-triggered. A chart on the start or result screen builds
and plays once, when that screen is shown; a chart in a card builds and plays
when a player opens that card over the table (keep charts off the cards
unless one is the point of the card: the numbers are the card)`
      : format === 'mystery'
      ? `Nothing here is scroll-triggered. A chart on the start or result screen builds
and plays once, when that screen is shown; a chart in a card builds and plays
when the card is turned over and a player opens it (keep charts off the
cards: a chart would give the card away)`
      : format === 'recap'
      ? `Charts aren't tied to scroll position. A chart builds and plays once, when its
chapter becomes the one being read`
      : format === 'collage'
        ? `The cut-paper pieces follow the scroll; a registered chart doesn't. It builds
and plays once, when its scene comes up the screen`
        : `Nothing here is scroll-triggered. A chart builds and plays once, when its
${unit} is ${verb}`
  const maps =
    format === 'recap'
      ? `- The replay is the race's map: don't add a Mapbox or MapLibre map of the
  circuit. A map of somewhere else (the calendar, a driver's home) is a D3-geo
  chart.`
      : travelBoard
        ? `- The day's map is a chart too (see "The map is a chart" above); a map of
  somewhere bigger (the flight in, the country) is D3-geo with world-atlas
  TopoJSON. A live map canvas doesn't belong inside a scaled ${unit}.`
        : format === 'collage'
          ? `- Maps are charts cut from paper: D3-geo with world-atlas or us-atlas
  TopoJSON on a \`.paper.cool\` sheet, the land filled in a paper colour with a
  drop shadow, the route a dashed thread, each stop a numbered pin with a
  typed slip. Not a Mapbox or MapLibre canvas: a live map isn't paper.`
          : `- Maps are charts too: D3-geo with world-atlas or us-atlas TopoJSON. A Mapbox
  or MapLibre canvas doesn't belong inside a scaled ${unit}.`
  const example =
    format === 'recap'
      ? `A complete example, the 2024 Austrian Grand Prix told as a race recap:`
      : travelBoard
        ? `A complete example, day 3 of the New York trip as a trip board, is the
story \`${TRAVEL_BOARD_EXAMPLE.slug}\`:
${HTML_STORY_APP_META.travel.siteUrl}/s/${TRAVEL_BOARD_EXAMPLE.slug} (behind that trip's
password; its source is \`${TRAVEL_BOARD_EXAMPLE.path}\` in the vismay
repository). It is private, so for the runtime's mechanics alone, read the
public reference board, the Odyssey voyage told as ${TITLES[format]}:`
        : format === 'duel' || format === 'mystery'
          ? `A complete example, the Solar System's planets and big moons as ${TITLES[format]}:`
          : `A complete example, the Odyssey voyage told as ${TITLES[format]}:`
  return `### Charts and numbers: animate on enter

${trigger}; after a resize or a switch to the one-column view it is
redrawn in its final state. The runtime does that for the charts you register,
so don't draw them on load yourself:

\`\`\`js
Story.charts.attrition = function (el, opts) {
  var size = Story.size(el), W = size[0], H = size[1] // layout size: the frame's scale doesn't matter
  var svg = d3.select(el).append('svg').attr('viewBox', [0, 0, W, H]).attr('width', W).attr('height', H)
  // …draw the start state (bars at zero, lines undrawn), or the final state when Story.reduced…
  return {
    play: function () {
      // …animate to the final state, every duration and delay through Story.dur(ms)…
    }
  }
}
\`\`\`

- Register charts inside \`if (window.Story) { … }\`, so the page still reads
  as one column if the runtime can't load.
- Mark its place with \`<div class="chart" data-chart="attrition" data-alt="…">\`.
  \`data-alt\` is the chart's accessible label and what shows if scripts fail:
  one sentence with the numbers.
- \`opts\` is the element's \`dataset\` (\`data-labels="none"\` arrives as
  \`opts.labels\`), so one chart function can draw several variants.
- Use \`Story.dur(ms)\` for every duration and delay: it is 0 under reduced
  motion and while a chart that already played is being redrawn.
- Read colours from CSS custom properties on an ancestor (\`var(--c-ink)\`,
  \`var(--c-hi)\`) rather than hex in the chart code, so one chart reads on
  paper, on a card and on a dark slide.
- A big number counts up the first time its ${unit} is ${verb}${format === 'quiz' ? ' (inside\n  an explanation: when the answer is revealed)' : format === 'trail' ? ' (when its\n  card opens over the board)' : format === 'duel' ? ' (on a card: when a player\n  opens it over the table)' : format === 'mystery' ? ' (on a card: when it is\n  turned over and opened)' : ''}:
  \`<span data-count="565">565</span>\`. The final value stays in the markup.
- For anything else on arrival (a highlight, a video), listen for
  \`story:enter\` on the ${unit}${format === 'quiz' || format === 'trail' ? ' (or on its `.explain`, for the reveal)' : ''}.
${maps}${board}

The runtime's controls take your \`vizmaya:theme\` colours. To restyle them,
set \`--vz-bg\`, \`--vz-surface\`, \`--vz-text\`, \`--vz-muted\`, \`--vz-line\` and
\`--vz-accent\` in your \`:root\`.

${example}
${formatExampleUrl(app, format)} (read its source).`
}

function recapSection(app: HtmlStoryApp): string {
  return `The story is a race told through its moments. The reader scrolls the
chapters as on any page; beside them (above them on phones) the site's 3D race
replay plays the real race, with true-scale cars and broadcast cameras, and
jumps to each moment as the reader reaches it: the lap, the camera and the car
to follow. The reader can still pause, scrub, switch camera and orbit.

A hosted runtime does the recap: the replay and its controls, the chapter nav,
dimming the chapters you aren't reading, "Read as one page" (the chapters as
one column without the replay, which is also what readers without JavaScript
get), keys (←/→ between chapters) and deep links (\`#c=3\`). You write the
chapters, their design, their charts and the cues that drive the replay.

${skeleton(
  'recap',
  app,
  `<main class="stage" aria-label="<headline>, a race recap">
  <div class="replay" data-session="<session key>" data-laps="<race laps>"
       data-alt="3D replay of the <year> <Grand Prix>"></div>
  <div class="chapters">
    <section class="chapter" data-unit data-label="Lights out"
             data-lap="1" data-cam="heli" data-focus="VER">
      <p class="kicker">Lap 1</p>
      <h2>…the chapter's point, as a headline…</h2>
      <p>…</p>
      <p data-lap="3" data-cam="tv" data-focus="LEC">…a beat: the replay moves when this paragraph reaches the reading line…</p>
      <div class="chart" data-chart="lapOne" data-alt="…" style="height:260px"></div>
    </section>
    …
  </div>
</main>`,
)}

- **The race.** \`data-session\` on \`.replay\` is the race's session key, copied
  exactly from "Replay moments" in the race context, and \`data-laps\` its lap
  count. Never invent or guess a session key: a wrong one plays another race,
  or the demo. Only a race (not a qualifying or practice session) has a replay
  worth framing.
- **Cues.** A chapter, or any element inside one, moves the replay:
  - \`data-lap="34"\`: the start of lap 34, or \`data-at="7929.9"\`: an exact
    moment, in seconds of session time. Use a \`data-at\` only when "Replay
    moments" gives one; never estimate it.
  - \`data-cam\`: \`heli\` (aerial, follows a car: starts, a gap opening
    up), \`chase\` (behind a car: a car hunting the one ahead), \`pov\`
    (onboard: a move from the driver's seat), \`tv\` (trackside: a pass, the
    flag), \`orbit\` (the whole circuit: strategy, the order), \`auto\` (a
    director that cuts to the action).
  - \`data-focus\`: the three-letter code of the car to follow.
  An element without \`data-cam\` or \`data-focus\` takes its chapter's. The
  cue in charge is the last one whose top has passed the reading line (40% down
  what the replay leaves of the screen), so cues on paragraphs a few lines
  apart move the replay as the reader reads.
- **Chapters, not cards.** Plan 6 to 10 chapters, each built around one moment
  and one point, and give each a different shape: a big number, a chart, a
  table, a quote, a timeline, small multiples, a duel told in three beats. Put
  2 to 4 beats in the chapters that carry the race (a fight that builds over
  laps; a strategy call and its payoff), so the replay walks through them.
  Open with a title chapter on the whole race (orbit or heli) and end with the
  result and what it changes in the championship.
- **Size.** On a laptop the chapter column is about 44% of the screen (560–
  640px of content), on phones the full width under the replay band. Design
  charts for about 520px wide; they can be as tall as they need: the page
  scrolls. A chapter needs at least a screenful of reading so its cues get
  time on screen.
- **The replay is the race's map.** Don't draw the circuit or embed another
  map or video of the race; draw the numbers: gaps, lap times, positions,
  speed traces, stints.
- **No controls of your own.** The replay brings play/pause, a scrubber,
  cameras and the lap; the runtime brings the chapter nav.
- **Read it without the replay.** In the one-column view the replay is gone,
  so every chapter has to make its point in words and charts, not "watch
  this".
- **Tokens** for your \`:root\`: \`--recap-rail-w\` (the chapter column on
  wide screens, 44%), \`--recap-band-h\` (the replay above the chapters on
  phones, 40svh), \`--recap-dim\` (the chapters you aren't reading, .32),
  \`--recap-cue\` (the mark beside the cue in charge). A dark page sits best
  beside the replay.`
}

/** Travel's board is its own: a day of a trip on a corkboard, strung to the day's map. */
function isTravelBoard(format: PagedHtmlStoryFormat, app: HtmlStoryApp): boolean {
  return format === 'board' && app === 'travel'
}

/**
 * "## Story format: …": replaces the scroll format's motion and Mapbox sections.
 * `mapboxToken` is the deployment's public token (./mapbox): only travel's
 * board uses it, for a static picture under the day's map.
 */
export function storyFormatSection(
  format: PagedHtmlStoryFormat,
  app: HtmlStoryApp,
  { mapboxToken = null }: { mapboxToken?: string | null } = {},
): string {
  const body =
    format === 'book'
      ? bookSection(app)
      : format === 'board'
        ? app === 'travel'
          ? travelBoardSection(app, mapboxToken)
          : boardSection(app)
        : format === 'recap'
          ? recapSection(app)
          : format === 'collage'
            ? collageSection(app)
            : format === 'quiz'
              ? quizSection(app)
              : format === 'trail'
                ? trailSection(app)
                : format === 'duel'
                  ? duelSection(app)
                  : format === 'mystery'
                    ? mysterySection(app)
                    : deckSection(app)
  return `## ${formatHeading(format)}

${body}

${enterSection(format, app)}`
}

/** Extra lines for "Before you post", per format. */
export function formatChecks(format: PagedHtmlStoryFormat, app?: HtmlStoryApp): string[] {
  if (app && isTravelBoard(format, app)) {
    return [
      "tour steps whose items are off screen or under the panel at either size (step through the whole tour, then zoom into a few items by hand)",
      'a stop card without a string, or a string that lands on the wrong stop (every card\'s `data-pin-to="map:<n>"` must be a stop your map chart anchors)',
      'a step that doesn\'t move the map along, and photos without their real width and height (items jump as images arrive)',
      'text too small to read at the zoom that frames it, and the one-column view ("Read as one page") you haven\'t read',
    ]
  }
  if (format === 'book') {
    return [
      'any page the console says overflows its frame: split it',
      'pages you haven\'t turned to at both sizes, and the one-column view ("Read as one page") you haven\'t read',
    ]
  }
  if (format === 'recap') {
    return [
      'a data-session, data-at or lap that isn\'t copied from "Replay moments" (open the page and check the replay shows the moment each chapter describes)',
      'a chapter with no cue, or a big moment with a single cue where two or three beats would walk the reader through it',
      'the one-column view ("Read as one page") you haven\'t read: every chapter must stand without the replay',
    ]
  }
  if (format === 'board') {
    return [
      "tour steps whose items are off screen or under the panel at either size (step through the whole tour, then zoom into a few items by hand)",
      'text too small to read at the zoom that frames it',
    ]
  }
  if (format === 'collage') {
    return [
      'a piece that lands over its neighbour or hides text at either size (scroll the whole page slowly at both; every piece must settle inside its column)',
      'a scene without a stamp, or an estimate drawn as a solid bar (hatch a claimed range, soften an estimate with .fuzzy)',
      'the page with scripts off, or with reduced motion on: every piece must already sit in its finished place, and the thread rail must not cover anything',
    ]
  }
  if (format === 'quiz') {
    return [
      'a wrong answer key: play the whole quiz answering from your sources, and check every data-correct and data-answer marks what the explanation says',
      'a question whose answer is given away earlier (the intro, a previous explanation, the meta description), or with two defensible answers',
      'wrong options nobody would pick, or a right one that stands out by its length or its place in the list',
      'an explanation that only repeats the right option: it must say why, and carry its source',
      'bands that don\'t start at data-min="0", and a result you haven\'t seen at a low, a middle and a full score (play it three times)',
      'the page with scripts off: every screen stacked, the right options marked, the explanations open, no start button',
    ]
  }
  if (format === 'trail') {
    return [
      'a board you haven\'t played: play a whole game against the computer and one with four players, at both sizes, and read every card that opens',
      'a square that moves a player onto another square with an effect (only a square reached by the dice triggers), or off the board',
      'a card that scrolls on a phone, or a move that says "back 5" and not what happened',
      'a question whose answer an earlier card, the start screen or the meta description gives away, or with two defensible answers; check every data-correct against your source',
      'a lint warning about the simulated game (it can stall, or runs too long or too short): fix the board, don\'t ignore it',
      'the page with scripts off: the start screen, every square with its number and effect, the right options marked, the result, no start button',
    ]
  }
  if (format === 'duel') {
    return [
      'a number you can\'t point to in a source: check every data-value on every card against it, and that the text beside it shows the same figure',
      'a stat counted differently on different cards (another season, another unit, a total beside a per-game rate), or a hole filled with a guess',
      'a lint warning about the simulated games (a card that wins everything or never wins, a stat that is always or never the call, level rounds): change a stat, never a number',
      'a deck you haven\'t played: play a whole game against the computer and one with four players, at both sizes, and open a few cards',
      'a card that scrolls on a phone, a stat label too long for its row, or a "lower wins" stat without data-low',
      'the page with scripts off: the start screen, the stats, every card with its numbers and its line, the result, no start button',
    ]
  }
  if (format === 'mystery') {
    return [
      'a number or a written clue you can\'t point to in a source: check every data-value and every clue against it',
      'a written clue that names the card, repeats one of its numbers, or fits no other card even as its first line (the first should fit several)',
      'a lint warning about the simulated games (cards named on the first clue, cards never named, twins): change a stat or a clue, never a number',
      'a deck you haven\'t played: play a game alone and one against the computer, at both sizes, and read a few turned cards',
      'line-up art that doesn\'t tell cards apart at 34px, or a card name too long for its button',
      'the page with scripts off: the start screen, the stats, every card with its numbers, line and clues, the result, no start button',
    ]
  }
  return [
    'any slide the console says overflows a frame: split it or cut words',
    'slides you haven\'t seen in both modes (slides and cards) at both sizes',
  ]
}

/**
 * A spin's brief is a scroll brief unless it asks for a format; say which
 * paged format its kind of story tends to suit, and how to ask for it.
 */
export function formatHintSection(randomizer: RandomizerId, format: AuthorableHtmlStoryFormat): string | null {
  if (format !== 'scroll') return null
  const s = suggestedFormatFor(randomizer)
  const label = HTML_STORY_FORMAT_META[s].label.toLowerCase()
  return `## Story format

This brief is for a scrolling page. A story like this one, ${HTML_STORY_FORMAT_META[s].suits}, can also be told as a ${label}: ask for that brief instead (\`format=${s}\` on the brief URL, or \`format: "${s}"\` on \`get_html_story_brief\`).`
}
