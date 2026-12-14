/*
 * vizmaya trail format, v1: the runtime behind trail@1.js (which bundles the
 * story runtime above it). Pair with trail@1.css.
 *
 * A trail is a dice race along numbered squares, for two to four players on
 * one device (friends passing it round, or one reader against bots). The
 * story is in the squares: a square can carry a player forward or back, cost
 * a turn, give another roll, or ask a question, and each says why.
 *
 * Contract: <main class="stage"> holds <div class="trail">, with
 *   .t-intro[data-unit]   the opening screen; a [data-start] button begins.
 *                         An optional <ol class="players"> names up to four
 *                         pieces (<li data-color="#hex">Name</li>, with an
 *                         <i>, <img> or <svg> inside as the piece's face).
 *   <ol class="squares">  of <li class="square" data-unit>. data-at is the
 *                         square's number (default: one after the square
 *                         before it; the first is 1), data-label a short name
 *                         for its tile, and a child .sq-art (an icon, an
 *                         emoji, an image) its picture. One effect a square:
 *                           data-move="+6" / "-4", or data-to="18"   move on landing
 *                           data-skip (or ="2")                      miss turns
 *                           data-again                               roll again
 *                           class="square question" with <ol class="options">
 *                             (one <li data-correct>), data-right="+3",
 *                             data-wrong="-2": answer to move; asked once a game
 *                         and its content (a heading, a line or two, an
 *                         .explain for a question) is the card shown there.
 *                         Squares nobody wrote are plain tiles.
 *   .t-result[data-unit]  the last screen: the runtime fills .t-winner,
 *                         .t-standings and .t-stats, shows [data-when="win"]
 *                         or [data-when="lose"], and adds Play again / Share.
 * On .trail: data-squares (the finish; default the last square written),
 * data-die (6), data-exact (the finish needs an exact roll), data-players
 * (2 to 4, the default count), data-bot (how often a bot answers right, 0.6),
 * data-title (the share text's title).
 *
 * The rules are a pure, seeded engine (below, first): a state and a move
 * give the next state and the events to show, so a game replays from its
 * seed and its moves. Every change goes through dispatch(), which fires
 * 'trail:move' on .trail: the seam for playing over a network later.
 * Only a square reached by the dice triggers: a move never chains.
 *
 * Events on .trail: 'trail:move' ({ move, events }), 'trail:complete'
 * ({ winner, players, rolls }), the latter also posted to a parent window as
 * { type: 'vizmaya:trail-complete', … }. Nothing is stored: the site's
 * sandbox has no storage, so a reload starts again. #seed=<n> fixes the dice.
 */
(function () {
  'use strict'

  // ── The rules: no DOM, no clock, no Math.random ─────────────────────────
  // src/trailSim.ts mirrors this for the lint (src/trail.test.ts holds the
  // two to the same games): change the rules in both.
  var engine = (function () {
    function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)) }
    function int(v, fallback) {
      var n = typeof v === 'number' ? v : parseInt(v, 10)
      return isFinite(n) ? Math.trunc(n) : fallback
    }
    // mulberry32: [next seed, a number in [0, 1)]
    function rand(seed) {
      var s = (seed + 0x6D2B79F5) | 0
      var t = Math.imul(s ^ (s >>> 15), 1 | s)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
      return [s, ((t ^ (t >>> 14)) >>> 0) / 4294967296]
    }
    /**
     * raw: { size, die, exact, skill, squares: [{ at, move, to, question,
     * right, wrong, skip, again }] } as written on the page. The start and
     * the finish have no effect, a square has one (question, then move, skip,
     * again), and a move that goes nowhere is none.
     */
    function config(raw) {
      var list = raw.squares || []
      var size = int(raw.size, 0)
      list.forEach(function (s) { if (int(s.at, 0) > size) size = int(s.at, 0) })
      size = Math.max(2, size)
      var skill = typeof raw.skill === 'number' && isFinite(raw.skill) ? clamp(raw.skill, 0, 1) : 0.6
      var cfg = { size: size, die: clamp(int(raw.die, 6), 2, 20), exact: !!raw.exact, skill: skill, squares: {} }
      list.forEach(function (s) {
        var at = int(s.at, 0)
        if (at <= 1 || at >= size || cfg.squares[at]) return
        if (s.question) {
          cfg.squares[at] = { kind: 'question', right: int(s.right, 3), wrong: int(s.wrong, -2) }
        } else if (int(s.to, null) !== null || int(s.move, null) !== null) {
          var to = clamp(int(s.to, null) !== null ? int(s.to, 0) : at + int(s.move, 0), 1, size)
          if (to !== at) cfg.squares[at] = { kind: 'move', to: to }
        } else if (s.skip) {
          cfg.squares[at] = { kind: 'skip', turns: clamp(int(s.skip, 1), 1, 3) }
        } else if (s.again) {
          cfg.squares[at] = { kind: 'again' }
        }
      })
      return cfg
    }
    function create(cfg, players, seed) {
      var n = clamp(int(players, 2), 1, 8), pos = [], skip = []
      for (var i = 0; i < n; i++) { pos.push(1); skip.push(0) }
      return { n: n, pos: pos, skip: skip, turn: 0, phase: 'roll', rng: int(seed, 1) >>> 0, winner: -1, spent: {}, rolls: 0, ask: 0 }
    }
    function copy(s) {
      var spent = {}
      for (var k in s.spent) spent[k] = true
      return { n: s.n, pos: s.pos.slice(), skip: s.skip.slice(), turn: s.turn, phase: s.phase, rng: s.rng, winner: s.winner, spent: spent, rolls: s.rolls, ask: s.ask }
    }
    function win(s, ev, p) {
      s.phase = 'over'
      s.winner = p
      ev.push({ t: 'win', p: p })
      return { state: s, events: ev }
    }
    function pass(s, ev, again) {
      var next = s.turn, skipped = []
      if (!again) {
        next = (s.turn + 1) % s.n
        for (var guard = 0; s.skip[next] > 0 && guard < 64; guard++) {
          s.skip[next]--
          skipped.push(next)
          next = (next + 1) % s.n
        }
      }
      s.turn = next
      ev.push({ t: 'turn', p: next, again: !!again, skipped: skipped })
      return { state: s, events: ev }
    }
    /**
     * move: { type: 'roll' }, or { type: 'answer', correct } (or
     * { type: 'answer', auto: true }: a bot, right `skill` of the time).
     * Returns { state, events }; a move that isn't legal now changes nothing.
     * Events, in the order to show them: roll { p, v, from, to, over },
     * move { p, at, to }, skip { p, at, n }, again { p, at }, ask { p, at },
     * answer { p, at, ok, u, to }, win { p }, turn { p, again, skipped }.
     */
    function apply(cfg, s0, move) {
      var s = copy(s0), ev = [], p = s.turn
      if (!move || s.phase === 'over') return { state: s, events: ev }
      if (move.type === 'roll' && s.phase === 'roll') {
        var r = rand(s.rng)
        s.rng = r[0]
        var v = 1 + Math.floor(r[1] * cfg.die)
        var from = s.pos[p], to = from + v, over = false
        if (to > cfg.size) {
          if (cfg.exact) { to = from; over = true } else to = cfg.size
        }
        s.pos[p] = to
        s.rolls++
        ev.push({ t: 'roll', p: p, v: v, from: from, to: to, over: over })
        if (to === cfg.size) return win(s, ev, p)
        var sq = over ? null : cfg.squares[to]
        var again = false
        if (sq && sq.kind === 'move') {
          s.pos[p] = sq.to
          ev.push({ t: 'move', p: p, at: to, to: sq.to })
          if (sq.to === cfg.size) return win(s, ev, p)
        } else if (sq && sq.kind === 'skip') {
          s.skip[p] += sq.turns
          ev.push({ t: 'skip', p: p, at: to, n: sq.turns })
        } else if (sq && sq.kind === 'again') {
          again = true
          ev.push({ t: 'again', p: p, at: to })
        } else if (sq && sq.kind === 'question' && !s.spent[to]) {
          s.phase = 'ask'
          s.ask = to
          ev.push({ t: 'ask', p: p, at: to })
          return { state: s, events: ev }
        }
        return pass(s, ev, again)
      }
      if (move.type === 'answer' && s.phase === 'ask') {
        var at = s.ask, q = cfg.squares[at], ok, u = null
        if (move.auto) {
          var r2 = rand(s.rng)
          s.rng = r2[0]
          u = r2[1]
          ok = u < cfg.skill
        } else ok = !!move.correct
        var dest = clamp(at + (ok ? q.right : q.wrong), 1, cfg.size)
        s.spent[at] = true
        s.pos[p] = dest
        s.phase = 'roll'
        s.ask = 0
        ev.push({ t: 'answer', p: p, at: at, ok: ok, u: u, to: dest })
        if (dest === cfg.size) return win(s, ev, p)
        return pass(s, ev, false)
      }
      return { state: s, events: ev }
    }
    /** A whole game with every question answered by the bot rule. */
    function playOut(cfg, players, seed, cap) {
      var s = create(cfg, players, seed)
      var limit = cap || 2000
      while (s.phase !== 'over' && s.rolls < limit) {
        s = apply(cfg, s, s.phase === 'ask' ? { type: 'answer', auto: true } : { type: 'roll' }).state
      }
      return { over: s.phase === 'over', rolls: s.rolls, winner: s.winner, pos: s.pos }
    }
    return { config: config, create: create, apply: apply, playOut: playOut, rand: rand }
  })()

  if (typeof window === 'undefined') {
    if (typeof module !== 'undefined' && module.exports) module.exports = engine
    return
  }
  var S = window.Story
  if (!S || !S.ui) return
  var ui = S.ui
  var SRC = document.currentScript && document.currentScript.src
  ui.boot('trail', SRC, start)

  function start() {
    var doc = document
    var root = doc.documentElement
    var stage = doc.querySelector('.stage')
    var trail = stage && stage.querySelector('.trail')
    if (!trail) { ui.warn('trail: no <div class="trail"> inside <main class="stage">; the page stays one column'); return }
    var list = trail.querySelector('.squares')
    var sqEls = list ? [].filter.call(list.children, function (n) { return n.matches('li.square') }) : []
    if (!sqEls.length) { ui.warn('trail: no <ol class="squares"> of <li class="square" data-unit>; the page stays one column'); return }

    ui.themeVars()
    ui.markAura()
    var reduced = S.reduced
    var title = trail.getAttribute('data-title') || doc.title || 'this game'

    function el(tag, cls, text) {
      var n = doc.createElement(tag)
      if (cls) n.className = cls
      if (text != null) n.textContent = text
      return n
    }
    function attrNum(node, name) {
      var v = parseFloat(node.getAttribute(name))
      return isFinite(v) ? v : null
    }
    function fire(node, type, detail) {
      try { node.dispatchEvent(new CustomEvent(type, { bubbles: true, detail: detail })) } catch (e) {}
    }
    function textOf(node) { return node ? node.textContent.replace(/\s+/g, ' ').trim() : '' }
    function headingOf(node) { return textOf(node.querySelector('h1, h2, h3, h4')) }
    function plural(n, word) { return n + ' ' + word + (n === 1 ? '' : 's') }
    var GLYPH = {
      lift: '<path d="M12 19V5M6 11l6-6 6 6"/>',
      slide: '<path d="M12 5v14M6 13l6 6 6-6"/>',
      question: '<path d="M9 9a3 3 0 115.2 2c-.9.9-2.2 1.5-2.2 3M12 18.2v.3"/>',
      skip: '<path d="M7 4h10M7 20h10M8 4v3l4 5 4-5V4M8 20v-3l4-5 4 5v3"/>',
      again: '<path d="M19 12a7 7 0 11-2.2-5.1M19 4v4h-4"/>',
      start: '<path d="M6 21V4M6 5h11l-2.5 3.5L17 12H6"/>',
      finish: '<path d="M5 21V4h14v9H5M9.7 4v9M14.3 4v9M5 8.5h14"/>',
      close: '<path d="M6 6l12 12M18 6L6 18"/>'
    }
    function glyph(name) {
      return '<svg class="vz-i" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + (GLYPH[name] || '') + '</svg>'
    }

    // ── the board, as written ──────────────────────────────────────────────
    var specs = {}
    var raw = []
    var at = 0
    sqEls.forEach(function (li) {
      var a = attrNum(li, 'data-at')
      at = a !== null && a >= 1 ? Math.trunc(a) : at + 1
      if (specs[at]) { ui.warn('trail: two squares are numbered ' + at + '; the second is ignored'); li.hidden = true; return }
      var list_ = li.querySelector('.options')
      specs[at] = { at: at, el: li, label: li.getAttribute('data-label') || '' }
      raw.push({
        at: at, move: attrNum(li, 'data-move'), to: attrNum(li, 'data-to'),
        question: li.classList.contains('question') && !!list_,
        right: attrNum(li, 'data-right'), wrong: attrNum(li, 'data-wrong'),
        skip: li.hasAttribute('data-skip') ? attrNum(li, 'data-skip') || 1 : 0,
        again: li.hasAttribute('data-again')
      })
    })
    var cfg = engine.config({
      size: attrNum(trail, 'data-squares'), die: attrNum(trail, 'data-die'),
      exact: trail.hasAttribute('data-exact'), skill: attrNum(trail, 'data-bot'), squares: raw
    })
    var N = cfg.size

    function kindOf(a) {
      if (a === 1) return 'start'
      if (a === N) return 'finish'
      var sq = cfg.squares[a]
      if (!sq) return 'plain'
      if (sq.kind === 'move') return sq.to > a ? 'lift' : 'slide'
      return sq.kind
    }
    function moveText(from, to) {
      if (to === from) return 'stay put'
      return (to > from ? 'forward ' : 'back ') + Math.abs(to - from) + (to === N ? ' to the finish' : to === 1 ? ' to the start' : ' to square ' + to)
    }
    function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1) }
    function effectText(a) {
      var sq = cfg.squares[a], k = kindOf(a)
      if (k === 'start') return 'Start'
      if (k === 'finish') return 'Finish'
      if (!sq) return ''
      if (sq.kind === 'move') return cap(moveText(a, sq.to))
      if (sq.kind === 'skip') return sq.turns === 1 ? 'Miss a turn' : 'Miss ' + sq.turns + ' turns'
      if (sq.kind === 'again') return 'Roll again'
      var right = Math.max(1, Math.min(N, a + sq.right)), wrong = Math.max(1, Math.min(N, a + sq.wrong))
      return 'Right: ' + moveText(a, right) + ' · wrong: ' + moveText(a, wrong)
    }
    function nameOf(a) { return specs[a] && (specs[a].label || headingOf(specs[a].el)) }

    // Each written square gets its number and what it does, and a question its buttons.
    var LETTERS = 'ABCDEFGH'
    var who = el('p', 't-who vz-only')
    who.setAttribute('role', 'status')
    var actBox = el('div', 't-card-actions vz-only')
    Object.keys(specs).forEach(function (key) {
      var sp = specs[key], li = sp.el, k = kindOf(sp.at)
      sp.kind = k
      li.setAttribute('data-kind', k)
      var head = el('p', 't-head')
      head.appendChild(el('span', 't-sq', 'Square ' + sp.at))
      var fx = effectText(sp.at)
      if (fx) {
        var chip = el('span', 't-effect')
        chip.innerHTML = (GLYPH[k] ? glyph(k) : '') + '<span></span>'
        chip.lastChild.textContent = fx
        head.appendChild(chip)
      }
      li.insertBefore(head, li.firstChild)
      // An empty square (a label and nothing else) has no card to open.
      sp.hasCard = !!cfg.squares[sp.at] || [].some.call(li.children, function (c) { return c !== head && !c.matches('.sq-art') })
      if (k === 'question') setupQuestion(sp)
    })

    function setupQuestion(sp) {
      var li = sp.el, ol = li.querySelector('.options')
      sp.explain = li.querySelector('.explain')
      sp.verdict = el('p', 't-verdict')
      sp.verdict.setAttribute('role', 'status')
      sp.verdict.hidden = true
      sp.opts = [].filter.call(ol.children, function (o) { return o.tagName === 'LI' }).map(function (o, i) {
        var btn = el('button', 't-opt')
        btn.type = 'button'
        var key = el('span', 't-key', LETTERS.charAt(i) || String(i + 1))
        key.setAttribute('aria-hidden', 'true')
        var body = el('span', 't-opt-body')
        while (o.firstChild) body.appendChild(o.firstChild)
        btn.appendChild(key)
        btn.appendChild(body)
        o.appendChild(btn)
        var opt = { li: o, btn: btn, key: key, letter: key.textContent, correct: o.hasAttribute('data-correct') }
        btn.addEventListener('click', function () { pick(sp, opt) })
        return opt
      })
      if (!sp.opts.some(function (o) { return o.correct })) ui.warn('trail: the question on square ' + sp.at + ' has no option marked data-correct; every answer is wrong')
      if (sp.explain) sp.explain.parentNode.insertBefore(sp.verdict, sp.explain)
      else li.appendChild(sp.verdict)
    }
    function resetQuestion(sp) {
      sp.el.classList.remove('is-answered', 'is-right', 'is-wrong')
      sp.verdict.hidden = true
      sp.verdict.textContent = ''
      sp.opts.forEach(function (o) {
        o.btn.disabled = false
        o.key.textContent = o.letter
        o.li.classList.remove('is-picked', 'is-right', 'is-wrong')
      })
    }
    // A hidden explanation's count-ups wait for the answer (as in the quiz).
    function hold(sp) {
      if (!sp.explain || sp.el.classList.contains('is-answered')) return
      ui.each(sp.explain.querySelectorAll('[data-count]'), function (n) {
        n.setAttribute('data-vz-count', n.getAttribute('data-count'))
        n.removeAttribute('data-count')
      })
    }
    function reveal(sp) {
      if (!sp.explain) return
      ui.each(sp.explain.querySelectorAll('[data-vz-count]'), function (n) {
        n.setAttribute('data-count', n.getAttribute('data-vz-count'))
        n.removeAttribute('data-vz-count')
      })
      S.enter(sp.explain)
    }

    // ── the screens either side of the board ───────────────────────────────
    var intro = trail.querySelector('.t-intro')
    if (!intro) {
      intro = el('section', 't-intro')
      intro.setAttribute('data-unit', '')
      intro.appendChild(el('h1', '', title))
      trail.insertBefore(intro, trail.firstChild)
    }
    var startBtn = intro.querySelector('[data-start]')
    if (!startBtn) {
      startBtn = ui.button({ label: 'Play', cls: 'vz-primary' })
      startBtn.setAttribute('data-start', '')
      intro.appendChild(startBtn)
    }
    var result = trail.querySelector('.t-result')
    if (!result) {
      ui.warn('trail: no <section class="t-result" data-unit>; a plain result screen is added')
      result = el('section', 't-result')
      result.setAttribute('data-unit', '')
      result.setAttribute('data-no-narrate', '')
      result.appendChild(el('h2', '', 'The finish'))
      trail.appendChild(result)
    }
    var units = [intro].concat(sqEls, [result])

    // The pieces: up to four, named and coloured by the page.
    var pEls = [].slice.call(trail.querySelectorAll('.players > li')).slice(0, 4)
    var roster = [0, 1, 2, 3].map(function (i) {
      var li = pEls[i]
      var face = li ? li.querySelector('i, img, svg') : null
      var name = li ? li.getAttribute('data-name') || textOf(li) : ''
      return { name: name || 'Player ' + (i + 1), color: li ? li.getAttribute('data-color') : '', face: face }
    })

    // How many play, and against whom.
    var count = Math.max(2, Math.min(4, Math.trunc(attrNum(trail, 'data-players') || 2)))
    var mode = 'bots'
    var setup = intro.querySelector('.t-setup')
    if (!setup) {
      setup = el('div', 't-setup')
      startBtn.parentNode.insertBefore(setup, startBtn)
    }
    setup.classList.add('vz-only')
    function seg(label, options, get, set) {
      var field = el('div', 't-field')
      var id = 'vz-trail-' + label.toLowerCase().replace(/\W+/g, '-')
      var cap_ = el('span', 't-field-label', label)
      cap_.id = id
      var group = el('div', 't-seg')
      group.setAttribute('role', 'group')
      group.setAttribute('aria-labelledby', id)
      var btns = options.map(function (o) {
        var b = el('button', '', o[1])
        b.type = 'button'
        b.addEventListener('click', function () { set(o[0]); sync() })
        group.appendChild(b)
        return b
      })
      function sync() { btns.forEach(function (b, i) { b.setAttribute('aria-pressed', String(options[i][0] === get())) }) }
      sync()
      field.appendChild(cap_)
      field.appendChild(group)
      setup.appendChild(field)
    }
    seg('Players', [[2, '2'], [3, '3'], [4, '4']], function () { return count }, function (v) { count = v })
    seg('Against', [['bots', 'The computer'], ['friends', 'Friends, on this device']], function () { return mode }, function (v) { mode = v })

    // ── the board ──────────────────────────────────────────────────────────
    var NS = 'http://www.w3.org/2000/svg'
    var wrap = el('div', 't-board-wrap vz-only')
    var board = el('div', 't-board')
    board.setAttribute('role', 'group')
    board.setAttribute('aria-label', 'The board: ' + N + ' squares')
    var links = doc.createElementNS(NS, 'svg')
    links.setAttribute('class', 't-links')
    links.setAttribute('aria-hidden', 'true')
    var tiles = {}
    for (var a = 1; a <= N; a++) tiles[a] = makeTile(a)
    board.appendChild(links)
    wrap.appendChild(board)
    trail.insertBefore(wrap, list)

    function makeTile(a) {
      var sp = specs[a], k = kindOf(a)
      var t = el('button', 't-tile')
      t.type = 'button'
      t.setAttribute('data-at', String(a))
      t.setAttribute('data-kind', k)
      if (a % 2) t.setAttribute('data-odd', '')
      t.appendChild(el('span', 't-num', String(a)))
      var art = el('span', 't-art')
      art.setAttribute('aria-hidden', 'true')
      var own = sp && sp.el.querySelector('.sq-art')
      if (own) art.appendChild(own.cloneNode(true))
      else if (GLYPH[k]) art.innerHTML = glyph(k)
      t.appendChild(art)
      var label = (sp && sp.label) || (k === 'start' ? 'Start' : k === 'finish' ? 'Finish' : '')
      if (label) t.appendChild(el('span', 't-label', label))
      var fx = effectText(a)
      t.setAttribute('aria-label', 'Square ' + a + (nameOf(a) ? ': ' + nameOf(a) : '') + (fx && fx !== nameOf(a) ? '. ' + fx : ''))
      t.addEventListener('click', function () { peek(a) })
      board.appendChild(t)
      return t
    }

    // Rows run bottom to top, each one back the other way: square 1 is bottom left.
    var centers = {}, tile = 0
    function layout() {
      var W = wrap.clientWidth, H = wrap.clientHeight
      if (!W || !H) return
      var best = null
      for (var c = 3; c <= 12; c++) {
        var r = Math.ceil(N / c)
        var side = Math.min(W / c, H / r)
        if (!best || side > best.side + 0.5) best = { cols: c, rows: r, side: side }
      }
      var cols = best.cols, rows = best.rows
      var tw = Math.min(W / cols, best.side * 1.3), th = Math.min(H / rows, best.side * 1.15)
      tile = Math.min(tw, th)
      board.style.width = Math.floor(tw * cols) + 'px'
      board.style.height = Math.floor(th * rows) + 'px'
      board.style.gridTemplateColumns = 'repeat(' + cols + ', minmax(0, 1fr))'
      board.style.gridTemplateRows = 'repeat(' + rows + ', minmax(0, 1fr))'
      board.style.setProperty('--t', tile.toFixed(1) + 'px')
      board.classList.toggle('is-small', tw < 62)
      for (var i = 1; i <= N; i++) {
        var row = Math.floor((i - 1) / cols), k = (i - 1) % cols
        tiles[i].style.gridRow = String(rows - row)
        tiles[i].style.gridColumn = String((row % 2 ? cols - 1 - k : k) + 1)
      }
      for (var j = 1; j <= N; j++) {
        var t = tiles[j]
        centers[j] = { x: t.offsetLeft + t.offsetWidth / 2, y: t.offsetTop + t.offsetHeight / 2 }
      }
      drawLinks()
      arrange(true)
    }
    // A lift is a solid line, a slide a dotted one, each with an arrowhead.
    function drawLinks() {
      links.setAttribute('viewBox', '0 0 ' + board.offsetWidth + ' ' + board.offsetHeight)
      while (links.firstChild) links.removeChild(links.firstChild)
      Object.keys(cfg.squares).forEach(function (key) {
        var sq = cfg.squares[key]
        if (sq.kind !== 'move') return
        var A = centers[key], B = centers[sq.to]
        if (!A || !B) return
        var dx = B.x - A.x, dy = B.y - A.y, len = Math.sqrt(dx * dx + dy * dy) || 1
        var ux = dx / len, uy = dy / len, inset = Math.min(tile * 0.3, len * 0.3)
        var x1 = A.x + ux * inset, y1 = A.y + uy * inset, x2 = B.x - ux * inset, y2 = B.y - uy * inset
        // bowed to one side, so a link doesn't run straight over the tiles between
        var bow = Math.min(tile * 0.7, len * 0.22) * (+key % 2 ? 1 : -1)
        var cx = (x1 + x2) / 2 - uy * bow, cy = (y1 + y2) / 2 + ux * bow
        var d = 'M' + x1.toFixed(1) + ' ' + y1.toFixed(1) + 'Q' + cx.toFixed(1) + ' ' + cy.toFixed(1) + ' ' + x2.toFixed(1) + ' ' + y2.toFixed(1)
        var cls = sq.to > +key ? 'is-lift' : 'is-slide'
        var halo = doc.createElementNS(NS, 'path')
        halo.setAttribute('class', 't-link-halo')
        halo.setAttribute('d', d)
        var path = doc.createElementNS(NS, 'path')
        path.setAttribute('class', 't-link ' + cls)
        path.setAttribute('d', d)
        // the arrowhead, along the curve's last tangent
        var tx = x2 - cx, ty = y2 - cy, tl = Math.sqrt(tx * tx + ty * ty) || 1
        tx /= tl; ty /= tl
        var h = Math.max(7, tile * 0.16)
        var head = doc.createElementNS(NS, 'path')
        head.setAttribute('class', 't-link-head ' + cls)
        head.setAttribute('d', 'M' + (x2 + tx * h * 0.5).toFixed(1) + ' ' + (y2 + ty * h * 0.5).toFixed(1) +
          'L' + (x2 - tx * h - ty * h * 0.6).toFixed(1) + ' ' + (y2 - ty * h + tx * h * 0.6).toFixed(1) +
          'L' + (x2 - tx * h + ty * h * 0.6).toFixed(1) + ' ' + (y2 - ty * h - tx * h * 0.6).toFixed(1) + 'Z')
        links.appendChild(halo)
        links.appendChild(path)
        links.appendChild(head)
      })
    }

    // ── the game ───────────────────────────────────────────────────────────
    var hashSeed = ui.hashNumber('seed')
    var state = null, n = count, gen = 0, games = 0, busy = false, screen = 'intro', over = false
    var shown = [], stats = [], tokens = [], chips = [], card = null
    // Whose turn the page shows: the engine's state runs ahead of the animation.
    var turnShown = 0
    function isBot(p) { return mode === 'bots' && p > 0 }
    function label(p) { return roster[p].name }
    // Timers belong to one game: a new game drops the old one's.
    function later(fn, ms) {
      var g = gen
      window.setTimeout(function () { if (g === gen) fn() }, ms)
    }

    var hudEl = el('div', 'vz-trail-hud vz-only')
    var chipList = el('ol', 't-chips')
    var quit = ui.button({ icon: 'prev', label: 'New game', aria: 'Leave this game and set up a new one', cls: 't-quit', onClick: function () { toIntro() } })
    hudEl.appendChild(chipList)
    hudEl.appendChild(quit)
    stage.insertBefore(hudEl, trail)

    var navEl = el('nav', 'vz-controls vz-trail-controls')
    navEl.setAttribute('aria-label', 'Game controls')
    var status = el('p', 't-status vz-only')
    status.setAttribute('role', 'status')
    status.setAttribute('aria-live', 'polite')
    var die = el('span', 't-die vz-only')
    die.setAttribute('aria-hidden', 'true')
    for (var d9 = 0; d9 < 9; d9++) die.appendChild(el('i'))
    var dieNum = el('b', 't-die-num')
    die.appendChild(dieNum)
    var rollBtn = ui.button({ label: 'Roll', cls: 'vz-only vz-primary t-roll', onClick: function () { roll() } })
    var modeBtn = ui.button({ icon: 'rows', label: 'Read without playing', cls: 'vz-trail-mode', pressed: false, onClick: toggleMode })
    ;[status, die, rollBtn, modeBtn].forEach(function (x) { navEl.appendChild(x) })
    if (trail.nextSibling) stage.insertBefore(navEl, trail.nextSibling)
    else stage.appendChild(navEl)

    function setDie(v) {
      die.setAttribute('data-v', String(v))
      dieNum.textContent = v > 6 ? String(v) : ''
    }
    setDie(cfg.die > 6 ? cfg.die : 1)
    function say(text) { status.textContent = text }

    function makePieces() {
      tokens.forEach(function (t) { if (t.parentNode) t.parentNode.removeChild(t) })
      chipList.innerHTML = ''
      tokens = []
      chips = []
      for (var p = 0; p < n; p++) {
        var tok = el('span', 't-token')
        tok.setAttribute('data-p', String(p + 1))
        tok.setAttribute('aria-hidden', 'true')
        if (roster[p].color) tok.style.setProperty('--p', roster[p].color)
        tok.appendChild(face(p))
        board.appendChild(tok)
        tokens.push(tok)
        var chip = el('li', 't-chip')
        chip.setAttribute('data-p', String(p + 1))
        if (roster[p].color) chip.style.setProperty('--p', roster[p].color)
        var dot = el('span', 't-dot')
        dot.setAttribute('aria-hidden', 'true')
        dot.appendChild(face(p))
        chip.appendChild(dot)
        chip.appendChild(el('span', 't-chip-name', label(p)))
        if (mode === 'bots') chip.appendChild(el('span', 't-chip-tag', p ? 'bot' : 'you'))
        chip.appendChild(el('b', 't-chip-at'))
        chipList.appendChild(chip)
        chips.push(chip)
      }
    }
    function face(p) {
      var f = el('span', 't-face')
      if (roster[p].face) f.appendChild(roster[p].face.cloneNode(true))
      else f.textContent = label(p).charAt(0).toUpperCase() || String(p + 1)
      return f
    }

    // Pieces sharing a square sit side by side.
    function arrange(instant) {
      if (!tokens.length || !tile) return
      var bySquare = {}
      shown.forEach(function (sq, p) { (bySquare[sq] = bySquare[sq] || []).push(p) })
      var size = Math.max(18, Math.min(46, tile * 0.44)), dd = tile * 0.2
      board.style.setProperty('--tok', size.toFixed(1) + 'px')
      var SLOTS = { 1: [[0, 0]], 2: [[-1, 0], [1, 0]], 3: [[-1, -1], [1, -1], [0, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]] }
      Object.keys(bySquare).forEach(function (sq) {
        var group = bySquare[sq], c = centers[sq]
        if (!c) return
        group.forEach(function (p, i) {
          var s = (SLOTS[group.length] || SLOTS[4])[i] || [0, 0]
          var tok = tokens[p]
          if (instant) tok.classList.add('is-still')
          tok.style.transform = 'translate(' + (c.x + s[0] * dd).toFixed(1) + 'px,' + (c.y + s[1] * dd).toFixed(1) + 'px)'
          if (instant) { void tok.offsetWidth; tok.classList.remove('is-still') }
        })
      })
    }
    function place(p, sq, how) {
      shown[p] = sq
      var tok = tokens[p]
      tok.classList.toggle('is-glide', how === 'glide')
      if (how === 'hop' && !reduced) {
        tok.classList.remove('is-hop')
        void tok.offsetWidth
        tok.classList.add('is-hop')
      }
      arrange(false)
      hud()
    }
    function hop(p, from, to, done) {
      var steps = Math.abs(to - from), ms = S.dur(steps > 8 ? 110 : 170)
      if (!steps) { done(); return }
      if (!ms) { place(p, to); done(); return }
      var dir = to > from ? 1 : -1, cur = from
      ;(function step() {
        cur += dir
        place(p, cur, 'hop')
        later(cur === to ? done : step, cur === to ? ms + 90 : ms)
      })()
    }
    function glide(p, to, done) {
      var ms = S.dur(720)
      place(p, to, 'glide')
      if (!ms) { done(); return }
      later(done, ms + 60)
    }

    function hud() {
      if (!state) return
      chips.forEach(function (chip, p) {
        var turn = !over && turnShown === p
        chip.classList.toggle('is-turn', turn)
        chip.classList.toggle('is-skip', state.skip[p] > 0)
        chip.classList.toggle('is-home', shown[p] === N)
        tokens[p].classList.toggle('is-turn', turn)
        chip.querySelector('.t-chip-at').textContent = shown[p] === N ? 'Home' : String(shown[p])
        chip.setAttribute('aria-label', label(p) + (mode === 'bots' ? (p ? ', bot' : ', you') : '') + ': square ' + shown[p] + ' of ' + N +
          (state.skip[p] > 0 ? ', misses ' + plural(state.skip[p], 'turn') : '') + (turn ? ', to roll' : ''))
        if (turn) chip.setAttribute('aria-current', 'true')
        else chip.removeAttribute('aria-current')
      })
      Object.keys(tiles).forEach(function (key) { tiles[key].classList.toggle('is-spent', !!state.spent[key]) })
    }

    // Every change to the game goes through here: the engine decides, the
    // events are shown in order, and 'trail:move' tells anyone listening.
    function dispatch(move) {
      if (!state || over) return
      var r = engine.apply(cfg, state, move)
      if (!r.events.length) return
      state = r.state
      fire(trail, 'trail:move', { move: move, events: r.events })
      busy = true
      controls()
      var i = 0
      ;(function next() {
        if (i >= r.events.length) { busy = false; idle(); return }
        var e = r.events[i++]
        SHOW[e.t](e, next)
      })()
    }
    function roll() {
      if (busy || card || !state || over || state.phase !== 'roll' || screen !== 'play') return
      dispatch({ type: 'roll' })
    }
    function idle() {
      controls()
      if (!state || over || state.phase !== 'roll') return
      var p = state.turn
      var rolls = state.rolls
      // still this bot's roll when the pause is over (a tile read meanwhile calls idle() again)
      if (isBot(p)) later(function () { if (!busy && !card && state && !over && state.turn === p && state.rolls === rolls) dispatch({ type: 'roll' }) }, reduced ? 500 : 900)
      else if (screen === 'play' && root.classList.contains('trail-on')) { try { rollBtn.focus({ preventScroll: true }) } catch (e) {} }
    }
    function controls() {
      var canRoll = !!state && !over && !busy && !card && state.phase === 'roll' && !isBot(state.turn)
      rollBtn.disabled = !canRoll
      var p = turnShown
      ui.setButton(rollBtn, 'next', state && !over && isBot(p) ? label(p) + ' is rolling' : state && mode === 'friends' ? label(p) + ': roll' : 'Roll')
      modeBtn.hidden = screen === 'play'
      ui.setButton(modeBtn, root.classList.contains('trail-on') ? 'rows' : 'prev',
        !root.classList.contains('trail-on') ? 'Back to the game' : over ? 'Read the whole trail' : 'Read without playing')
    }

    var SHOW = {
      roll: function (e, next) {
        stats[e.p].rolls++
        var g = gen, ticks = 0
        function landed() {
          setDie(e.v)
          die.classList.remove('is-rolling')
          var where = e.over
            ? ' and needs exactly ' + (N - e.from) + ' to finish'
            : e.to === N ? ' and reaches the finish' : ': square ' + e.to + (nameOf(e.to) ? ', ' + nameOf(e.to) : '')
          say(label(e.p) + ' rolls ' + e.v + where + '.')
          hop(e.p, e.from, e.to, next)
        }
        if (reduced) { landed(); return }
        die.classList.add('is-rolling')
        ;(function tick() {
          if (g !== gen) return
          if (ticks++ >= 6) { landed(); return }
          setDie(1 + Math.floor(Math.random() * Math.min(cfg.die, 6)))
          window.setTimeout(tick, 70)
        })()
      },
      move: function (e, next) {
        stats[e.p][e.to > e.at ? 'lifts' : 'slides']++
        openCard(specs[e.at], {
          who: label(e.p) + ' lands here: ' + moveText(e.at, e.to) + '.',
          button: 'Continue',
          done: function () { glide(e.p, e.to, next) }
        })
      },
      skip: function (e, next) {
        openCard(specs[e.at], { who: label(e.p) + ' lands here and misses ' + (e.n === 1 ? 'a turn' : e.n + ' turns') + '.', button: 'Continue', done: next })
      },
      again: function (e, next) {
        openCard(specs[e.at], { who: label(e.p) + ' lands here and rolls again.', button: 'Continue', done: next })
      },
      ask: function (e, next) {
        var sp = specs[e.at]
        stats[e.p].asked++
        openCard(sp, { who: isBot(e.p) ? label(e.p) + ' lands here and is thinking…' : label(e.p) + ' lands here. Answer to move.', ask: true })
        next()
        if (isBot(e.p)) later(function () { dispatch({ type: 'answer', auto: true }) }, reduced ? 600 : 1400)
      },
      answer: function (e, next) {
        var sp = specs[e.at]
        if (card) card.ask = false
        if (e.ok) stats[e.p].right++
        // What the bot "picked": the right option, or one of the wrong ones.
        if (e.u !== null) {
          var pool = sp.opts.filter(function (o) { return o.correct === e.ok })
          var u = e.ok ? e.u / (cfg.skill || 1) : (e.u - cfg.skill) / (1 - cfg.skill || 1)
          sp.picked = pool[Math.min(pool.length - 1, Math.floor(u * pool.length))] || null
        }
        sp.el.classList.add('is-answered', e.ok ? 'is-right' : 'is-wrong')
        sp.opts.forEach(function (o) {
          o.btn.disabled = true
          o.li.classList.toggle('is-picked', o === sp.picked)
          o.li.classList.toggle('is-right', o.correct)
          o.li.classList.toggle('is-wrong', o === sp.picked && !o.correct)
          if (o.correct) o.key.textContent = '✓'
          else if (o === sp.picked) o.key.textContent = '✕'
        })
        var right = sp.opts.filter(function (o) { return o.correct }).map(function (o) { return textOf(o.li.querySelector('.t-opt-body')) }).join('; ')
        var bot = isBot(e.p)
        sp.verdict.textContent = e.ok
          ? (bot ? label(e.p) + ' gets it right: ' : 'Correct: ') + moveText(e.at, e.to) + '.'
          : (bot ? label(e.p) + ' gets it wrong: ' : 'Not quite: ') + moveText(e.at, e.to) + '.' + (right ? ' The answer: ' + right : '')
        sp.verdict.hidden = false
        who.textContent = ''
        reveal(sp)
        hud()
        cardButton('Continue', function () { hop(e.p, e.at, e.to, next) })
        try { (sp.explain || sp.verdict).scrollIntoView({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' }) } catch (err) {}
      },
      win: function (e, next) {
        over = true
        say(label(e.p) + ' is home.')
        hud()
        later(function () { finish(e.p); next() }, reduced ? 200 : 1100)
      },
      turn: function (e, next) {
        turnShown = e.p
        var missed = e.skipped.map(label)
        if (missed.length) say(missed.join(' and ') + (missed.length === 1 ? ' misses' : ' miss') + ' this turn. ' + label(e.p) + ' to roll.')
        hud()
        next()
      }
    }

    // A square's card: what the square says, over the board.
    function openCard(sp, o) {
      closeCard()
      var li = sp.el
      card = { sp: sp, ask: !!o.ask, peek: !!o.peek, done: o.done || null }
      who.textContent = o.who || ''
      li.insertBefore(who, li.firstChild.nextSibling)
      actBox.innerHTML = ''
      li.appendChild(actBox)
      if (o.button) cardButton(o.button, o.done)
      li.classList.add('vz-cur')
      li.classList.toggle('is-peek', !!o.peek)
      list.classList.add('is-open')
      ui.reachable(li, true)
      li.scrollTop = 0
      if (sp.kind === 'question') {
        hold(sp)
        var live = !!o.ask && !isBot(state.turn)
        if (!sp.el.classList.contains('is-answered')) sp.opts.forEach(function (x) { x.btn.disabled = !live })
      }
      S.enter(li)
      controls()
      if (!li.hasAttribute('tabindex')) li.setAttribute('tabindex', '-1')
      var first = o.ask ? li.querySelector('.t-opt:not(:disabled)') : actBox.querySelector('button')
      try { (first || li).focus({ preventScroll: true }) } catch (e) {}
    }
    function cardButton(text, done) {
      actBox.innerHTML = ''
      var b = ui.button({ label: text, cls: 'vz-primary t-continue' })
      b.addEventListener('click', function () {
        closeCard()
        if (done) done()
        else controls()
      })
      actBox.appendChild(b)
      try { b.focus({ preventScroll: true }) } catch (e) {}
    }
    function closeCard() {
      if (!card) return
      var li = card.sp.el
      li.classList.remove('vz-cur', 'is-peek')
      list.classList.remove('is-open')
      ui.reachable(li, false)
      actBox.innerHTML = ''
      card = null
    }
    function pick(sp, opt) {
      if (!card || card.sp !== sp || !card.ask || !state || state.phase !== 'ask' || isBot(state.turn)) return
      sp.picked = opt
      card.ask = false
      dispatch({ type: 'answer', correct: opt.correct })
    }
    // Any tile can be read between turns; a question keeps its answer until it is asked.
    function peek(sq) {
      if (busy || card || screen !== 'play') return
      var sp = specs[sq]
      if (!sp || !sp.hasCard) { say('Square ' + sq + (nameOf(sq) ? ', ' + nameOf(sq) : '') + ': nothing happens here.'); return }
      var open = sp.kind === 'question' && !sp.el.classList.contains('is-answered')
      openCard(sp, { peek: true, who: open ? 'Land here to answer.' : '', button: 'Close', done: function () { idle() } })
    }

    // ── the result ─────────────────────────────────────────────────────────
    function slot(cls, tag) {
      var found = result.querySelector('.' + cls)
      if (found) return found
      var made = el(tag || 'div', cls)
      var h = result.querySelector('h1, h2, h3')
      var prev = cls === 't-winner' ? null : cls === 't-standings' ? result.querySelector('.t-winner') : cls === 't-stats' ? result.querySelector('.t-standings') : null
      if (cls === 't-actions') result.appendChild(made)
      else if (prev && prev.parentNode === result) result.insertBefore(made, prev.nextSibling)
      else if (h && h.parentNode === result) result.insertBefore(made, h.nextSibling)
      else result.insertBefore(made, result.firstChild)
      return made
    }
    function summary() {
      var order = [], p
      for (p = 0; p < n; p++) order.push(p)
      order.sort(function (x, y) { return (y === state.winner) - (x === state.winner) || state.pos[y] - state.pos[x] || x - y })
      return {
        winner: state.winner, rolls: state.rolls, mode: mode,
        players: order.map(function (q) {
          return { index: q, name: label(q), bot: isBot(q), square: state.pos[q], rolls: stats[q].rolls, lifts: stats[q].lifts, slides: stats[q].slides, asked: stats[q].asked, right: stats[q].right }
        })
      }
    }
    var lastSummary = null
    function finish(w) {
      var r = lastSummary = summary()
      var youWon = mode === 'bots' ? w === 0 : true
      root.classList.add('trail-done')
      var head = slot('t-winner', 'p')
      head.setAttribute('role', 'status')
      head.textContent = mode === 'bots' ? (w === 0 ? 'You are home first, as ' + label(0) + '.' : label(w) + ' is home first.') : label(w) + ' is home first.'
      ui.each(result.querySelectorAll('[data-when]'), function (b) {
        b.hidden = b.getAttribute('data-when') !== (youWon ? 'win' : 'lose')
      })
      var table = slot('t-standings', 'ol')
      table.innerHTML = ''
      r.players.forEach(function (pl) {
        var li = el('li')
        if (roster[pl.index].color) li.style.setProperty('--p', roster[pl.index].color)
        li.setAttribute('data-p', String(pl.index + 1))
        var dot = el('span', 't-dot')
        dot.setAttribute('aria-hidden', 'true')
        dot.appendChild(face(pl.index))
        li.appendChild(dot)
        li.appendChild(el('span', 't-st-name', pl.name + (mode === 'bots' ? (pl.index ? ' (bot)' : ' (you)') : '')))
        li.appendChild(el('span', 't-st-note', (pl.asked ? pl.right + ' of ' + plural(pl.asked, 'question') + ' · ' : '') + plural(pl.rolls, 'roll')))
        li.appendChild(el('b', '', pl.square === N ? 'Home' : 'Square ' + pl.square))
        table.appendChild(li)
      })
      var me = r.players.filter(function (pl) { return pl.index === w })[0]
      slot('t-stats', 'p').textContent = (mode === 'bots' && w === 0 ? 'You' : label(w)) + ' got home in ' + plural(me.rolls, 'roll') + ', with ' + plural(me.lifts, 'lift') + ' and ' + plural(me.slides, 'setback') + ' on the way.'
      var actions = slot('t-actions')
      if (!actions.querySelector('[data-retry]')) {
        var again = ui.button({ label: 'Play again', cls: 'vz-primary' })
        again.setAttribute('data-retry', '')
        actions.appendChild(again)
      }
      if (!actions.querySelector('[data-share]') && !result.querySelector('[data-share]')) {
        var share_ = ui.button({ label: 'Share the result' })
        share_.setAttribute('data-share', '')
        actions.appendChild(share_)
      }
      show('result', true)
      var detail = { title: title, winner: r.winner, rolls: r.rolls, mode: r.mode, players: r.players }
      fire(trail, 'trail:complete', detail)
      try {
        if (window.parent && window.parent !== window) {
          window.parent.postMessage({ type: 'vizmaya:trail-complete', title: title, winner: r.winner, rolls: r.rolls, mode: r.mode, players: r.players }, '*')
        }
      } catch (e) {}
    }

    function shareText() {
      var r = lastSummary
      if (!r) return 'Play “' + title + '”.'
      var w = r.players[0]
      if (r.mode === 'bots') {
        return w.index === 0
          ? 'I got home in ' + plural(w.rolls, 'roll') + ' on “' + title + '”.'
          : w.name + ' beat me home on “' + title + '”.'
      }
      return w.name + ' got home first on “' + title + '”, in ' + plural(w.rolls, 'roll') + '.'
    }
    function shareUrl() {
      try { return location.origin && location.origin !== 'null' ? location.origin + location.pathname : location.href.split(/[?#]/)[0] } catch (e) { return '' }
    }
    function copy(text, btn) {
      function ok() {
        if (!btn) return
        var lab = btn.querySelector('.vz-label') || btn
        var was = lab.textContent
        lab.textContent = 'Copied'
        window.setTimeout(function () { lab.textContent = was }, 1800)
      }
      function legacy() {
        var ta = el('textarea')
        ta.value = text
        ta.setAttribute('readonly', '')
        ta.style.cssText = 'position:fixed;left:-999px;top:0;opacity:0'
        doc.body.appendChild(ta)
        ta.select()
        var worked = false
        try { worked = doc.execCommand('copy') } catch (e) {}
        doc.body.removeChild(ta)
        if (worked) ok()
        else try { window.prompt('Copy the result:', text) } catch (e) {}
      }
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(text).then(ok, legacy); return }
      } catch (e) {}
      legacy()
    }
    function share(btn) {
      var text = shareText(), url = shareUrl()
      try {
        if (navigator.share) {
          navigator.share({ title: title, text: text, url: url }).catch(function (err) {
            if (!err || err.name !== 'AbortError') copy(text + ' ' + url, btn)
          })
          return
        }
      } catch (e) {}
      copy(text + ' ' + url, btn)
    }

    // ── screens ────────────────────────────────────────────────────────────
    function show(name, focus) {
      screen = name
      root.setAttribute('data-vz-screen', name)
      var cur = name === 'intro' ? intro : name === 'result' ? result : null
      ;[intro, result].forEach(function (u) {
        u.classList.toggle('vz-cur', u === cur)
        ui.reachable(u, u === cur)
      })
      ui.reachable(wrap, name === 'play')
      ui.reachable(hudEl, name === 'play')
      if (cur) {
        cur.scrollTop = 0
        S.enter(cur)
        if (focus) {
          if (!cur.hasAttribute('tabindex')) cur.setAttribute('tabindex', '-1')
          try { cur.focus({ preventScroll: true }) } catch (e) {}
        }
      } else layout()
      controls()
    }
    function newGame() {
      gen++
      games++
      closeCard()
      n = count
      over = false
      busy = false
      lastSummary = null
      root.classList.remove('trail-done')
      var seed = hashSeed !== null ? hashSeed + games - 1 : ((Date.now() & 0x7fffffff) ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0
      state = engine.create(cfg, n, seed)
      turnShown = 0
      shown = state.pos.slice()
      stats = state.pos.map(function () { return { rolls: 0, lifts: 0, slides: 0, asked: 0, right: 0 } })
      Object.keys(specs).forEach(function (key) { if (specs[key].kind === 'question') resetQuestion(specs[key]) })
      ui.each(result.querySelectorAll('[data-when]'), function (b) { b.hidden = false })
      makePieces()
      setDie(cfg.die > 6 ? cfg.die : 1)
      say(label(0) + ' to roll first.')
      show('play')
      hud()
      idle()
    }
    function toIntro() {
      gen++
      closeCard()
      state = null
      over = false
      busy = false
      root.classList.remove('trail-done')
      show('intro', true)
    }

    // ── input ──────────────────────────────────────────────────────────────
    stage.addEventListener('click', function (e) {
      var t = e.target.closest('[data-start], [data-retry], [data-share]')
      if (!t || !stage.contains(t)) return
      if (t.hasAttribute('data-share')) { share(t); return }
      if (!root.classList.contains('trail-on')) gameOn(true)
      newGame()
    })
    ui.keys('trail-on', function (e) {
      var onControl = e.target && e.target.closest && e.target.closest('button, a, summary')
      if (e.key === 'Escape' && card && card.peek) { e.preventDefault(); closeCard(); idle(); return }
      if (card && card.ask && e.key.length === 1) {
        var k = e.key.toUpperCase()
        var i = /[1-9]/.test(k) ? +k - 1 : LETTERS.indexOf(k)
        if (i >= 0 && i < card.sp.opts.length) { e.preventDefault(); pick(card.sp, card.sp.opts[i]); return }
      }
      if ((e.key === 'Enter' || e.key === ' ') && !onControl) {
        var go = card ? actBox.querySelector('.t-continue') : screen === 'play' && !rollBtn.disabled ? rollBtn : screen === 'intro' ? startBtn : null
        if (go) { e.preventDefault(); go.click() }
      }
    })

    // ── the game, or the whole trail as one page ───────────────────────────
    var io = null
    function linearOn() {
      root.classList.remove('trail-on', 'vz-on')
      modeBtn.setAttribute('aria-pressed', 'true')
      units.forEach(function (u) {
        u.classList.remove('vz-cur')
        ui.reachable(u, true)
      })
      list.classList.remove('is-open')
      controls()
      io = S.observe(units)
      try { trail.scrollIntoView({ block: 'start' }) } catch (e) {}
    }
    function gameOn(quiet) {
      if (io) { io.disconnect(); io = null }
      root.classList.add('trail-on', 'vz-on')
      modeBtn.setAttribute('aria-pressed', 'false')
      sqEls.forEach(function (li) { ui.reachable(li, false) })
      if (card) { card.sp.el.classList.add('vz-cur'); list.classList.add('is-open'); ui.reachable(card.sp.el, true) }
      if (!quiet) show(screen)
      try { stage.scrollIntoView({ block: 'start' }) } catch (e) {}
    }
    function toggleMode() {
      if (root.classList.contains('trail-on')) linearOn()
      else gameOn()
    }

    // ── start ──────────────────────────────────────────────────────────────
    root.classList.add('js', 'vz-on', 'trail-on')
    sqEls.forEach(function (li) { ui.reachable(li, false) })
    show('intro')
    var rt = null
    window.addEventListener('resize', function () {
      clearTimeout(rt)
      rt = setTimeout(function () {
        if (root.classList.contains('trail-on') && screen === 'play') layout()
        S.rebuildAll(card ? card.sp.el : root.classList.contains('trail-on') ? (screen === 'intro' ? intro : result) : trail)
      }, 120)
    })
    ui.afterFonts(function () { if (screen === 'play') layout() })

    S.trail = {
      engine: engine,
      config: cfg,
      state: function () { return state ? JSON.parse(JSON.stringify(state)) : null },
      roll: roll,
      start: function (opts) {
        if (opts && opts.players) count = Math.max(2, Math.min(4, Math.trunc(opts.players)))
        if (opts && (opts.mode === 'bots' || opts.mode === 'friends')) mode = opts.mode
        if (!root.classList.contains('trail-on')) gameOn(true)
        newGame()
      },
      summary: function () { return lastSummary }
    }
  }
})()
