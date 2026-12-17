/*
 * vizmaya mystery format, v1: the runtime behind mystery@1.js (which bundles
 * the story runtime above it). Pair with mystery@1.css.
 *
 * A mystery is a guessing game for one to four players on one device (alone,
 * friends passing it round, or against bots). Each card is one row of data,
 * written exactly as a duel's deck: a player, a driver, a country, a planet.
 * A card is drawn in secret and its clues come out one at a time, the
 * vaguest first: one of its numbers and where that number ranks in the deck,
 * then the next, then the lines the author wrote. Everyone guesses from the
 * line-up of every card, and the earlier the right guess, the more it scores.
 * Each player gets one guess a card. Nothing is invented: the clues are the
 * card's own numbers.
 *
 * Contract: <main class="stage"> holds <div class="mystery">, with
 *   .m-intro[data-unit]   the opening screen; a [data-start] button begins.
 *                         An optional <ol class="players"> names up to four
 *                         players (<li data-color="#hex">Name</li>, with an
 *                         <i>, <img> or <svg> inside as the player's face).
 *   <ul class="d-stats">  the stats every card has, as in a duel:
 *                         <li data-stat="key"><b>Label</b> what it is</li>,
 *                         data-low where the lower number ranks first.
 *   <ol class="cards">    of <li class="card" data-unit>, as in a duel: a
 *                         heading (the card's name), .c-kicker, .c-art, a
 *                         <dl class="c-stats"> of <dt>Label</dt>
 *                         <dd data-stat="key" data-value="5150">5,150 km</dd>,
 *                         a line on what the numbers say, and an optional
 *                         <ol class="c-clues"> of written clues, the vaguest
 *                         first; they come out after the numbers.
 *   .m-result[data-unit]  the last screen: the runtime fills .m-winner,
 *                         .m-standings and .m-recap, shows [data-when="win"],
 *                         [data-when="lose"], [data-when="draw"] or
 *                         [data-when="solo"], and adds Play again / Share.
 * On .mystery: data-rounds (cards a game, default 5), data-players (1 to 4,
 * the default count, 1), data-bot (how sharp the bots are, 0 to 1, 0.6),
 * data-title (the share text's title).
 *
 * The rules are a pure, seeded engine (below, first): a state and a move give
 * the next state and the events to show, so a game replays from its seed and
 * its moves. Every change goes through dispatch(), which fires 'mystery:move'
 * on .mystery: the seam for playing over a network later.
 *
 * Events on .mystery: 'mystery:move' ({ move, events }), 'mystery:complete'
 * ({ winner, tied, score, best, players }), the latter also posted to a
 * parent window as { type: 'vizmaya:mystery-complete', … }. Nothing is
 * stored. #seed=<n> fixes the draw.
 */
(function () {
  'use strict'

  // ── The rules: no DOM, no clock, no Math.random ─────────────────────────
  // src/mysterySim.ts mirrors this for the lint (src/mystery.test.ts holds
  // the two to the same games): change the rules in both.
  var engine = (function () {
    function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)) }
    function int(v, fallback) {
      var n = typeof v === 'number' ? v : parseInt(v, 10)
      return isFinite(n) ? Math.trunc(n) : fallback
    }
    function num(v) { return typeof v === 'number' && isFinite(v) ? v : null }
    // mulberry32: [next seed, a number in [0, 1)]
    function rand(seed) {
      var s = (seed + 0x6D2B79F5) | 0
      var t = Math.imul(s ^ (s >>> 15), 1 | s)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
      return [s, ((t ^ (t >>> 14)) >>> 0) / 4294967296]
    }
    // 1: a ranks ahead of b, -1: behind, 0: level (higher first, or lower with low)
    function cmp(low, a, b) {
      if (a === b) return 0
      return (a > b) !== low ? 1 : -1
    }
    /**
     * raw: { stats: [{ low }], cards: [[a number or null for each stat]],
     * clues: [how many written clues each card has], rounds, skill }.
     * `rank[c][s]`: 1 for the first card on that stat (level cards share a
     * rank), null where c has no number. `order[c]`: card c's clues, vaguest
     * first: stat indexes (the stat whose rank most other cards sit near
     * first), then -1, -2, … for its written clues in the page's order.
     * `spread`: how many places off a bot's memory of a rank can be.
     */
    function config(raw) {
      var stats = (raw.stats || []).map(function (s) { return { low: !!(s && s.low) } })
      var cards = (raw.cards || []).map(function (c) {
        return stats.map(function (s, i) { return num(c ? c[i] : null) })
      })
      var N = cards.length
      var written = cards.map(function (c, i) { return clamp(int(raw.clues ? raw.clues[i] : 0, 0), 0, 12) })
      var skill = typeof raw.skill === 'number' && isFinite(raw.skill) ? clamp(raw.skill, 0, 1) : 0.6
      var rank = cards.map(function (v) {
        return stats.map(function (s, i) {
          if (v[i] === null) return null
          var ahead = 0
          for (var k = 0; k < N; k++) if (cards[k][i] !== null && cmp(s.low, cards[k][i], v[i]) > 0) ahead++
          return ahead + 1
        })
      })
      var band = Math.max(1, Math.round(N / 8))
      var order = cards.map(function (v, c) {
        var list = []
        stats.forEach(function (s, i) {
          if (rank[c][i] === null) return
          var crowd = 0
          for (var k = 0; k < N; k++) if (k !== c && rank[k][i] !== null && Math.abs(rank[k][i] - rank[c][i]) <= band) crowd++
          list.push({ i: i, crowd: crowd })
        })
        list.sort(function (a, b) { return b.crowd - a.crowd || a.i - b.i })
        var seq = list.map(function (x) { return x.i })
        for (var w = 0; w < written[c]; w++) seq.push(-1 - w)
        return seq
      })
      return {
        stats: stats, cards: cards, written: written, rounds: clamp(int(raw.rounds, 0), 0, 50), skill: skill,
        rank: rank, order: order, spread: Math.round((1 - skill) * N / 3)
      }
    }
    /** Draw the game's cards (only cards with a clue can be drawn) and seat everyone. */
    function create(cfg, players, seed) {
      var n = clamp(int(players, 1), 1, 4), pool = [], rng = int(seed, 1) >>> 0, i
      for (i = 0; i < cfg.cards.length; i++) if (cfg.order[i].length) pool.push(i)
      for (i = pool.length - 1; i > 0; i--) {
        var r = rand(rng)
        rng = r[0]
        var j = Math.floor(r[1] * (i + 1)), t = pool[i]
        pool[i] = pool[j]
        pool[j] = t
      }
      var cap = Math.min(cfg.rounds || 5, pool.length), score = []
      for (i = 0; i < n; i++) score.push(0)
      return {
        n: n, rng: rng, cap: cap, round: 0, deck: pool.slice(0, cap), card: cap ? pool[0] : -1, shown: cap ? 1 : 0,
        starter: 0, turn: 0, acted: [], locked: [], out: [], score: score, solved: [], phase: cap ? 'guess' : 'over', winner: -1, tied: []
      }
    }
    function copy(s) {
      return {
        n: s.n, rng: s.rng, cap: s.cap, round: s.round, deck: s.deck.slice(), card: s.card, shown: s.shown,
        starter: s.starter, turn: s.turn, acted: s.acted.slice(), locked: s.locked.slice(), out: s.out.slice(),
        score: s.score.slice(), solved: s.solved.map(function (x) { return { p: x.p, c: x.c, at: x.at, of: x.of, points: x.points } }),
        phase: s.phase, winner: s.winner, tied: s.tied.slice()
      }
    }
    function total(cfg, c) { return cfg.order[c].length }
    /** The points a right guess scores now: a point for every clue still to come, and one. */
    function worth(cfg, s) { return s.card < 0 ? 0 : total(cfg, s.card) - s.shown + 1 }
    /**
     * The cards a bot can't rule out: on every number shown, within `spread`
     * places of the mystery card's rank (each written clue shown halves it).
     */
    function candidates(cfg, s) {
      var m = s.card, seq = cfg.order[m].slice(0, s.shown), shownStats = [], halve = 0, res = []
      seq.forEach(function (x) { if (x >= 0) shownStats.push(x); else halve++ })
      var spread = cfg.spread >> halve
      for (var c = 0; c < cfg.cards.length; c++) {
        if (s.out.indexOf(c) >= 0) continue
        var ok = true
        for (var k = 0; k < shownStats.length && ok; k++) {
          var i = shownStats[k], r = cfg.rank[c][i]
          if (r === null || Math.abs(r - cfg.rank[m][i]) > spread) ok = false
        }
        if (ok) res.push(c)
      }
      return res
    }
    function seatAfter(s, from) {
      for (var k = 1; k <= s.n; k++) {
        var q = (from + k) % s.n
        if (s.locked.indexOf(q) < 0 && s.acted.indexOf(q) < 0) return q
      }
      return -1
    }
    function endRound(cfg, s, ev) {
      s.round++
      if (s.round >= s.cap) {
        s.phase = 'over'
        if (s.n === 1) {
          s.winner = 0
          ev.push({ t: 'done', score: s.score[0] })
          return
        }
        var top = []
        for (var p = 0; p < s.n; p++) {
          var d = top.length ? s.score[p] - s.score[top[0]] : 1
          if (d > 0) top = [p]
          else if (d === 0) top.push(p)
        }
        if (top.length === 1) { s.winner = top[0]; ev.push({ t: 'win', p: top[0] }) } else { s.tied = top; ev.push({ t: 'draw', ps: top }) }
        return
      }
      s.card = s.deck[s.round]
      s.shown = 1
      s.acted = []
      s.locked = []
      s.out = []
      s.starter = (s.starter + 1) % s.n
      s.turn = s.starter
      ev.push({ t: 'next', round: s.round, p: s.turn })
    }
    /**
     * move: { type: 'guess', card } (a card's index), { type: 'pass' } (wait
     * for another clue), or { type: 'auto' } (a bot decides). Only the
     * player whose turn it is moves. Returns { state, events }; a move that
     * isn't legal now changes nothing. Events, in the order to show them:
     * guess { p, c, right } or pass { p, auto }; then solve { p, c, points,
     * at } or reveal { c } (nobody got it) and next { round, p } or the end,
     * win { p }, draw { ps } or done { score } (one player); or clue { n }
     * (the next clue is out) and turn { p }.
     */
    function apply(cfg, s0, move) {
      var s = copy(s0), ev = [], p = s.turn, guess = -1, auto = false
      if (!move || s.phase !== 'guess') return { state: s, events: ev }
      if (move.type === 'auto') {
        auto = true
        var cands = candidates(cfg, s)
        if (cands.length && (cands.length <= 2 || s.shown >= total(cfg, s.card))) {
          var r = rand(s.rng)
          s.rng = r[0]
          guess = cands[Math.floor(r[1] * cands.length)]
        }
      } else if (move.type === 'guess') {
        guess = int(move.card, -1)
        if (guess < 0 || guess >= cfg.cards.length || s.out.indexOf(guess) >= 0) return { state: s, events: [] }
      } else if (move.type !== 'pass') return { state: s, events: ev }

      if (guess >= 0) {
        var right = guess === s.card
        ev.push({ t: 'guess', p: p, c: guess, right: right })
        if (right) {
          var pts = worth(cfg, s)
          s.score[p] += pts
          s.solved.push({ p: p, c: s.card, at: s.shown, of: total(cfg, s.card), points: pts })
          ev.push({ t: 'solve', p: p, c: s.card, points: pts, at: s.shown })
          endRound(cfg, s, ev)
          return { state: s, events: ev }
        }
        s.out.push(guess)
        s.locked.push(p)
        if (s.locked.length >= s.n) {
          s.solved.push({ p: -1, c: s.card, at: s.shown, of: total(cfg, s.card), points: 0 })
          ev.push({ t: 'reveal', c: s.card })
          endRound(cfg, s, ev)
          return { state: s, events: ev }
        }
      } else {
        ev.push({ t: 'pass', p: p, auto: auto })
        s.acted.push(p)
      }
      var q = seatAfter(s, p)
      if (q < 0) {
        // everyone still in has had their say on this clue: the next one, or the answer
        if (s.shown >= total(cfg, s.card)) {
          s.solved.push({ p: -1, c: s.card, at: s.shown, of: total(cfg, s.card), points: 0 })
          ev.push({ t: 'reveal', c: s.card })
          endRound(cfg, s, ev)
          return { state: s, events: ev }
        }
        s.shown++
        s.acted = []
        ev.push({ t: 'clue', n: s.shown })
        q = seatAfter(s, (s.starter + s.n - 1) % s.n)
      }
      s.turn = q
      ev.push({ t: 'turn', p: q })
      return { state: s, events: ev }
    }
    /**
     * A whole game with every move made by the bot rule. Besides the
     * result: each card drawn, who got it and at which clue (`solved`), and
     * how many guesses were wrong (`wrong`).
     */
    function playOut(cfg, players, seed) {
      var s = create(cfg, players, seed), wrong = 0, moves = 0
      while (s.phase !== 'over' && moves < 2000) {
        var r = apply(cfg, s, { type: 'auto' })
        if (!r.events.length) break
        r.events.forEach(function (e) { if (e.t === 'guess' && !e.right) wrong++ })
        s = r.state
        moves++
      }
      return { score: s.score, winner: s.winner, tied: s.tied, solved: s.solved, wrong: wrong }
    }
    return { config: config, create: create, apply: apply, playOut: playOut, candidates: candidates, worth: worth, rand: rand, cmp: cmp }
  })()

  if (typeof window === 'undefined') {
    if (typeof module !== 'undefined' && module.exports) module.exports = engine
    return
  }
  var S = window.Story
  if (!S || !S.ui) return
  var ui = S.ui
  var SRC = document.currentScript && document.currentScript.src
  ui.boot('mystery', SRC, start)

  function start() {
    var doc = document
    var root = doc.documentElement
    var stage = doc.querySelector('.stage')
    var game = stage && stage.querySelector('.mystery')
    if (!game) { ui.warn('mystery: no <div class="mystery"> inside <main class="stage">; the page stays one column'); return }
    var list = game.querySelector('.cards')
    var cardEls = list ? [].filter.call(list.children, function (n) { return n.matches('li.card') }) : []
    if (!cardEls.length) { ui.warn('mystery: no <ol class="cards"> of <li class="card" data-unit>; the page stays one column'); return }

    ui.themeVars()
    ui.markAura()
    var reduced = S.reduced
    var title = game.getAttribute('data-title') || doc.title || 'this game'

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
    function ordinal(n) {
      var t = n % 100
      return n + (t >= 11 && t <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th')
    }
    function numberOf(node) {
      var a = node.getAttribute('data-value')
      if (a !== null) { var v = parseFloat(a); return isFinite(v) ? v : null }
      var m = /-?\d+(?:\.\d+)?/.exec(node.textContent.replace(/−/g, '-').replace(/[,\s   ]/g, ''))
      return m ? parseFloat(m[0]) : null
    }
    var GLYPH = {
      mystery: '<circle cx="12" cy="12" r="9"/><path d="M9.6 9.3a2.5 2.5 0 114 2c-.9.6-1.6 1.1-1.6 2.2M12 16.6v.4"/>',
      check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
      cross: '<path d="M6 6l12 12M18 6L6 18"/>',
      search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>'
    }
    function glyph(name) {
      return '<svg class="vz-i" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + (GLYPH[name] || '') + '</svg>'
    }

    // ── the deck, as written ───────────────────────────────────────────────
    var stats = [], statAt = {}, dtLabel = {}
    var legend = game.querySelector('.d-stats, .m-stats')
    ui.each(legend ? legend.querySelectorAll('[data-stat]') : [], function (li) {
      var key = (li.getAttribute('data-stat') || '').trim()
      if (!key || statAt[key] !== undefined) return
      statAt[key] = stats.length
      stats.push({ key: key, low: li.hasAttribute('data-low'), label: li.getAttribute('data-label') || textOf(li.querySelector('b, strong, dfn')), el: li })
    })
    var specs = cardEls.map(function (li, i) {
      var vals = {}, shown = {}
      ui.each(li.querySelectorAll('[data-stat]'), function (dd) {
        var key = (dd.getAttribute('data-stat') || '').trim()
        if (!key || vals[key] !== undefined) return
        vals[key] = numberOf(dd)
        shown[key] = textOf(dd)
        var dt = dd.previousElementSibling
        if (!dtLabel[key] && dt && dt.tagName === 'DT') dtLabel[key] = textOf(dt)
      })
      var clueList = li.querySelector('.c-clues')
      return {
        i: i, el: li, id: li.getAttribute('data-id') || String(i + 1), name: li.getAttribute('data-name') || headingOf(li) || 'Card ' + (i + 1),
        kicker: textOf(li.querySelector('.c-kicker')), art: li.querySelector('.c-art'), color: li.getAttribute('data-color') || '',
        vals: vals, shown: shown, clues: clueList ? [].filter.call(clueList.children, function (n) { return n.tagName === 'LI' }) : []
      }
    })
    if (!stats.length && specs[0]) {
      Object.keys(specs[0].vals).forEach(function (key) {
        statAt[key] = stats.length
        stats.push({ key: key, low: false, label: '', el: null })
      })
      if (stats.length) ui.warn('mystery: no <ul class="d-stats"> naming the stats; reading them from the first card, higher first')
    }
    stats.forEach(function (s) { if (!s.label) s.label = dtLabel[s.key] || s.key })
    var cfg = engine.config({
      stats: stats, rounds: attrNum(game, 'data-rounds'), skill: attrNum(game, 'data-bot'),
      clues: specs.map(function (sp) { return sp.clues.length }),
      cards: specs.map(function (sp) { return stats.map(function (s) { return sp.vals[s.key] === undefined ? null : sp.vals[s.key] }) })
    })
    var N = specs.length
    // a rank in words: "3rd highest of 20", "the lowest of 20", "joint 5th highest of 20"
    function rankWords(c, i) {
      var r = cfg.rank[c][i], s = stats[i], dir = s.low ? 'lowest' : 'highest'
      if (r === null) return ''
      var level = 0
      for (var k = 0; k < N; k++) if (k !== c && cfg.rank[k][i] === r) level++
      return (level ? 'joint ' : '') + (r === 1 && !level ? 'the ' : ordinal(r) + ' ') + dir + ' of ' + N
    }
    if (legend) {
      stats.forEach(function (s) {
        if (!s.el) return
        s.el.appendChild(el('span', 'm-dir', s.low ? 'Ranked lowest first' : 'Ranked highest first'))
      })
    }

    // ── the screens either side of the table ───────────────────────────────
    var intro = game.querySelector('.m-intro')
    if (!intro) {
      intro = el('section', 'm-intro')
      intro.setAttribute('data-unit', '')
      intro.appendChild(el('h1', '', title))
      game.insertBefore(intro, game.firstChild)
    }
    var startBtn = intro.querySelector('[data-start]')
    if (!startBtn) {
      startBtn = ui.button({ label: 'Draw the first card', cls: 'vz-primary' })
      startBtn.setAttribute('data-start', '')
      intro.appendChild(startBtn)
    }
    var kids = [].slice.call(intro.children)
    var sideFrom = kids.filter(function (c) { return c.matches('.d-stats, .m-stats, .players, .hero') })[0]
    if (sideFrom && sideFrom !== kids[0] && kids.indexOf(startBtn) < kids.indexOf(sideFrom)) {
      var introMain = el('div', 'm-intro-main')
      var introSide = el('div', 'm-intro-side')
      kids.forEach(function (c, i) { (i < kids.indexOf(sideFrom) ? introMain : introSide).appendChild(c) })
      intro.appendChild(introMain)
      intro.appendChild(introSide)
      intro.classList.add('m-intro-split')
    }
    var result = game.querySelector('.m-result')
    if (!result) {
      ui.warn('mystery: no <section class="m-result" data-unit>; a plain result screen is added')
      result = el('section', 'm-result')
      result.setAttribute('data-unit', '')
      result.setAttribute('data-no-narrate', '')
      result.appendChild(el('h2', '', 'The result'))
      game.appendChild(result)
    }
    var units = [intro].concat(cardEls, [result])

    var pEls = [].slice.call(game.querySelectorAll('.players > li')).slice(0, 4)
    var roster = [0, 1, 2, 3].map(function (i) {
      var li = pEls[i]
      var face = li ? li.querySelector('i, img, svg') : null
      var name = li ? li.getAttribute('data-name') || textOf(li) : ''
      return { name: name || 'Player ' + (i + 1), color: li ? li.getAttribute('data-color') : '', face: face }
    })

    var count = Math.max(1, Math.min(4, Math.trunc(attrNum(game, 'data-players') || 1)))
    var mode = 'bots'
    var setup = intro.querySelector('.m-setup')
    if (!setup) {
      setup = el('div', 'm-setup')
      startBtn.parentNode.insertBefore(setup, startBtn)
    }
    setup.classList.add('vz-only')
    var syncs = []
    function seg(label, options, get, set) {
      var field = el('div', 'm-field')
      var id = 'vz-mystery-' + label.toLowerCase().replace(/\W+/g, '-')
      var cap_ = el('span', 'm-field-label', label)
      cap_.id = id
      var group = el('div', 'm-seg')
      group.setAttribute('role', 'group')
      group.setAttribute('aria-labelledby', id)
      var btns = options.map(function (o) {
        var b = el('button', '', o[1])
        b.type = 'button'
        b.addEventListener('click', function () { set(o[0]); syncs.forEach(function (f) { f() }) })
        group.appendChild(b)
        return b
      })
      syncs.push(function () { btns.forEach(function (b, i) { b.setAttribute('aria-pressed', String(options[i][0] === get())) }) })
      field.appendChild(cap_)
      field.appendChild(group)
      setup.appendChild(field)
      return field
    }
    seg('Players', [[1, 'Just me'], [2, '2'], [3, '3'], [4, '4']], function () { return count }, function (v) { count = v })
    var againstField = seg('Against', [['bots', 'The computer'], ['friends', 'Friends, on this device']], function () { return mode }, function (v) { mode = v })
    syncs.push(function () { againstField.hidden = count === 1 })
    syncs.forEach(function (f) { f() })

    // ── the table: the mystery card and its clues, and the line-up ─────────
    var wrap = el('div', 'm-table-wrap vz-only')
    var table = el('div', 'm-table')
    wrap.appendChild(table)
    var caseEl = el('section', 'm-case')
    caseEl.setAttribute('aria-label', 'The mystery card')
    var slotEl = el('div', 'm-slot')
    var cluesHead = el('p', 'm-worth')
    var cluesEl = el('ol', 'm-clues')
    cluesEl.setAttribute('aria-label', 'Clues so far')
    caseEl.appendChild(slotEl)
    var caseBody = el('div', 'm-case-body')
    caseBody.appendChild(cluesHead)
    caseBody.appendChild(cluesEl)
    caseEl.appendChild(caseBody)
    var lineup = el('section', 'm-lineup')
    lineup.setAttribute('aria-label', 'The line-up: every card it could be')
    var lineupHead = el('p', 'm-lineup-head')
    var grid = el('ul', 'm-grid')
    lineup.appendChild(lineupHead)
    lineup.appendChild(grid)
    table.appendChild(caseEl)
    table.appendChild(lineup)
    game.insertBefore(wrap, list)

    var tiles = specs.map(function (sp) {
      var li = el('li')
      var b = el('button', 'm-suspect')
      b.type = 'button'
      b.setAttribute('data-card', sp.id)
      if (sp.color) b.style.setProperty('--c', sp.color)
      var art = el('span', 'm-suspect-art')
      art.setAttribute('aria-hidden', 'true')
      if (sp.art) art.appendChild(sp.art.cloneNode(true))
      else art.classList.add('is-bare')
      b.appendChild(art)
      b.appendChild(el('span', 'm-suspect-name', sp.name))
      b.addEventListener('click', function () { choose(sp.i) })
      li.appendChild(b)
      grid.appendChild(li)
      return b
    })

    var hudEl = el('div', 'vz-mystery-hud vz-only')
    var roundEl = el('p', 'm-round')
    var scoresEl = el('ol', 'm-scores')
    var quit = ui.button({ icon: 'prev', label: 'New game', aria: 'Leave this game and set up a new one', cls: 'm-quit', onClick: function () { toIntro() } })
    hudEl.appendChild(roundEl)
    hudEl.appendChild(scoresEl)
    hudEl.appendChild(quit)
    stage.insertBefore(hudEl, game)

    var navEl = el('nav', 'vz-controls vz-mystery-controls')
    navEl.setAttribute('aria-label', 'Game controls')
    var status = el('p', 'm-status vz-only')
    status.setAttribute('role', 'status')
    status.setAttribute('aria-live', 'polite')
    var passBtn = ui.button({ label: 'Another clue', cls: 'vz-only m-pass', onClick: function () { pass() } })
    var guessBtn = ui.button({ icon: 'next', label: 'Guess', cls: 'vz-only vz-primary m-guess', onClick: function () { guess() } })
    var nextBtn = ui.button({ icon: 'next', label: 'Next card', cls: 'vz-only vz-primary m-next', onClick: function () { advance() } })
    var modeBtn = ui.button({ icon: 'rows', label: 'Read the deck', cls: 'vz-mystery-mode', pressed: false, onClick: toggleMode })
    ;[status, passBtn, guessBtn, nextBtn, modeBtn].forEach(function (x) { navEl.appendChild(x) })
    if (game.nextSibling) stage.insertBefore(navEl, game.nextSibling)
    else stage.appendChild(navEl)
    function say(text) { status.textContent = text }

    // ── the game ───────────────────────────────────────────────────────────
    var hashSeed = ui.hashNumber('seed')
    var state = null, n = count, gen = 0, games = 0, busy = false, screen = 'intro'
    var waiting = false, ended = null, card = null, picked = -1, shownClues = 0, wrongBy = {}, cardNo = 1
    function isBot(p) { return n > 1 && mode === 'bots' && p > 0 }
    function label(p) { return n === 1 ? 'You' : roster[p].name }
    function who(p) { return n === 1 || (mode === 'bots' && p === 0) ? 'you' : roster[p].name }
    function Who(p) { var w = who(p); return w.charAt(0).toUpperCase() + w.slice(1) }
    function later(fn, ms) {
      var g = gen
      window.setTimeout(function () { if (g === gen) fn() }, ms)
    }
    function avatar(p) {
      var f = el('span', 'm-avatar')
      if (roster[p].face) f.appendChild(roster[p].face.cloneNode(true))
      else f.textContent = roster[p].name.charAt(0).toUpperCase() || String(p + 1)
      return f
    }
    function dot(p) {
      var d = el('span', 'm-dot')
      d.setAttribute('aria-hidden', 'true')
      d.appendChild(avatar(p))
      return d
    }

    function clueNode(c, k) {
      var x = cfg.order[c][k], li = el('li', 'm-clue')
      li.appendChild(el('span', 'm-clue-n', String(k + 1)))
      var body = el('span', 'm-clue-body')
      if (x >= 0) {
        var s = stats[x], sp = specs[c]
        li.classList.add('is-stat')
        body.appendChild(el('span', 'm-clue-label', s.label))
        body.appendChild(el('b', 'm-clue-val', sp.shown[s.key] || '–'))
        body.appendChild(el('span', 'm-clue-rank', rankWords(c, x)))
      } else {
        li.classList.add('is-text')
        var src = specs[c].clues[-1 - x]
        if (src) [].forEach.call(src.childNodes, function (ch) { body.appendChild(ch.cloneNode(true)) })
      }
      li.appendChild(body)
      return li
    }
    function makeBack() {
      var b = el('div', 'm-back')
      b.setAttribute('role', 'img')
      b.setAttribute('aria-label', 'The mystery card, face down')
      b.innerHTML = glyph('mystery')
      return b
    }
    function makeFace(sp) {
      var f = el('button', 'm-face')
      f.type = 'button'
      f.setAttribute('aria-label', sp.name + (sp.kicker ? ', ' + sp.kicker : '') + '. Read the card')
      if (sp.color) f.style.setProperty('--c', sp.color)
      var art = el('span', 'm-face-art')
      art.setAttribute('aria-hidden', 'true')
      if (sp.art) art.appendChild(sp.art.cloneNode(true))
      else art.classList.add('is-bare')
      f.appendChild(art)
      if (sp.kicker) f.appendChild(el('span', 'm-face-kicker', sp.kicker))
      f.appendChild(el('span', 'm-face-name', sp.name))
      f.addEventListener('click', function () { openCard(sp) })
      return f
    }
    function hud() {
      if (!state) return
      roundEl.textContent = 'Card ' + cardNo + ' of ' + state.cap
      scoresEl.innerHTML = ''
      for (var p = 0; p < n; p++) {
        var li = el('li', 'm-score')
        li.setAttribute('data-p', String(p + 1))
        if (roster[p].color) li.style.setProperty('--p', roster[p].color)
        if (n > 1) li.appendChild(dot(p))
        li.appendChild(el('span', 'm-score-name', n === 1 ? 'Score' : label(p)))
        li.appendChild(el('b', 'm-score-val', String(state.score[p])))
        var turn = !ended && !waiting && state.phase === 'guess' && state.turn === p && n > 1
        li.classList.toggle('is-turn', turn)
        li.classList.toggle('is-locked', !waiting && state.locked.indexOf(p) >= 0)
        li.setAttribute('aria-label', label(p) + ': ' + plural(state.score[p], 'point') + (turn ? ', to play' : ''))
        scoresEl.appendChild(li)
      }
    }
    // A new card is drawn: face down, its first clue out, the line-up open.
    function drawCard() {
      waiting = false
      cardNo = state.round + 1
      picked = -1
      wrongBy = {}
      slotEl.innerHTML = ''
      var back = makeBack()
      if (!reduced) back.classList.add('is-deal')
      slotEl.appendChild(back)
      cluesEl.innerHTML = ''
      shownClues = 0
      showClues()
      tiles.forEach(function (t) {
        t.classList.remove('is-out', 'is-picked', 'is-answer', 'is-wrong')
        var w = t.querySelector('.m-suspect-by')
        if (w) w.remove()
      })
      hud()
      idle()
    }
    function showClues() {
      while (shownClues < state.shown) {
        var li = clueNode(state.card, shownClues)
        if (!reduced && shownClues) li.classList.add('is-new')
        cluesEl.appendChild(li)
        shownClues++
      }
      var tot = cfg.order[state.card].length
      cluesHead.textContent = waiting ? '' : 'Clue ' + state.shown + ' of ' + tot + ' · a right guess now scores ' + plural(engine.worth(cfg, state), 'point')
    }
    function canAct() {
      return !!state && state.phase === 'guess' && !busy && !waiting && !card && screen === 'play' && !isBot(state.turn)
    }
    function idle() {
      controls()
      if (!state || state.phase !== 'guess' || busy || waiting) return
      var p = state.turn, round = state.round, shown = state.shown
      if (isBot(p)) {
        say(label(p) + ' is thinking…')
        later(function () {
          if (!busy && !waiting && !card && state && state.phase === 'guess' && state.turn === p && state.round === round && state.shown === shown) dispatch({ type: 'auto' })
        }, reduced ? 500 : 1100)
      } else {
        var last = state.shown >= cfg.order[state.card].length
        var lead = n === 1 ? '' : mode === 'bots' ? 'Your turn. ' : label(p) + '’s turn. '
        say(lead + (picked >= 0 ? 'Guess ' + specs[picked].name + '? ' : 'Pick a card from the line-up to guess it, ') +
          (last ? 'this is the last clue.' : 'or wait for another clue. One guess a card.'))
      }
    }
    function controls() {
      var act = canAct()
      var last = state && state.phase === 'guess' && state.shown >= cfg.order[state.card].length
      tiles.forEach(function (t, i) {
        var out = !!state && state.out.indexOf(i) >= 0
        t.disabled = !act || out
        t.classList.toggle('is-picked', act && picked === i)
        t.setAttribute('aria-pressed', String(act && picked === i))
      })
      grid.classList.toggle('is-live', act)
      lineupHead.textContent = screen !== 'play' || !state ? '' : waiting ? 'The line-up' : act ? 'Who is it? Pick a card to guess' : 'The line-up'
      var playing = screen === 'play' && !!state
      passBtn.hidden = !playing || waiting
      guessBtn.hidden = !playing || waiting
      nextBtn.hidden = !playing || !waiting
      passBtn.disabled = !act
      ui.setButton(passBtn, 'next', last ? 'Give up' : n === 1 ? 'Another clue' : 'Pass')
      passBtn.querySelector('.vz-i').remove()
      guessBtn.disabled = !act || picked < 0
      ui.setButton(guessBtn, 'next', picked >= 0 && act ? 'Guess ' + specs[picked].name : 'Guess')
      nextBtn.disabled = !waiting || !!card
      ui.setButton(nextBtn, 'next', ended ? 'See the result' : 'Next card')
      modeBtn.hidden = screen === 'play'
      ui.setButton(modeBtn, root.classList.contains('mystery-on') ? 'rows' : 'prev',
        !root.classList.contains('mystery-on') ? 'Back to the game' : 'Read the deck')
    }

    function dispatch(move) {
      if (!state || state.phase !== 'guess') return
      var r = engine.apply(cfg, state, move)
      if (!r.events.length) return
      var before = state
      state = r.state
      fire(game, 'mystery:move', { move: move, events: r.events })
      busy = true
      picked = -1
      controls()
      var i = 0
      ;(function next() {
        if (i >= r.events.length) {
          busy = false
          hud()
          if (waiting) {
            controls()
            if (root.classList.contains('mystery-on') && !card) { try { nextBtn.focus({ preventScroll: true }) } catch (e) {} }
          } else idle()
          return
        }
        var e = r.events[i++]
        SHOW[e.t](e, next, before)
      })()
    }
    function choose(i) {
      if (!canAct() || state.out.indexOf(i) >= 0) return
      picked = picked === i ? -1 : i
      controls()
      idle()
      if (picked >= 0) { try { guessBtn.focus({ preventScroll: true }) } catch (e) {} }
    }
    function guess() {
      if (!canAct() || picked < 0) return
      dispatch({ type: 'guess', card: picked })
    }
    function pass() {
      if (!canAct()) return
      dispatch({ type: 'pass' })
    }
    function advance() {
      if (!waiting || busy || card || !state) return
      if (ended) { waiting = false; finish(); return }
      drawCard()
    }
    function reveal(c, solver) {
      var sp = specs[c]
      slotEl.innerHTML = ''
      var f = makeFace(sp)
      if (!reduced) f.classList.add('is-flip')
      if (solver >= 0) f.classList.add('is-solved')
      slotEl.appendChild(f)
      // every clue it had, now that it's out
      while (shownClues < cfg.order[c].length) {
        var li = clueNode(c, shownClues)
        li.classList.add('is-unseen')
        cluesEl.appendChild(li)
        shownClues++
      }
      cluesHead.textContent = ''
      tiles[c].classList.add('is-answer')
      waiting = true
    }
    function mark(tile, p, right) {
      var by = el('span', 'm-suspect-by')
      by.appendChild(dot(p))
      by.setAttribute('aria-hidden', 'true')
      tile.appendChild(by)
      if (!right) tile.classList.add('is-out', 'is-wrong')
    }
    var SHOW = {
      guess: function (e, next) {
        var sp = specs[e.c]
        mark(tiles[e.c], e.p, e.right)
        if (!e.right) {
          wrongBy[e.p] = e.c
          say(Who(e.p) + ' guessed ' + sp.name + ': not it. ' + (n === 1 ? '' : (n > 1 && who(e.p) === 'you' ? 'You are' : who(e.p) + ' is') + ' out of guesses for this card.'))
          later(next, S.dur(isBot(e.p) ? 1100 : 700))
        } else next()
      },
      pass: function (e, next) {
        if (n > 1) say(Who(e.p) + (e.auto ? ' waits for another clue.' : ' passes.'))
        later(next, S.dur(isBot(e.p) ? 700 : 150))
      },
      clue: function (e, next) {
        showClues()
        later(next, S.dur(250))
      },
      turn: function (e, next) { hud(); next() },
      solve: function (e, next) {
        reveal(e.c, e.p)
        say((n === 1 ? 'Right: it’s ' : Who(e.p) + ' got it: ') + specs[e.c].name + ', on clue ' + e.at + '. ' + plural(e.points, 'point') + '.')
        next()
      },
      reveal: function (e, next) {
        reveal(e.c, -1)
        say((n === 1 ? 'Not this time: it was ' : 'Nobody got it: it was ') + specs[e.c].name + '.')
        next()
      },
      next: function (e, next) { next() },
      win: function (e, next) { ended = e; next() },
      draw: function (e, next) { ended = e; next() },
      done: function (e, next) { ended = e; next() }
    }

    // A card's own words, over the table (only once it's been revealed).
    var actBox = el('div', 'm-card-actions vz-only')
    function openCard(sp) {
      if (busy || card || screen !== 'play') return
      card = { sp: sp }
      var li = sp.el
      actBox.innerHTML = ''
      var b = ui.button({ label: 'Close', cls: 'vz-primary m-close' })
      b.addEventListener('click', function () { closeCard(); controls() })
      actBox.appendChild(b)
      li.appendChild(actBox)
      li.classList.add('vz-cur')
      list.classList.add('is-open')
      ui.reachable(li, true)
      li.scrollTop = 0
      S.enter(li)
      controls()
      try { b.focus({ preventScroll: true }) } catch (e) {}
    }
    function closeCard() {
      if (!card) return
      var li = card.sp.el
      li.classList.remove('vz-cur')
      list.classList.remove('is-open')
      ui.reachable(li, false)
      actBox.innerHTML = ''
      card = null
    }

    // ── the result ─────────────────────────────────────────────────────────
    function slot(cls, tag_) {
      var found = result.querySelector('.' + cls)
      if (found) return found
      var made = el(tag_ || 'div', cls)
      var h = result.querySelector('h1, h2, h3')
      var prev = cls === 'm-standings' ? result.querySelector('.m-winner') : cls === 'm-recap' ? result.querySelector('.m-standings') || result.querySelector('.m-winner') : null
      if (cls === 'm-actions') result.appendChild(made)
      else if (prev && prev.parentNode === result) result.insertBefore(made, prev.nextSibling)
      else if (h && h.parentNode === result) result.insertBefore(made, h.nextSibling)
      else result.insertBefore(made, result.firstChild)
      return made
    }
    var lastSummary = null
    function names(ps) {
      var l = ps.map(function (p) { return who(p) })
      var s = l.length > 1 ? l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1] : l[0] || ''
      return s.charAt(0).toUpperCase() + s.slice(1)
    }
    function summary() {
      var order = [], p, best = 0
      for (p = 0; p < n; p++) order.push(p)
      order.sort(function (x, y) { return state.score[y] - state.score[x] || x - y })
      state.solved.forEach(function (x) { best += x.of })
      return {
        winner: n === 1 ? -1 : state.winner, tied: state.tied.slice(), mode: n === 1 ? 'solo' : mode, best: best, cards: state.cap,
        players: order.map(function (q) {
          return { index: q, name: label(q), bot: isBot(q), points: state.score[q], solved: state.solved.filter(function (x) { return x.p === q }).length }
        }),
        rounds: state.solved.map(function (x) { return { id: specs[x.c].id, name: specs[x.c].name, by: x.p, at: x.at, of: x.of, points: x.points } })
      }
    }
    function finish() {
      var r = lastSummary = summary()
      var draw = n > 1 && state.winner < 0
      var when = n === 1 ? 'solo' : draw ? 'draw' : mode === 'bots' && state.winner !== 0 ? 'lose' : 'win'
      if (when === 'solo' && !result.querySelector('[data-when="solo"]')) when = r.players[0].points * 2 >= r.best ? 'win' : 'lose'
      if (draw && !result.querySelector('[data-when="draw"]')) when = mode === 'bots' && r.tied.indexOf(0) < 0 ? 'lose' : 'win'
      root.classList.add('mystery-done')
      var head = slot('m-winner', 'p')
      head.setAttribute('role', 'status')
      var top = r.players[0]
      head.textContent = n === 1
        ? 'You scored ' + top.points + ' of a possible ' + r.best + ', and named ' + top.solved + ' of ' + plural(r.cards, 'card') + '.'
        : draw
          ? names(r.tied) + ' finish level on ' + plural(state.score[r.tied[0]], 'point') + '.'
          : (who(state.winner) === 'you' ? 'You win' : label(state.winner) + ' wins') + ', with ' + plural(state.score[state.winner], 'point') + '.'
      ui.each(result.querySelectorAll('[data-when]'), function (b) { b.hidden = b.getAttribute('data-when') !== when })
      var board = slot('m-standings', 'ol')
      board.innerHTML = ''
      board.hidden = n === 1
      r.players.forEach(function (pl) {
        var li = el('li')
        if (roster[pl.index].color) li.style.setProperty('--p', roster[pl.index].color)
        li.setAttribute('data-p', String(pl.index + 1))
        li.appendChild(dot(pl.index))
        li.appendChild(el('span', 'm-st-name', pl.name + (mode === 'bots' && n > 1 ? (pl.bot ? ' (bot)' : ' (you)') : '')))
        li.appendChild(el('span', 'm-st-note', plural(pl.solved, 'card') + ' named'))
        li.appendChild(el('b', '', plural(pl.points, 'point')))
        board.appendChild(li)
      })
      var recap = slot('m-recap', 'ol')
      recap.innerHTML = ''
      r.rounds.forEach(function (x) {
        var li = el('li')
        li.appendChild(el('b', '', x.name))
        li.appendChild(el('span', '', x.by < 0 ? 'nobody got it' : who(x.by) + ', on clue ' + x.at + ' of ' + x.of + ' (' + plural(x.points, 'point') + ')'))
        recap.appendChild(li)
      })
      var actions = slot('m-actions')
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
      var detail = { title: title, winner: r.winner, tied: r.tied, mode: r.mode, score: top.points, best: r.best, cards: r.cards, players: r.players, rounds: r.rounds }
      fire(game, 'mystery:complete', detail)
      try {
        if (window.parent && window.parent !== window) {
          window.parent.postMessage({ type: 'vizmaya:mystery-complete', title: title, winner: r.winner, tied: r.tied, mode: r.mode, best: r.best, cards: r.cards, players: r.players }, '*')
        }
      } catch (e) {}
    }

    function shareText() {
      var r = lastSummary
      if (!r) return 'Play “' + title + '”.'
      var w = r.players[0]
      if (r.mode === 'solo') return 'I scored ' + w.points + ' of ' + r.best + ' on “' + title + '”, naming ' + w.solved + ' of ' + r.cards + ' cards.'
      if (r.winner < 0) return 'A draw on “' + title + '”, ' + plural(w.points, 'point') + ' each.'
      if (r.mode === 'bots') {
        var me = r.players.filter(function (pl) { return pl.index === 0 })[0] || { points: 0 }
        return w.index === 0 ? 'I won “' + title + '” with ' + plural(w.points, 'point') + '.' : w.name + ' beat me at “' + title + '”, ' + w.points + ' points to ' + me.points + '.'
      }
      return w.name + ' won “' + title + '” with ' + plural(w.points, 'point') + '.'
    }
    function shareUrl() {
      try { return location.origin && location.origin !== 'null' ? location.origin + location.pathname : location.href.split(/[?#]/)[0] } catch (e) { return '' }
    }
    function copyText(text, btn) {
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
            if (!err || err.name !== 'AbortError') copyText(text + ' ' + url, btn)
          })
          return
        }
      } catch (e) {}
      copyText(text + ' ' + url, btn)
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
      }
      controls()
    }
    function newGame() {
      gen++
      games++
      closeCard()
      n = count
      busy = false
      waiting = false
      ended = null
      lastSummary = null
      root.classList.remove('mystery-done')
      table.setAttribute('data-n', String(n))
      var seed = hashSeed !== null ? hashSeed + games - 1 : ((Date.now() & 0x7fffffff) ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0
      state = engine.create(cfg, n, seed)
      ui.each(result.querySelectorAll('[data-when]'), function (b) { b.hidden = false })
      show('play')
      if (state.phase !== 'guess') { say('The deck has no card with a clue to give.'); hud(); return }
      drawCard()
      try { wrap.scrollTop = 0 } catch (e) {}
    }
    function toIntro() {
      gen++
      closeCard()
      state = null
      busy = false
      waiting = false
      ended = null
      root.classList.remove('mystery-done')
      show('intro', true)
    }

    // ── input ──────────────────────────────────────────────────────────────
    stage.addEventListener('click', function (e) {
      var t = e.target.closest('[data-start], [data-retry], [data-share]')
      if (!t || !stage.contains(t)) return
      if (t.hasAttribute('data-share')) { share(t); return }
      if (!root.classList.contains('mystery-on')) gameOn(true)
      newGame()
    })
    ui.keys('mystery-on', function (e) {
      var onControl = e.target && e.target.closest && e.target.closest('button, a, summary')
      if (e.key === 'Escape' && card) { e.preventDefault(); closeCard(); controls(); return }
      if (e.key === 'Escape' && picked >= 0) { e.preventDefault(); picked = -1; controls(); idle(); return }
      if ((e.key === 'Enter' || e.key === ' ') && !onControl) {
        var go = card ? actBox.querySelector('.m-close') : screen === 'play' && waiting && !nextBtn.disabled ? nextBtn
          : screen === 'play' && !guessBtn.disabled ? guessBtn : screen === 'intro' ? startBtn : null
        if (go) { e.preventDefault(); go.click() }
      }
    })

    // ── the game, or the whole deck as one page ────────────────────────────
    var io = null
    function linearOn() {
      root.classList.remove('mystery-on', 'vz-on')
      modeBtn.setAttribute('aria-pressed', 'true')
      units.forEach(function (u) {
        u.classList.remove('vz-cur')
        ui.reachable(u, true)
      })
      list.classList.remove('is-open')
      controls()
      io = S.observe(units)
      try { game.scrollIntoView({ block: 'start' }) } catch (e) {}
    }
    function gameOn(quiet) {
      if (io) { io.disconnect(); io = null }
      root.classList.add('mystery-on', 'vz-on')
      modeBtn.setAttribute('aria-pressed', 'false')
      cardEls.forEach(function (li) { ui.reachable(li, false) })
      if (card) { card.sp.el.classList.add('vz-cur'); list.classList.add('is-open'); ui.reachable(card.sp.el, true) }
      if (!quiet) show(screen)
      try { stage.scrollIntoView({ block: 'start' }) } catch (e) {}
    }
    function toggleMode() {
      if (root.classList.contains('mystery-on')) linearOn()
      else gameOn()
    }

    // ── start ──────────────────────────────────────────────────────────────
    root.classList.add('js', 'vz-on', 'mystery-on')
    cardEls.forEach(function (li) { ui.reachable(li, false) })
    show('intro')
    var rt = null
    window.addEventListener('resize', function () {
      clearTimeout(rt)
      rt = setTimeout(function () {
        S.rebuildAll(card ? card.sp.el : root.classList.contains('mystery-on') ? (screen === 'intro' ? intro : result) : game)
      }, 120)
    })

    S.mystery = {
      engine: engine,
      config: cfg,
      stats: stats.map(function (s) { return { key: s.key, label: s.label, low: s.low } }),
      cards: specs.map(function (sp) { return { id: sp.id, name: sp.name } }),
      state: function () { return state ? JSON.parse(JSON.stringify(state)) : null },
      guess: function (c) {
        var i = typeof c === 'number' ? c : specs.map(function (sp) { return sp.id }).indexOf(c)
        if (i < 0 || !canAct()) return
        picked = i
        guess()
      },
      pass: pass,
      next: advance,
      start: function (opts) {
        if (opts && opts.players) count = Math.max(1, Math.min(4, Math.trunc(opts.players)))
        if (opts && (opts.mode === 'bots' || opts.mode === 'friends')) mode = opts.mode
        syncs.forEach(function (f) { f() })
        if (!root.classList.contains('mystery-on')) gameOn(true)
        newGame()
      },
      summary: function () { return lastSummary }
    }
  }
})()
