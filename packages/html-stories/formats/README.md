# Story formats: book, board, deck, collage, quiz, trail, duel, mystery, recap

Agent-authored HTML stories (`packages/html-stories`) are scrolling pages by
default. This folder holds the runtimes for nine formats, which each site
hosts so an agent only writes the content, its design and its charts. Seven
are not vertical scrollytelling (the quiz is played a question at a time,
the trail is a dice game on a board, the duel a card game on a table, the
mystery a guessing game over a line-up of cards);
the collage and the recap scroll: across a board of torn paper choreographed
in stop-motion, and beside a 3D race replay that their runtimes drive. (A
tenth, the diorama, is retired; see below.)

| Format | What the reader does | Runtime |
|---|---|---|
| **Book** | Turns pages: tap, drag a page across, or the arrow keys. A two-page spread on wide screens, one page at a time on phones. | `book@1.css` + `book@1.js` |
| **Board** | Follows a guided tour while the camera flies between pinned items, or pans and zooms freely. Felt board or whiteboard. | `board@1.css` + `board@1.js` |
| **Deck** | Steps through slides, or switches to a stack of cards and swipes them away. | `deck@1.css` + `deck@1.js` |
| **Collage** | Scrolls a kraft board of torn-paper pieces that land, stretch and stamp down in held poses as they come into view; a thread rail marks the scenes. | `collage@1.css` + `collage@1.js` |
| **Quiz** | Plays one question at a time: each answer is marked and explained, and a result screen gives the score, the verdict it earned and a by-topic breakdown. | `quiz@1.css` + `quiz@1.js` |
| **Trail** | Plays a dice race along a board of numbered squares, with friends on one device or against the computer: a square moves a player forward or back, costs a turn, gives another roll or asks a question, and says why. | `trail@1.css` + `trail@1.js` |
| **Duel** | Plays a stat-card game, with friends on one device or against the computer: each card is one row of data, whoever has the call picks the stat they think their card wins on, and the best number takes every card played. | `duel@1.css` + `duel@1.js` |
| **Mystery** | Plays a guessing game, alone or with friends on one device or against the computer: a card is drawn in secret, its numbers and where they rank come out one clue at a time, and the earlier the right guess from the line-up, the more it scores. | `mystery@1.css` + `mystery@1.js` |
| **Recap** (vizf1) | Scrolls chapters while the 3D race replay beside them jumps to each moment, camera and car. | `recap@1.css` + `recap@1.js` |

`examples/` tells the same story (`vizmaya-data/odyssey-voyage`) as a book, a
board, a deck, a cut-out collage, a quiz and a trail game, so the only difference between
them is the format; the Solar System's planets and big moons as a card duel
(a duel needs a set of like things with numbers, which a voyage isn't), and
the Odyssey's cast as a second duel (`odyssey-duel.html`: the things are the
characters, the numbers where the poem names them), and the same Solar
System deck as a mystery card game with written clues; and the 2024 Austrian
Grand Prix as a recap. They are served at
`<site>/formats/examples/<file>.html` (`FORMAT_EXAMPLES` in `src/formats.ts`)
and the brief links to them.

## How it fits together

- **Sources** are plain files here: `story.js` (the shared `window.Story`
  runtime), `common.css` (controls, shared by every format), and one `.js` +
  `.css` per format.
- **Build:** `pnpm --filter @vismay/html-stories gen:formats` bundles them into
  `src/formatAssets.generated.ts` (`<format>@1.js` = `story.js` + the format's
  script; `<format>@1.css` = `common.css` + the format's sheet; `story@1.js`
  alone; the examples). Run it after any change here: `src/formats.test.ts`
  fails while the bundle is stale.
- **Serve:** `GET <site>/formats/<file>` on vizmaya.fyi, footshorts.com and vizf1.com
  (`apps/*/app/formats/[...path]/route.ts` → `src/formatsApi.ts`). Public,
  CORS-open, an hour in browsers and a day on the CDN (a deploy starts it
  fresh). The examples are served under the same CSP sandbox as a story.
- **Brief:** `htmlStoryBrief({ format })` (`src/brief.ts`, sections in
  `src/formatBrief.ts`). For a paged format, the scroll-only sections (motion
  and scroll animation, the Mapbox sticky map) are replaced by the format's
  section: what the reader does, the page skeleton with the runtime URLs, the
  authoring rules and frame size, and "animate on enter". Runtime URLs always
  point at the production site (`HTML_STORY_APP_META[app].siteUrl`), never at
  the deployment that served the brief. Ask for it with `?format=book` on
  `/api/html-stories/brief`, the format picker in admin, or `format` on the MCP
  `get_html_story_brief` tool.
- **Metadata and lint:** a page declares `<meta name="vizmaya:format"
  content="book">`. `extractFormatMeta` reads it, `saveHtmlStory` keeps it in
  `html_stories.format` (migration 089) and the listings badge it. `lintHtml`
  warns about an unknown value, a paged format that doesn't load its runtime,
  a page with no `[data-unit]`, `data-step` outside the scroll format, and a
  runtime loaded without the tag.

### Versioning

`@1` is a major version. Fixes and additions ship under it without a re-post:
published pages pick them up within the cache window. A change that would
break a published page (renamed classes or tokens, a different frame size, a
changed contract) becomes `@2`, served beside `@1`, with `FORMAT_RUNTIME_MAJOR`
in `src/formats.ts` and `MAJOR` in `scripts/gen-format-assets.ts` bumped
together; `@1` keeps being served for the pages that use it.

## What all three share

### The page

```html
<head>
  …the hosting-contract tags…
  <meta name="vizmaya:format" content="book">
  <link rel="stylesheet" href="https://vizmaya.fyi/formats/book@1.css">
  <style>/* the story's design, after the format's sheet */</style>
</head>
<body>
<main class="stage" aria-label="…">…the format's content…</main>
<script src="https://cdn.jsdelivr.net/npm/d3@7.9.0/dist/d3.min.js"></script>
<script src="https://vizmaya.fyi/formats/book@1.js"></script>
<script>/* Story.charts.<name> = … */</script>
</body>
```

The runtime starts once the document is parsed, so a chart script after it is
registered in time. If the page forgets the stylesheet, the script links it
from beside itself and waits for it.

### The stage

The site's header is injected above the page and its footer below it
(`src/branding.ts`), and branding sets the header's height as
`--vizmaya-chrome-h` (65px, 57px under 480px on vizmaya; 61px and 53px on
footshorts: the bars' height plus their 1px border; 0px when the page is
served without chrome, `/s/<slug>?embed=1`). The stage fills the rest:
`height: calc(100svh - var(--vizmaya-chrome-h))`, so header plus stage fill
the screen exactly and the footer is one scroll away.

The stage never hijacks the page's own scroll. The book and the deck don't
handle the wheel at all; the board leaves a plain wheel and one finger to the
page (a hint says "Hold ⌘/Ctrl and scroll to zoom"), and ⌘/Ctrl + wheel, a
trackpad pinch or two fingers move the board.

### One DOM, two readings

Content is written in reading order: pages, board items, slides. The runtime
adds `html.js`, `html.vz-on` and `html.book-on` / `board-on` / `deck-on` when
it takes the page over, and all of its layout is keyed off those classes, so:

- **No JS, or the site unreachable:** the content reads as one column (the
  format's stylesheet lays it out; a page's own CSS should still read without
  it). Charts show their `data-alt` text.
- **"Read as one page":** the same column at runtime. Charts rebuild at the
  new size and play as they scroll into view (`Story.observe`). The deck keeps
  each slide in its frame and scales it into the column.

### `window.Story`: charts that play on enter

| | |
|---|---|
| `Story.charts.<name> = function (el, opts) { …; return { play() {} } }` | Draws `<div class="chart" data-chart="<name>">` at `Story.size(el)`, the element's **layout** size, so the format's CSS scale doesn't matter. `opts` is `el.dataset`. Draw the start state (the final one when `Story.reduced`); animate in `play()`. A chart may also return `anchor(key)` → `[x, y]` in its own pixels, for the board's strings. |
| `Story.enter(unit)` | Builds the unit's charts if needed, plays them **once**, counts up its `[data-count]` numbers once, and fires `story:enter` on the unit (every time). Formats call it when a unit becomes the one the reader is looking at: "animate on enter", not on load and not on scroll. |
| `Story.rebuildAll(root)` | Redraws after a size change. Charts that already played come back in their final state. |
| `Story.dur(ms)` | `ms`, or 0 under reduced motion and while a played chart is redrawn. Charts pass every duration and delay through it. |
| `Story.observe(units)` | Enters units as they come up the screen (the one-page view). |
| `Story.theme` | The page's `vizmaya:theme` colours. |
| `<span data-count="565">565</span>` | Counts up the first time its unit is entered; the final value stays in the markup and is put back exactly as written. |

Charts take their colours from CSS custom properties on an ancestor (the
examples use `--c-ink`, `--c-muted`, `--c-grid`, `--c-hi`, …), which is how
one chart reads on bone paper in the book, on index cards on the board and on
ink in the deck. A chart that throws is emptied, so its `data-alt` shows.

### Also common

- **Deep links** (`history.replaceState`, in a try/catch): `#p=7` (book),
  `#step=5` (board), `#s=4` and `#s=4&cards` (deck).
- **Keys:** ←/→ and PageUp/PageDown everywhere; Home/End in the book and the
  deck (and Space in the deck); Esc (or 0) for the whole board, + and − to zoom.
- **Full screen** on the stage when the sandbox allows it; the button is hidden
  otherwise (and on the deck under 560px).
- **Accessibility:** only the visible page or slide is reachable (`inert` and
  `aria-hidden` on the rest), the position is announced through an
  `aria-live` counter, board items get `tabindex="0"`, and tabbing to one
  brings it into view. Control labels that fold away on phones stay readable
  to screen readers.
- **Reduced motion:** page turns, card throws and camera flights are instant
  cuts, and charts appear in their final state.
- **Theme:** the runtime's controls take the page's `vizmaya:theme` colours as
  `--vz-bg`, `--vz-surface`, `--vz-text`, `--vz-muted`, `--vz-line`,
  `--vz-accent` (at zero specificity, so a page's own values win).
- **Aura:** when the site lays an aura scene behind the page
  (`<vizmaya-aura>`), the runtime adds `html.vz-aura`: the book's table goes
  transparent, the deck's table drops to 85%, and the board's felt leaves
  the viewport so the aura shows round the board, which turns to frosted
  glass (a 45% wash of felt over a blur of the aura).
- **Overflow:** a page or slide can't scroll, so the book and the deck measure
  theirs once fonts are in (the deck at all three frames, with charts set
  aside) and report any that overflow to the console and, as a
  `vizmaya:format-check` message, to the admin preview, which shows them with
  the lint. Only height is checked: a frame's width is fixed and text wraps to
  it, while a decoration bleeding off the side is usually deliberate.
- **Icons:** the controls draw their own small SVG icons, so they don't depend
  on the page loading Phosphor.

## Book (`book.css`, `book.js`)

**Authoring:** `<main class="stage">` holds `<div class="pages">` whose
children are `<article class="page" data-unit>` in reading order. Every page is
laid out at a fixed **400 × 580** (`--pw`, `--ph`) and the book is scaled to
fit, so a layout never reflows between devices. Optional: `data-title` on
`.pages` (left-hand running heads; default: the document title), `data-head`
(a right-hand page's running head), `data-label` (the counter), `.bare` (no
running head or folio; `.cover`, `.endpaper` and `.backcover` count as bare),
`.book-only` (hidden in the one-column view), `data-goto="<page>"` on a button.
Tokens: `--book-paper`, `--book-table`, `--book-head`.

**Runtime:**
- On a wide screen (≥720px, with room for a spread at ≥0.8 scale), sheet *k*
  carries page 2k on its front and page 2k+1 on its back. The closed book and
  the back cover sit centred, and the book slides across as the cover turns.
- On a narrow screen each page is the front of its own sheet with a blank
  back, and a turned sheet swings off to the left and is hidden. Switching
  between the two keeps the reader on the same page.
- A turn is one tween of turn progress `p` from 0 to 1: `rotateY(-180·p)` on
  the sheet and `--vz-s: p` for the shading (front faces darken as they rise,
  back faces lighten as they land). Dragging scrubs the same `p`; released
  past 30% it completes, otherwise it springs back.
- A tap on the right page goes forward and on the left page back (on phones
  the split is at 40% of the width). Links and buttons inside pages work.
- Running heads (`.vz-head`) and folios (`.vz-folio`) are added by the runtime.

**Known limits:** the page turns as a flat plane rather than curling (a WebGL
or canvas curl like turn.js / StPageFlip would be the upgrade). Pages can't
overflow, so the rule is "one idea per page; if it doesn't fit, split it".

## Board (`board.css`, `board.js`)

**Authoring:**
- `<div class="world">` is a fixed **3400 × 2240** canvas (`data-width`,
  `data-height`). Each `.item` is placed with inline `--x`, `--y`, `--w` and
  an optional `--r` (tilt), and is one of:
  - `.paper`: large sheets for charts and maps, under the strings;
  - `.index`: ruled index cards, over the strings;
  - `.sticky` (`.gold`, `.rose`, `.blue`, `.sage`): notes on top;
  - `.bare`: a title or text straight on the board (no card, no pin, not
    clickable); `.tape` swaps a pin for tape.
  Each kind has a default look (tokens `--board-paper`, `--board-card`,
  `--board-ink`, `--sticky-gold`, …); a page restyles them freely.
- `data-pin-to="id"` runs a string from an item's pin to another item's pin;
  `data-pin-to="id:key"` runs it to point `key` of the chart in that item
  (its `anchor(key)`). Space-separate several.
- The tour is `<ol class="tour board-only">` of
  `<li data-unit data-target="id id …">`. The frame is the union of the
  targets' boxes; `board` frames the whole board; `data-target-sm` gives
  phones a tighter frame.
- `.zone-label` (placed like an item) names a zone; it's hidden in the
  one-column view.

**Runtime:**
- The camera is `d3-zoom` on a `.vz-viewport` wrapped around the world, and
  the world's transform is the zoom transform. The runtime loads d3@7.9.0 if
  the page hasn't.
- A step change is a `zoom.transform` transition, so it uses
  `d3.interpolateZoom` (van Wijk–Nuij): the camera pulls back, travels, then
  pushes in, with the duration scaled to the distance.
- The frame fits into the part of the screen the tour panel doesn't cover:
  right of the panel on desktop, above it on phones.
- On arrival, `Story.enter` runs on the step and its framed items. In free
  exploration, any item zoomed into at k ≥ 0.35 near the middle of the screen
  is entered too. Every chart is drawn in its start state at load, so the
  overview shows the whole case.
- Clicking a card flies to it; if a tour step frames that card, the tour jumps
  to that step. The minimap (desktop) shows every item and the current view,
  and clicking it flies there.
- The **Whiteboard** switch sets `data-surface="whiteboard"` on the stage,
  which swaps `--board-felt`, `--board-string`, `--board-pin` and
  `--board-label`: felt → whiteboard, red string → indigo marker line, gold
  pins → wine magnets.

**Travel's board:** the travel brief has its own board section (a day of a
trip on a corkboard: the day's map as a chart on a paper sheet, each stop's
card strung to its stop, the tour walking the day; `travelBoardSection` in
`src/formatBrief.ts`). Its example is the trip's own story,
`apps/travel/web/content/html-stories/new-york-2026-day-3-board.html`, kept
out of `examples/` because it holds a private trip's photos.

**Known limits:** strings are straight with a little sag and don't avoid
cards. Phones are the weak spot: the board is small and the panel takes up to
40% of the screen, which is what `data-target-sm` is for. Keep body text on
items at 15px or more at world scale, and design for a laptop first.

## Deck (`deck.css`, `deck.js`)

**Authoring:** `<div class="deck">` holds `<section class="slide" data-unit>`.
A slide is a **size container** (`container: slide / size`) and its layout is
written with container queries, so the same markup works at three frames:

| Mode | Frame | When |
|---|---|---|
| Slides, landscape | 1280 × 720 | the stage is wider than it is tall |
| Slides, portrait | 450 × 780 | phones and narrow windows |
| Cards | 460 × 680 | card mode, on any screen |

`@container slide (orientation: portrait)` restacks and shrinks. Helpers:
`.in` (the padded inner box), `.cols` (text beside a chart, stacked in
portrait), `.hide-portrait`. `.bare` slides get no folio; `data-title` on
`.deck` is the folio's title. Tokens: `--deck-table`, `--deck-folio`.

**Runtime:**
- **Slides:** the current slide is `.vz-cur`, the others `.vz-before` /
  `.vz-after`, sliding and fading sideways. A swipe follows the finger, with
  resistance at either end.
- **Cards:** the next three cards fan out behind the current one (offset,
  scale and alternating tilt). Swiping the top card either way deals it off in
  that direction, where it stays; Previous brings the last card back.
- A tap on the left fifth of a slide goes back; anywhere else goes forward.
- When the frame changes (mode switch, rotation, resize), charts are rebuilt
  at the new size.

**Known limits:** no slide-overview grid yet (a G key showing thumbnails
would be a good next step), and no presenter notes.

## Diorama (`diorama.css`, `diorama.js`) — retired

The diorama (a scroll story on a tilted 3D model of a place) is retired: no
brief, admin picker or MCP tool offers it, and the lint warns on a page that
declares it. `diorama@1.js` and `.css` are still built and served so stories
already published as dioramas keep rendering; don't build on them. Its
authoring brief, data contract and lint (`src/diorama.ts`) and its example
page were removed; git history has them.

## Collage (`collage.css`, `collage.js`)

**Authoring:** `<main class="stage">` is the board. Its sections are the
units: `<header class="cover wrap" data-unit>`, `<section class="scene wrap"
data-unit data-knot="1">` (a `.notes` column beside a `.plate`; `.flip`
swaps sides), `<section class="band wrap" data-unit>` (a `.head` and
`.tiles`), `<footer class="end wrap">` (`.sheet`s). Everything on the board
is a `.piece` (tilt `--tilt`, shadow) holding a `.tape` and a `.paper`
(torn by `--cut: var(--torn-all | --torn-tb | --torn-t)`; colours
`.accent .warm .dark .cool`; `.halftone` (figure sheets only, never
running text), `.ruled`). Labels are `.slip`s,
claims carry a `.stamp.documented | .contested | .inferred`, a number in
running text sits on an `.n` patch, the headline is cut into `.strip`s and a
`.ransom` number. Charts are cut from paper (`.cmp` strips of `.cbar`s with
inline percentages, `.hatch`, `.fuzzy`, `.ctick`; `.cstack` of `.blk`
blocks, a single bottom-up column, so a waffle grid needs its own class
names) or registered (`Story.charts.<name>`; every paper sets `--c-ink
--c-muted --c-grid --c-hi --c-paper --c-halo --font-chart` for them).
Motion is a class plus inline variables: `.fly` (`--fx --fy --fr`), `.grow`,
`.swim` (`--sw`), `.ring`, `.seq-drop | .seq-slide | .seq-pop` inside a
`[data-seq="<selector>"]`; `.enter` and `.boil` on the cover (on load),
`data-par` / `data-parx` parallax, `data-drift` on a `.bignum`. Tokens:
`--collage-board`, `--collage-board-deep`, `--collage-ink`,
`--collage-ink-soft`, `--collage-paper` (+ `-ink`, `-soft`),
`--collage-accent`, `--collage-warm`, `--collage-dark`, `--collage-cool`
(each + `-ink`), `--collage-tape`, `--collage-shadow`, the three faces
`--collage-display`, `--collage-body`, `--collage-typed`;
`data-surface="dark"` on the stage swaps kraft for slate. The torn edges are
clip-path polygons whose jitter is in px (`calc(0% + 2.7px)`), so a slip and
a sheet tear alike; they were generated once, with a seeded script, and live
in the stylesheet.

**Runtime:**
- Writes scroll progress into each choreographed element as a CSS variable,
  quantised to a few steps (`Math.floor(p * n) / n`): held poses, not
  easing. The start and end of each motion are where the element's top sits
  in the viewport (`.fly` from 1.02 to 0.58 of the height in 6 steps; bars
  from .95 to .5 in 8; tape and stamps in 3; `.n` in 5; `.swim` in 10). A
  `[data-seq]` container spreads its children's `--p` so they play one
  after another as it rises. Every default is 1, so without the runtime (or
  under reduced motion, where the loop returns early) the page is complete.
- Builds the sewing-thread rail (`.vz-thread`, fixed at the left edge) with
  a `.vz-knot` per `[data-knot]` placed at that section's share of the
  scroll; the fill (`--prog`) and `.vz-on` knots follow the reader.
- `Story.observe` on the `[data-unit]` sections: registered charts build and
  play once, `[data-count]` numbers count up, in 12 held frames
  (`Story.countSteps = 12`, a story.js addition under @1; `data-count-steps`
  on an element overrides it). `Story.rebuildAll` after a resize.
- `Story.collage.add(selector, variable, from, to, steps)` registers more
  choreography; `Story.collage.refresh()` re-collects after the DOM changes.
- Warns in the console when the stage has no `[data-unit]` or no `.piece`;
  the lint (`lintCollage`) warns about a page without pieces or stamps.

**Known limits:** no controls (nothing to switch: it is one page); the
parallax runs only while the cover is on screen; a `.fly` piece inside a
horizontally scrolling `.tablewrap` would fight the scroll, so the end-matter
sheets don't fly.

## Quiz (`quiz.css`, `quiz.js`)

**Authoring:** `<main class="stage">` holds `<div class="quiz">`, whose
`[data-unit]` children are the screens in order: a `.q-intro` (with a
`<button data-start>`), the `.question`s, and a `.q-result` last. Any other
`data-unit` is a plain screen between questions. `data-title` on `.quiz` is
the title in the share text; `data-shuffle` (there or on one `.options`)
shuffles options on each play.

A question is a prompt, then one of:

- `<ol class="options">` of `<li>`, the right one `data-correct`. Several
  right ones (or `data-multi` on the question) make it "choose every answer
  that applies", with a Check button.
- `<div class="estimate" data-answer data-min data-max>`: a slider.
  `data-by` (increment), `data-from` (where the handle starts),
  `data-tolerance` (default 5% of the range), `data-prefix`, `data-suffix`.
  Its content is the answer in words, for the one-column view. (Not
  `data-step` or `data-start`: the first is the scroll format's marker, the
  second the start button's.)

and a `.explain`, hidden until the question is answered. `data-topic` groups
questions for the result's breakdown; `data-points` weights one (default 1).

**Scoring:** one right answer is all or nothing; choose-all scores
(right picks − wrong picks) ÷ right answers, never below zero; an estimate
scores full within the tolerance and half within twice it. The score is
points earned over points possible, and the percentage picks the result's
`.band[data-min]` (the highest `data-min` it reaches; the others are hidden).

**The runtime** (`html.quiz-on`) shows one screen at a time in a stage the
height of the window (a taller screen scrolls; nothing is scaled, so there is
no overflow check). It wraps each option's content in a `<button class="q-opt">`
with a `.q-key` letter, marks the answer (`.is-answered` and `.is-right` /
`.is-partial` / `.is-wrong` on the question; `.is-right`, `.is-wrong`,
`.is-picked`, `.is-missed` on options, with a tick or cross in the key),
writes a `.q-verdict`, opens the explanation and calls `Story.enter()` on it,
so its charts and count-ups play on the reveal (their `data-count` is set
aside until then). A HUD has a pip per question, the running score and a
streak; Next is locked until the question is answered. Keys: A–J or 1–9
answer, Enter checks or goes on, ←/→ move between screens already reached.

On the result it fills `.q-score` (the score counting up, the percentage, a
meter), shows the band, and adds `.q-topics` (when questions carry two or
more topics), `.q-review` (each question, a button back to it) and
`.q-actions` (Play again, Share your score: `navigator.share`, else the
clipboard, else a prompt), into the page's own empty elements of those
classes when it has them. "Review every answer" appears once the quiz is
played and switches to the one-column view; before that there is no switch,
since the column shows every answer.

**One column** (no JS, or the review): every screen stacked, right options
marked, explanations open, the start button hidden.

**Events:** `quiz:answer` on the question (`detail`: `index`, `earned`,
`points`, `correct`) and `quiz:complete` on `.quiz` (`score`, `max`,
`percent`, `band`, `topics`, `answers`), also posted to a parent window as
`{ type: 'vizmaya:quiz-complete', … }`. `Story.quiz` exposes `go(i)`,
`retry()` and `summary()`. Nothing is stored: the sandbox has no storage, so
a reload starts again, and no score reaches the server.

**Narration:** the lint asks for `data-no-narrate` on every `.explain` (and
the brief for one on the result), so the Listen player reads questions, not
answers.

**Tokens:** `--quiz-right`, `--quiz-wrong`, `--quiz-partial`, `--quiz-card`,
`--quiz-width`. The defaults for everything a page restyles are at zero
specificity.

## Trail (`trail.css`, `trail.js`)

The first of the game formats: a dice race along numbered squares, for two to
four players on one device (pass and play) or one reader against the
computer. The topic drives the mechanics: every square that does something is
a moment of the story, and its card says what happened.

**Authoring:** `<main class="stage">` holds `<div class="trail">` with a
`.t-intro[data-unit]` (a `<button data-start>`, an optional
`<div class="t-setup">` where the player picker goes and an optional
`<ol class="players">` of up to four `<li data-color>Name</li>`, an `<i>`,
`<img>` or `<svg>` inside each as the piece's face), an `<ol class="squares">`
of `<li class="square" data-unit>`, and a `.t-result[data-unit]`. A square's
`data-at` is its number (default: one after the square before; the first is
1), `data-label` its tile's name, a child `.sq-art` its tile's picture. Squares
nobody wrote are plain tiles. On `.trail`: `data-squares` (the finish;
default the last square written), `data-die` (6), `data-exact`,
`data-players` (2 to 4), `data-bot` (0.6), `data-title`.

**Rules.** Everyone starts on square 1; a roll moves that far; the first on
the last square wins (an overshoot stops there, unless `data-exact`, when it
stays put). One effect a square, for whoever lands there by the dice:

| On the square | What happens |
|---|---|
| `data-move="+6"` / `"-4"`, or `data-to="18"` | Moves forward or back (clamped to the board). |
| `data-skip` (or `="2"`, up to 3) | Misses that many turns. |
| `data-again` | Rolls again. |
| `class="square question"` + `<ol class="options">` (one `<li data-correct>`) | Answers; right moves `data-right` (default +3), wrong `data-wrong` (default −2). Asked once a game, then the square is spent. |

A move never chains: the square a player is moved to does nothing. The start
and the finish have no effect, and a move that goes nowhere is none.

**The engine** is the first thing in `trail.js`: pure functions with no DOM,
clock or `Math.random`. `config(raw)` normalises the board, `create(cfg,
players, seed)` makes a state, `apply(cfg, state, move)` returns the next
state and the events to show (`roll`, `move`, `skip`, `again`, `ask`,
`answer`, `win`, `turn`), and `playOut(cfg, players, seed)` plays a whole
game. The dice are a seeded generator kept in the state (mulberry32), so a
game is its seed and its moves: `{ type: 'roll' }`, `{ type: 'answer',
correct }`, or `{ type: 'answer', auto: true }` for a bot, which is right
`skill` of the time. Loaded without a `window` (in Node), the file exports
the engine and stops.

- **`src/trailSim.ts` mirrors `config` and `playOut`** for the lint, which
  can't run the runtime. `src/trail.test.ts` plays the same boards from the
  same seeds through both and fails on the first difference: change a rule in
  both places.
- **Online play is not built; the seam for it is.** Every change goes through
  one `dispatch(move)` in the UI, which fires `trail:move` (`detail`: the
  move and its events). A room would send each move to the other players and
  feed theirs into the same `dispatch`, with the seed shared at the start.
  The story sandbox has no storage but can make network calls, so a room code
  in the URL and a realtime channel is enough. Bots already answer through
  the engine's own dice, so they stay in step.

**The runtime** (`html.trail-on`) shows one screen at a time, set as
`data-vz-screen` on `<html>`: `intro`, `play`, `result`.

- *Intro:* the picker (`.t-setup`: 2, 3 or 4 players; against the computer or
  friends) is added before the start button unless the page placed it.
- *Play:* the players' chips (`.vz-trail-hud`), the board, and under it what
  just happened (`.t-status`, a live region), the die and Roll. The board
  (`.t-board`) is a grid of `<button class="t-tile">`, one a square, laid out
  bottom to top with alternate rows reversed; the column count (3 to 12) is
  whichever gives the biggest tile for the space, so 44 squares are 9 × 5 on
  a desktop and 6 × 8 on a phone. An SVG over it (`.t-links`) draws a solid
  line with an arrowhead for each move forward and a dotted one for each move
  back; pieces (`.t-token`) hop square by square and glide along a move. A
  tile has `data-kind` (`plain`, `lift`, `slide`, `skip`, `again`, `question`,
  `start`, `finish`), `.t-num`, `.t-art` (the page's `.sq-art`, else a glyph
  for its kind) and `.t-label` (hidden on tiles under 62px wide).
- *A card:* landing on a square with an effect opens its `<li>` over the
  board (a sheet from the bottom on phones) with a `.t-head` (its number and
  a `.t-effect` chip: "Back 5 to square 14"), a `.t-who` line and a Continue
  button, and `Story.enter()` plays its charts and count-ups. The game waits
  for Continue, bots' cards included, so the table reads every one. A
  question's options become `<button class="t-opt">` with a `.t-key`; after
  the answer the square gets `.is-answered` and `.is-right` or `.is-wrong`,
  options `.is-right`, `.is-wrong`, `.is-picked`, a `.t-verdict` says what
  happened and the `.explain` opens (its `data-count` set aside until then).
  Tapping any tile between turns opens its card to read (Esc or Close); a
  question not yet asked shows without being answerable.
- *Result:* fills `.t-winner`, `.t-standings` and `.t-stats` (created after
  the heading if the page has none), shows `[data-when="win"]` or
  `[data-when="lose"]` (lose: the reader, playing the first piece, was beaten
  by a bot), and adds `.t-actions` (Play again, Share the result).
- Keys: Space or Enter rolls and continues, A–D or 1–4 answer, Esc closes a
  card being read. The whole-screen sections are focused by the runtime
  without a focus ring.
- A bot rolls after a short pause and answers through the engine. The page
  shows `turnShown`, not the engine's turn, because the state is ahead of the
  animation while events play out.

**One column** (no JS, or "Read without playing" / "Read the whole trail"):
the intro, every written square with its number and effect, right options
marked and explanations open, the result. Squares that are only a label are
left out. Without JS the number and the effect come from the attributes
(`::before` with `attr(data-at)`), which is why the lint asks for `data-at`
on every written square.

**Events:** `trail:move` on `.trail` for every move, and `trail:complete`
(`winner`, `rolls`, `mode`, `players`), also posted to a parent window as
`{ type: 'vizmaya:trail-complete', … }`. `Story.trail` exposes `engine`,
`config`, `state()`, `roll()`, `start({ players, mode })` and `summary()`.
`#seed=<n>` fixes the dice (each further game on the page takes the next
seed). Nothing is stored.

**Lint** (`lintTrail` in `src/meta.ts`): squares numbered once and with
`data-at`, a board of 24 to 72 squares, no effect on the start or finish, no
move off the board or onto a square with its own effect, a heading or a line
on every square that does something, a single `data-correct` and a
`data-no-narrate` `.explain` on every question, at least six effects and one
question, a start button and a result. Then it plays the board 300 times
(two players, bots at `data-bot`): a warning if more than 2% of games never
finish, or if a typical game is under 6 or over 28 rolls a player.

**Tokens:** `--trail-lift`, `--trail-slide`, `--trail-ask`, `--trail-tile`,
`--trail-card`, `--trail-width` (the reading column), `--trail-board` (the
board's widest), `--trail-p1` … `--trail-p4`. The board sets `--t` (a tile's
side) and `--tok` (a piece's) for its own sizing.

**Known limits:** one device only (see the seam above); one right answer a
question; a question is asked once a game, so a four-player game sees at
most as many questions as the board has; pieces sit on top of a tile's
picture.

## Duel (`duel.css`, `duel.js`)

The second game format: a stat-card game for two to four players on one
device (pass and play) or one reader against the computer. Where the trail's
author judges how far a setback sends a player, a duel invents nothing: each
card is one row of data, and the numbers on the cards decide every round.

**Authoring:** `<main class="stage">` holds `<div class="duel">` with a
`.d-intro[data-unit]` (a `<button data-start>`, an optional
`<div class="d-setup">` where the player picker goes and an optional
`<ol class="players">`, as in the trail), a `<ul class="d-stats">` (anywhere
in `.duel`, usually on the intro) of `<li data-stat="key"><b>Label</b> what
it measures</li>` with `data-low` where the lower number wins, an
`<ol class="cards">` of `<li class="card" data-unit>`, and a
`.d-result[data-unit]`. A card has a heading (its name), an optional
`.c-kicker` and `.c-art`, a `<dl class="c-stats">` of `<dt>Label</dt><dd
data-stat="key" data-value="5150">5,150 km</dd>` (`data-value` is compared,
the text is shown; without it the first number in the text is read), a line
or two of its own (`.c-note`), and optionally `data-id`, `data-name` and
`data-color` (its `--c`). On `.duel`: `data-rounds`, `data-players` (2 to 4),
`data-bot` (0.75), `data-title`. Without a `.d-stats` list the stats are the
first card's, all "higher wins".

**Rules.** The deck is shuffled and dealt, the same number to everyone (cards
that don't divide stay in the box). The first player has the first call. The
caller names a stat; every player with cards plays their top one; the best
number takes all of them (and the pot), puts them under their pile, own card
first, and calls next. A level round sends the cards played to the pot, and
the same caller calls again (the next player with cards, if the caller has
none left). A card with no number for the stat loses to any card that has
one. The game ends when one player holds every card in play, or after the
last round: `data-rounds`, else twice the hand size made odd (so two players
can't finish level) and kept between 9 and 41. Most cards wins; level on
cards, most rounds won; level on both, a draw.

**The engine** is the first thing in `duel.js`: pure functions with no DOM,
clock or `Math.random`. `config(raw)` normalises the deck and works out
`edge[c][s]`, the share of the rest of the deck card `c` beats on stat `s`;
`create(cfg, players, seed)` shuffles (mulberry32, kept in the state) and
deals; `apply(cfg, state, move)` returns the next state and the events to
show (`call`, `show`, `take` or `tie`, `out`, then `win`, `draw` or `turn`);
`playOut(cfg, players, seed)` plays a whole game and tallies how often each
stat was called and each card played and won. A move is `{ type: 'pick',
stat }` or `{ type: 'pick', auto: true }` for a bot, which calls the stat its
card has the best `edge` on `skill` of the time and any stat otherwise.
Loaded without a `window` (in Node), the file exports the engine and stops.

- **`src/duelSim.ts` mirrors `config` and `playOut`** for the lint.
  `src/duel.test.ts` plays the same decks from the same seeds through both
  and fails on the first difference: change a rule in both places.
- **Online play is not built; the seam for it is**, as in the trail: every
  change goes through one `dispatch(move)`, which fires `duel:move`.

**The runtime** (`html.duel-on`) shows one screen at a time, set as
`data-vz-screen` on `<html>`: `intro`, `play`, `result`.

- *Intro:* the picker (`.d-setup`), and a "Higher wins" / "Lower wins" chip
  (`.d-dir`) on each line of `.d-stats`.
- *Play:* the round and the pot (`.vz-duel-hud`), the table (`.d-table`, a
  `.d-seat` a player: who they are, how many cards they hold, a "calls" tag
  on the caller, and their top card), and under it what just happened
  (`.d-status`, a live region) and Next round. A card on the table is a
  `.d-face` built from the written card: its `.c-art`, kicker and name (a
  button that opens the written card over the table) and a `<button
  class="d-row">` a stat. A card nobody has seen is a `.d-back`. Against the
  computer the reader's own card is always face up; between friends only the
  caller's. The caller's face is `.is-pick` and its rows are live; a call
  marks the row `.is-called`, turns every card over, and marks each face
  `.is-win`, `.is-lose` or `.is-tie`, with where the card ranks in the deck
  on that stat (`.d-row-rank`). The game then waits for Next round, bots'
  rounds included, so the table can read the cards.
- *A card:* tapping a face-up card opens its `<li>` over the table (a sheet
  from the bottom on phones) and `Story.enter()` plays its charts and
  count-ups. Its ranks (`.d-rank`, added to every `<dd>`) stay hidden during
  a game, so reading your own card is not a hint.
- *Result:* fills `.d-winner`, `.d-standings` and `.d-recap` (the stat called
  most, the card that won most rounds), shows `[data-when="win"]`, `"lose"`
  or `"draw"` (without a draw line a draw shows win or lose by whether the
  reader shared it), and adds `.d-actions` (Play again, Share the result).
- Keys: 1–6 call a stat, Space or Enter goes on, Esc closes a card.
- The page shows `leadShown` and `roundShown`, not the engine's, because the
  state is a round ahead of the table while a round is being read.

**The deck as one page** (no JS, or "Read the deck"): the intro, the cards in
a grid (`auto-fill`, 250px columns) with each number's rank in the deck, and
the result. Without JS there are no ranks and the direction of a stat comes
from its attribute (`::after` on `[data-stat]`).

**Events:** `duel:move` on `.duel` for every move, and `duel:complete`
(`winner`, `tied`, `rounds`, `mode`, `cards`, `players`, `stat`, `card`),
also posted to a parent window as `{ type: 'vizmaya:duel-complete', … }`.
`Story.duel` exposes `engine`, `config`, `stats`, `cards`, `state()`,
`pick(stat)`, `next()`, `start({ players, mode })` and `summary()`.
`#seed=<n>` fixes the shuffle (each further game on the page takes the next
seed). Nothing is stored.

**Lint** (`lintDuel` in `src/meta.ts`): a deck of 12 to 60 cards and 3 to 6
stats, a `.d-stats` legend, a heading and a line on each card, no shared
names, a number for every stat on every card and no stat a card has that the
legend lacks, a start button and a result. Then the numbers: a stat more
than 20% of pairs of cards are level on, and two stats that rank the deck
alike (Spearman 0.9 or more). Then it plays the deck 300 times (two players,
every call the best one for the card, whatever `data-bot` says) and warns
when a card wins 90% or more of the rounds it is played in or 3% or fewer,
when one stat is called in over half the rounds or under 3% of them, or when
more than 15% of rounds are level. Those are faults of the deck, fixed by
changing a stat, never a number.

**Tokens:** `--duel-win`, `--duel-lose`, `--duel-tie`, `--duel-card`,
`--duel-back`, `--duel-width` (the reading column), `--duel-table` (the
table's and the deck's widest), `--duel-card-ratio` (every card on the table,
face up or down, is this width over height: 0.714, a playing card's 5:7; the
table narrows until the cards fit the screen's height, and a card's picture
takes what its name and rows leave), `--duel-p1` … `--duel-p4`; `--c` is a card's
`data-color`.

**Known limits:** one device only (see the seam above); whoever calls wins
about three rounds in four, so a game runs in streaks; a card's picture is
cropped to what its rows leave of the card on the table; up to six stats fit a card on a phone, and
with three or four players a phone shows the cards two to a row.

## Mystery (`mystery.css`, `mystery.js`)

The third game format, dealt from a duel's deck: a guessing game for one
player, or two to four on one device (pass and play, or against the
computer). A card is drawn in secret and its clues come out one at a time:
its numbers, each with where it ranks in the deck, the vaguest first, then
the lines the author wrote. Everyone guesses from the line-up of every card,
and the earlier the right guess, the more it scores. As in the duel, nothing
is invented: the clues are the card's own numbers.

**Authoring:** `<main class="stage">` holds `<div class="mystery">` with a
`.m-intro[data-unit]` (a `<button data-start>`, an optional
`<div class="m-setup">` for the player picker, an optional
`<ol class="players">`), the deck exactly as a duel's (`<ul class="d-stats">`,
or `.m-stats`; `<ol class="cards">` of `<li class="card" data-unit>` with a
heading, `.c-kicker`, `.c-art`, a `<dl class="c-stats">` of `<dd
data-stat data-value>`, `.c-note`), and a `.m-result[data-unit]`. A card can
add `<ol class="c-clues">`: its written clues, the vaguest first. On
`.mystery`: `data-rounds` (cards a game, 5), `data-players` (1 to 4, 1),
`data-bot` (0 to 1, 0.6), `data-title`. `data-low` on a stat ranks the
lowest number first. A duel deck turns into a mystery by changing the
wrapper, the intro and result classes, and adding written clues.

**Rules.** Only cards with a clue can be drawn; a game draws `data-rounds` of
them, none twice. A card's clues are its stats, ordered by how many other
cards sit within `round(N / 8)` places of its rank on that stat (most first:
the vaguest), then its written clues in the page's order. The first clue is
out when the card is drawn. Players take turns, a different one starting each
card: guess a card from the line-up, or pass. A right guess scores `clues -
shown + 1` and ends the card. A wrong guess rules that card out of the
line-up and the guesser out of this card. When every player still in has
passed, the next clue comes out; when the clues run out, or every player has
guessed wrong, nobody scores and the card is turned over. Most points wins;
level, a draw. Alone, the score is out of the most the drawn cards could
have scored.

**The engine** is the first thing in `mystery.js`, pure like the duel's:
`config(raw)` works out each card's ranks (`rank[c][s]`), its clue order
(`order[c]`: stat indexes, then `-1`, `-2`… for written clues) and the bots'
`spread`; `create(cfg, players, seed)` draws the cards (mulberry32);
`apply(cfg, state, move)` returns the next state and the events to show
(`guess` or `pass`, then `solve` or `reveal` and `next`, or `clue` and
`turn`, and at the end `win`, `draw` or `done`); `playOut` plays a game of
bots. A move is `{ type: 'guess', card }`, `{ type: 'pass' }` or
`{ type: 'auto' }`: a bot keeps every card within `spread` places of each
rank shown (`round((1 - skill) × N / 3)`, halved by each written clue), and
guesses among them when two or fewer are left or on the last clue.

- **`src/mysterySim.ts` mirrors `config`, `create`, `apply` and `playOut`**;
  `src/mystery.test.ts` plays the same decks, moves and seeds through both.
  It reads the deck with the duel's parser (`parseDuel` takes the classes).
- **The lint** (`lintMystery` in `src/meta.ts`) checks the deck as the duel's
  does, warns on cards no clue tells apart and on decks with few written
  clues, then plays 300 games of two middling bots and warns when many drawn
  cards are never named, or one card rarely is.

**The runtime** (`html.mystery-on`) shows one screen at a time (`intro`,
`play`, `result` on `data-vz-screen`).

- *Intro:* the picker (`.m-setup`: Just me, 2, 3, 4; against the computer or
  friends), and a "Ranked highest/lowest first" chip (`.m-dir`) on each stat.
- *Play:* the card count and the scores (`.vz-mystery-hud`), then the table
  (`.m-table`): the case (`.m-case`: the card face down, `.m-back`, and the
  clues so far, `.m-clue`, with what a right guess is worth now) and the
  line-up (`.m-grid` of `.m-suspect` buttons: the card's art and name).
  Picking one marks it `.is-picked` and arms "Guess …"; Pass (or "Another
  clue" alone) waits. A wrong guess strikes the card out (`.is-out`) with the
  guesser's dot. When the card is named or given up, it turns over
  (`.m-face`, `.is-solved` if named; tap it to open the written card), the
  rest of its clues show dashed (`.is-unseen`), and the game waits for Next
  card.
- *Result:* fills `.m-winner`, `.m-standings` (hidden alone) and `.m-recap`
  (each card, who named it, on which clue), shows `[data-when="solo"]`,
  `"win"`, `"lose"` or `"draw"`, and adds Play again and Share.
- Keys: Enter or Space guesses the picked card or goes on, Esc unpicks or
  closes a card. Events: `mystery:move`, `mystery:complete`, and
  `vizmaya:mystery-complete` to a parent window. `#seed=<n>` fixes the draw.

The reference page is `examples/solar-system-mystery.html`: the Solar System
duel's twenty worlds and five numbers, with two written clues a card.

## Recap (`recap.css`, `recap.js`) — vizf1 only

**Authoring:** `<main class="stage">` holds `<div class="replay"
data-session="<session key>" data-laps="71">` and `<div class="chapters">` of
`<section class="chapter" data-unit data-label="…">`. A chapter, or any
element inside one, is a **cue** when it has `data-lap` (the start of that
lap) or `data-at` (an exact session time, in seconds), with optional
`data-cam` (`auto`, `pov`, `chase`, `tv`, `heli`, `orbit`) and `data-focus`
(a three-letter driver code); an element without them takes its chapter's.
`data-play="false"` holds the replay at the cue. Tokens: `--recap-rail-w`,
`--recap-band-h`, `--recap-dim`, `--recap-cue`. The brief's race context lists
each race's **replay moments** with ready-made cues
(`@vismay/f1-viz/recap`'s `findMoments`: the start, duels, passes located to
the second, undercuts, lead changes, safety cars, retirements, the fastest
lap, the flag), so an agent never guesses a session key or a time.

**Runtime:**
- The replay is vizf1's `/embed/replay?session=<key>` (on the origin that
  served `recap@1.js`; `data-src` overrides it for previews), framed sticky
  beside the chapters on wide screens and as a band above them under 900px.
  It runs inside the story's sandbox, so its own requests are cross-origin:
  `/api/replay/*` sends CORS, and vizf1's `next.config.ts` adds it for
  `/fixtures/*` and `/_next/static/media/*`.
- The page scrolls as usual. The cue in charge is the last one whose top has
  passed the reading line (40% down what the replay leaves of the screen); a
  new one posts `{ type: 'vizf1:replay-cue', lap, at, cam, focus, play, laps }`
  to the frame (resent when it says `vizf1:replay-ready`). A session the
  replay doesn't have plays the demo race, with laps scaled by `data-laps`.
- `Story.enter` runs on a chapter when it becomes the current one; the others
  dim. The nav lists the chapters (a counter on phones); ←/→ jump between
  them; `#c=3` deep-links.
- "Read as one page" drops the replay (and pauses it): the chapters as one
  column, entering as they come up the screen.

**Known limits:** the replay needs the race's car positions ingested
(`vizf1_car_positions`); without them it plays the demo. A cue that repeats
the camera the reader has switched away from doesn't switch it back.

## Changing a runtime

1. Edit the files here, then `pnpm --filter @vismay/html-stories gen:formats`.
2. `npx tsx src/formats.test.ts` (bundle in sync, scripts parse, the route,
   the examples lint clean), plus `brief`, `meta` and `branding` tests.
3. For the trail and the duel, also `npx tsx src/trail.test.ts` and
   `npx tsx src/duel.test.ts` (the lint's copy of the rules plays the same
   games as the runtime's).
4. Open an example in a browser at 1440 × 900 and 375 × 740 (wrapped in the
   site chrome via `brandHtmlStory`, with `https://vizmaya.fyi/formats/*`
   served from the bundle): turn every page, step the whole tour, deal the
   cards, scroll the collage slowly end to end, play a trail game and a duel to the
   finish (against the computer, and with four players), switch to the
   one-page view and back, and try reduced motion.
5. Keep `@1` backwards compatible (see Versioning).

## Content notes on the examples

- **The recap example** (`austria-2024-recap.html`) uses the 2024 Austrian
  Grand Prix as the FastF1 ingest stores it (lap times, positions, stints,
  pit lane times from OpenF1, the lap-65 telemetry), inlined, so it reads
  without the database; its replay needs the race's positions ingested.
- **The duel example** (`solar-system-duel.html`) takes every number from
  NASA's NSSDC planetary fact sheets (the planet, Moon and Pluto sheets and
  the four satellite sheets), read on 15 December 2026: equatorial diameter
  (twice the listed radius for the moons other than ours), mean density,
  geometric albedo, sidereal orbit period and sidereal rotation period with
  its sign dropped. The ten moons are the ones the sheets give a single
  radius and density for. Its `og:image` is a placeholder too.
- **The Odyssey duel** (`odyssey-duel.html`) counts every number from the
  Greek text of the *Odyssey* (A. T. Murray's edition, Perseus Digital
  Library, `canonical-greekLit` `tlg0012.tlg002.perseus-grc2`, 12,107 lines,
  read on 15 December 2026). A card's numbers come from the lines that hold
  any case form of its name (accents ignored, capitalised words only, so
  *Διός* is Zeus and *δῖος* is not): Lines is how many, Enters and Exits the
  first and last (`book.line`, the line padded to three digits so 24.052
  reads as earlier than 24.376), Absence the widest gap between two in a
  row, Spotlight the share in their busiest book. Patronymics don't count
  (*Λαερτιάδης* is Odysseus, not Laertes); Athena leaves out Athens the city
  (3.307, 7.080, 11.323); Polyphemus counts "the Cyclops" in the singular;
  Helios counts *Ὑπερίων*. With four players its weakest cards (Amphinomus,
  Helen, Eumaeus) win about one round in ten: the poem names a few characters far more
  than the rest, which no choice of stat fully evens out.
- **Data:** `vizmaya-data/odyssey-voyage/voyage_stops.csv` had row 6
  (Laestrygonians) with `ships_after` and `men_after` swapped; it now reads
  `1,48` at the source.
- **Share image:** `og:image` still points at a placeholder
  (`https://vizmaya.fyi/og/odyssey-voyage.png`). Replace it with a real
  1200 × 630 image before publishing any of them as a story.
- **Base map:** land comes from `world-atlas@2.0.2/land-50m.json`, clipped in
  screen space so Antarctica can't fill the frame in Mercator.
- **Unaccounted time:** the "where the years went" chart shows 20 of the 120
  months as *not accounted for*: months the poem doesn't spell out, and the
  chart says so rather than spreading them across the islands.
