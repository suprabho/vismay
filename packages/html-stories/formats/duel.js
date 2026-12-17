/*
 * vizmaya duel format, v1: the runtime behind duel@1.js (which bundles the
 * story runtime above it). Pair with duel@1.css.
 *
 * A duel is a stat-card game for two to four players on one device (friends
 * passing it round, or one reader against bots). Each card is one row of
 * data: a player, a driver, a country, a ship. The deck is shuffled and
 * dealt; whoever has the call looks at their top card and names the stat they
 * think it wins on; every player's top card is turned over, and the best
 * number takes them all and calls next. Nothing is invented: the numbers on
 * the cards decide every round.
 *
 * Contract: <main class="stage"> holds <div class="duel">, with
 *   .d-intro[data-unit]   the opening screen; a [data-start] button begins.
 *                         An optional <ol class="players"> names up to four
 *                         players (<li data-color="#hex">Name</li>, with an
 *                         <i>, <img> or <svg> inside as the player's face).
 *   <ul class="d-stats">  (anywhere in .duel, usually on the intro) the stats
 *                         every card has, in the order a card lists them:
 *                         <li data-stat="key"><b>Label</b> what it is</li>.
 *                         data-low on one means the lower number wins.
 *   <ol class="cards">    of <li class="card" data-unit>: a heading (the
 *                         card's name), an optional .c-kicker (a line above
 *                         it) and .c-art (an icon, an emoji, an image), a
 *                         <dl class="c-stats"> of <dt>Label</dt>
 *                         <dd data-stat="key" data-value="5150">5,150 km</dd>
 *                         (data-value is the number compared, the text what
 *                         is shown), and a line or two on what the numbers
 *                         say. data-color is the card's own colour.
 *   .d-result[data-unit]  the last screen: the runtime fills .d-winner,
 *                         .d-standings and .d-recap, shows [data-when="win"],
 *                         [data-when="lose"] or [data-when="draw"], and adds
 *                         Play again / Share.
 * On .duel: data-rounds (the game ends after this many rounds and the most
 * cards wins, then the most rounds; default: enough for every card to be played about twice),
 * data-players (2 to 4, the default count), data-bot (how often a bot calls
 * its card's best stat, 0.75), data-title (the share text's title).
 *
 * The rules are a pure, seeded engine (below, first): a state and a move
 * give the next state and the events to show, so a game replays from its
 * seed and its moves. Every change goes through dispatch(), which fires
 * 'duel:move' on .duel: the seam for playing over a network later.
 *
 * Events on .duel: 'duel:move' ({ move, events }), 'duel:complete'
 * ({ winner, tied, rounds, players }), the latter also posted to a parent
 * window as { type: 'vizmaya:duel-complete', … }. Nothing is stored: the
 * site's sandbox has no storage, so a reload starts again. #seed=<n> fixes
 * the shuffle.
 */
(function () {
  'use strict'

  // ── The rules: no DOM, no clock, no Math.random ─────────────────────────
  // src/duelSim.ts mirrors this for the lint (src/duel.test.ts holds the
  // two to the same games): change the rules in both.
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
    // 1: a beats b, -1: b beats a, 0: level. A card with no number for the
    // stat loses to any card that has one.
    function cmp(low, a, b) {
      if (a === null || b === null) return a === b ? 0 : a === null ? -1 : 1
      if (a === b) return 0
      return (a > b) !== low ? 1 : -1
    }
    /**
     * raw: { stats: [{ low }], cards: [[a number or null for each stat]],
     * rounds, skill } as written on the page. `edge[c][s]` is the share of
     * the rest of the deck card c beats on stat s (a tie counts half): what
     * a bot goes by.
     */
    function config(raw) {
      var stats = (raw.stats || []).map(function (s) { return { low: !!(s && s.low) } })
      var cards = (raw.cards || []).map(function (c) {
        return stats.map(function (s, i) { return num(c ? c[i] : null) })
      })
      var skill = typeof raw.skill === 'number' && isFinite(raw.skill) ? clamp(raw.skill, 0, 1) : 0.75
      var edge = cards.map(function (v, c) {
        return stats.map(function (s, i) {
          var pts = 0
          for (var k = 0; k < cards.length; k++) {
            if (k === c) continue
            var r = cmp(s.low, v[i], cards[k][i])
            pts += r > 0 ? 2 : r === 0 ? 1 : 0
          }
          return cards.length > 1 ? pts / (2 * (cards.length - 1)) : 0
        })
      })
      return { stats: stats, cards: cards, rounds: clamp(int(raw.rounds, 0), 0, 200), skill: skill, edge: edge }
    }
    /**
     * Shuffle, and deal the same number to everyone (cards that don't divide
     * stay in the box as `left`). `cap` is the last round: the page's
     * data-rounds, or enough for every card to be played about twice (an odd
     * number, so two players can't finish level on cards).
     */
    function create(cfg, players, seed) {
      var n = clamp(int(players, 2), 2, 4), N = cfg.cards.length, deck = [], rng = int(seed, 1) >>> 0, i
      for (i = 0; i < N; i++) deck.push(i)
      for (i = N - 1; i > 0; i--) {
        var r = rand(rng)
        rng = r[0]
        var j = Math.floor(r[1] * (i + 1)), t = deck[i]
        deck[i] = deck[j]
        deck[j] = t
      }
      var per = Math.floor(N / n), hands = [], won = []
      for (i = 0; i < n; i++) { hands.push([]); won.push(0) }
      for (i = 0; i < per * n; i++) hands[i % n].push(deck[i])
      return {
        n: n, hands: hands, pot: [], left: deck.slice(per * n), lead: 0, phase: per && cfg.stats.length ? 'pick' : 'over',
        rng: rng, round: 0, cap: cfg.rounds || (clamp(2 * per, 8, 40) | 1), winner: -1, tied: [], won: won
      }
    }
    function copy(s) {
      return {
        n: s.n, hands: s.hands.map(function (h) { return h.slice() }), pot: s.pot.slice(), left: s.left.slice(), lead: s.lead, phase: s.phase,
        rng: s.rng, round: s.round, cap: s.cap, winner: s.winner, tied: s.tied.slice(), won: s.won.slice()
      }
    }
    /** The stat a bot calls for card c: its best `skill` of the time, else any. */
    function botStat(cfg, c, u) {
      var e = cfg.edge[c], best = 0, k = cfg.stats.length
      for (var i = 1; i < k; i++) if (e[i] > e[best]) best = i
      if (u < cfg.skill) return best
      return Math.min(k - 1, Math.floor(((u - cfg.skill) / (1 - cfg.skill || 1)) * k))
    }
    /**
     * move: { type: 'pick', stat } (the index of the stat the leader calls),
     * or { type: 'pick', auto: true } (a bot). Returns { state, events }; a
     * move that isn't legal now changes nothing. Events, in the order to show
     * them: call { p, stat, u }, show { stat, cards: [{ p, c, v }], best },
     * take { p, cards, pot } or tie { ps, pot }, out { p }, then
     * win { p, by: 'out' | 'count' } or draw { ps }, or turn { p, round }.
     */
    function apply(cfg, s0, move) {
      var s = copy(s0), ev = [], lead = s.lead, k = cfg.stats.length, p
      if (!move || move.type !== 'pick' || s.phase !== 'pick' || !s.hands[lead].length) return { state: s, events: ev }
      var stat, u = null
      if (move.auto) {
        var r = rand(s.rng)
        s.rng = r[0]
        u = r[1]
        stat = botStat(cfg, s.hands[lead][0], u)
      } else {
        stat = int(move.stat, -1)
        if (stat < 0 || stat >= k) return { state: s, events: ev }
      }
      ev.push({ t: 'call', p: lead, stat: stat, u: u })
      var low = cfg.stats[stat].low, played = [], best = []
      for (p = 0; p < s.n; p++) {
        if (!s.hands[p].length) continue
        var c = s.hands[p].shift()
        played.push({ p: p, c: c, v: cfg.cards[c][stat] })
      }
      played.forEach(function (x) {
        if (!best.length) { best = [x]; return }
        var d = cmp(low, x.v, best[0].v)
        if (d > 0) best = [x]
        else if (d === 0) best.push(x)
      })
      ev.push({ t: 'show', stat: stat, cards: played, best: best.map(function (x) { return x.p }) })
      s.round++
      if (best.length === 1) {
        // the winner's own card first, then the others' in seat order, then the pot
        var w = best[0].p, gain = [best[0].c]
        played.forEach(function (x) { if (x.p !== w) gain.push(x.c) })
        var fromPot = s.pot.length
        gain = gain.concat(s.pot)
        s.pot = []
        s.hands[w] = s.hands[w].concat(gain)
        s.won[w]++
        s.lead = w
        ev.push({ t: 'take', p: w, cards: gain, pot: fromPot })
      } else {
        played.forEach(function (x) { s.pot.push(x.c) })
        ev.push({ t: 'tie', ps: best.map(function (x) { return x.p }), pot: s.pot.length })
      }
      var alive = []
      for (p = 0; p < s.n; p++) if (s.hands[p].length) alive.push(p)
      played.forEach(function (x) { if (!s.hands[x.p].length) ev.push({ t: 'out', p: x.p }) })
      if (alive.length <= 1 || s.round >= s.cap) {
        // most cards; level on cards, most rounds won
        var top = []
        for (p = 0; p < s.n; p++) {
          var d2 = top.length ? s.hands[p].length - s.hands[top[0]].length || s.won[p] - s.won[top[0]] : 1
          if (d2 > 0) top = [p]
          else if (d2 === 0) top.push(p)
        }
        s.phase = 'over'
        if (top.length === 1) {
          s.winner = top[0]
          ev.push({ t: 'win', p: top[0], by: alive.length <= 1 ? 'out' : 'count' })
        } else {
          s.tied = top
          ev.push({ t: 'draw', ps: top })
        }
        return { state: s, events: ev }
      }
      // a caller left without cards by a level round passes the call on
      for (var guard = 0; !s.hands[s.lead].length && guard < 8; guard++) s.lead = (s.lead + 1) % s.n
      ev.push({ t: 'turn', p: s.lead, round: s.round + 1 })
      return { state: s, events: ev }
    }
    /**
     * A whole game with every call made by the bot rule. Besides the result:
     * how often each stat was called (`calls`), each card played and won a
     * round (`plays`, `wins`), and how many rounds were level (`ties`) or
     * went to whoever called (`ledWon`).
     */
    function playOut(cfg, players, seed) {
      var s = create(cfg, players, seed)
      var calls = cfg.stats.map(function () { return 0 })
      var plays = cfg.cards.map(function () { return 0 }), wins = cfg.cards.map(function () { return 0 })
      var ties = 0, ledWon = 0, knockout = false
      while (s.phase !== 'over') {
        var r = apply(cfg, s, { type: 'pick', auto: true })
        if (!r.events.length) break
        r.events.forEach(function (e) {
          if (e.t === 'call') calls[e.stat]++
          else if (e.t === 'show') e.cards.forEach(function (x) { plays[x.c]++ })
          else if (e.t === 'take') { wins[e.cards[0]]++; if (e.p === s.lead) ledWon++ }
          else if (e.t === 'tie') ties++
          else if (e.t === 'win') knockout = e.by === 'out'
        })
        s = r.state
      }
      return {
        rounds: s.round, winner: s.winner, tied: s.tied, counts: s.hands.map(function (h) { return h.length }),
        knockout: knockout, ties: ties, ledWon: ledWon, calls: calls, plays: plays, wins: wins
      }
    }
    return { config: config, create: create, apply: apply, playOut: playOut, rand: rand, cmp: cmp }
  })()

  if (typeof window === 'undefined') {
    if (typeof module !== 'undefined' && module.exports) module.exports = engine
    return
  }
  var S = window.Story
  if (!S || !S.ui) return
  var ui = S.ui
  var SRC = document.currentScript && document.currentScript.src
  ui.boot('duel', SRC, start)

  function start() {
    var doc = document
    var root = doc.documentElement
    var stage = doc.querySelector('.stage')
    var duel = stage && stage.querySelector('.duel')
    if (!duel) { ui.warn('duel: no <div class="duel"> inside <main class="stage">; the page stays one column'); return }
    var list = duel.querySelector('.cards')
    var cardEls = list ? [].filter.call(list.children, function (n) { return n.matches('li.card') }) : []
    if (!cardEls.length) { ui.warn('duel: no <ol class="cards"> of <li class="card" data-unit>; the page stays one column'); return }

    ui.themeVars()
    ui.markAura()
    var reduced = S.reduced
    var title = duel.getAttribute('data-title') || doc.title || 'this game'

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
    // The number a stat compares: its data-value, else the first number in its text.
    function numberOf(node) {
      var a = node.getAttribute('data-value')
      if (a !== null) { var v = parseFloat(a); return isFinite(v) ? v : null }
      var m = /-?\d+(?:\.\d+)?/.exec(node.textContent.replace(/−/g, '-').replace(/[,\s   ]/g, ''))
      return m ? parseFloat(m[0]) : null
    }
    var GLYPH = {
      high: '<path d="M12 19V5M6 11l6-6 6 6"/>',
      low: '<path d="M12 5v14M6 13l6 6 6-6"/>',
      cards: '<rect x="7" y="3" width="12" height="16" rx="2"/><path d="M4.5 7.5v11A2.5 2.5 0 007 21h8"/>',
      crown: '<path d="M4 18h16M5 15l-1.5-8 5 3.5L12 5l3.5 5.5 5-3.5L19 15z"/>',
      read: '<path d="M12 6.5C10 5 7 4.5 4 5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V5c-3-.5-6 0-8 1.5zM12 6.5V19"/>'
    }
    function glyph(name) {
      return '<svg class="vz-i" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + (GLYPH[name] || '') + '</svg>'
    }

    // ── the deck, as written ───────────────────────────────────────────────
    var stats = [], statAt = {}, dtLabel = {}
    var legend = duel.querySelector('.d-stats')
    ui.each(legend ? legend.querySelectorAll('[data-stat]') : [], function (li) {
      var key = (li.getAttribute('data-stat') || '').trim()
      if (!key || statAt[key] !== undefined) return
      statAt[key] = stats.length
      stats.push({ key: key, low: li.hasAttribute('data-low'), label: li.getAttribute('data-label') || textOf(li.querySelector('b, strong, dfn')), el: li })
    })
    var specs = cardEls.map(function (li, i) {
      var vals = {}, shown = {}, cells = {}
      ui.each(li.querySelectorAll('[data-stat]'), function (dd) {
        var key = (dd.getAttribute('data-stat') || '').trim()
        if (!key || vals[key] !== undefined) return
        vals[key] = numberOf(dd)
        shown[key] = textOf(dd)
        cells[key] = dd
        var dt = dd.previousElementSibling
        if (!dtLabel[key] && dt && dt.tagName === 'DT') dtLabel[key] = textOf(dt)
      })
      return {
        i: i, el: li, id: li.getAttribute('data-id') || String(i + 1), name: li.getAttribute('data-name') || headingOf(li) || 'Card ' + (i + 1),
        kicker: textOf(li.querySelector('.c-kicker')), art: li.querySelector('.c-art'), color: li.getAttribute('data-color') || '',
        vals: vals, shown: shown, cells: cells
      }
    })
    // No legend: the first card's stats, the higher number winning each.
    if (!stats.length) {
      ui.warn('duel: no <ul class="d-stats"> naming the stats; reading them from the first card, higher wins')
      Object.keys(specs[0].vals).forEach(function (key) {
        statAt[key] = stats.length
        stats.push({ key: key, low: false, label: '', el: null })
      })
    }
    if (!stats.length) { ui.warn('duel: the cards have no <dd data-stat="…">; the page stays one column'); return }
    stats.forEach(function (s) { if (!s.label) s.label = dtLabel[s.key] || s.key })
    var cfg = engine.config({
      stats: stats, rounds: attrNum(duel, 'data-rounds'), skill: attrNum(duel, 'data-bot'),
      cards: specs.map(function (sp) { return stats.map(function (s) { return sp.vals[s.key] === undefined ? null : sp.vals[s.key] }) })
    })
    var N = specs.length, K = stats.length
    // rank[c][s]: 1 for the best card in the deck on that stat (level cards share a rank)
    var rank = cfg.cards.map(function (v) {
      return stats.map(function (s, i) {
        var ahead = 0
        cfg.cards.forEach(function (o) { if (engine.cmp(s.low, o[i], v[i]) > 0) ahead++ })
        return ahead + 1
      })
    })
    function wins(s) { return s.low ? 'Lower wins' : 'Higher wins' }

    // The legend says which way each stat runs; each written card, where it ranks.
    stats.forEach(function (s) {
      if (!s.el) return
      var chip = el('span', 'd-dir')
      chip.innerHTML = glyph(s.low ? 'low' : 'high') + '<span></span>'
      chip.lastChild.textContent = wins(s)
      s.el.appendChild(chip)
    })
    var actBox = el('div', 'd-card-actions vz-only')
    specs.forEach(function (sp) {
      if (sp.color) sp.el.style.setProperty('--c', sp.color)
      stats.forEach(function (s, i) {
        var dd = sp.cells[s.key]
        if (!dd || cfg.cards[sp.i][i] === null) return
        var r = el('small', 'd-rank', ordinal(rank[sp.i][i]) + ' of ' + N)
        r.setAttribute('data-no-narrate', '')
        dd.appendChild(doc.createTextNode(' '))
        dd.appendChild(r)
      })
    })

    // ── the screens either side of the table ───────────────────────────────
    var intro = duel.querySelector('.d-intro')
    if (!intro) {
      intro = el('section', 'd-intro')
      intro.setAttribute('data-unit', '')
      intro.appendChild(el('h1', '', title))
      duel.insertBefore(intro, duel.firstChild)
    }
    var startBtn = intro.querySelector('[data-start]')
    if (!startBtn) {
      startBtn = ui.button({ label: 'Deal', cls: 'vz-primary' })
      startBtn.setAttribute('data-start', '')
      intro.appendChild(startBtn)
    }
    // Wide screens lay the intro out in two columns (duel.css): the pitch and
    // the deal on the left; the stats, the players and the art on the right.
    // The first .d-stats, .players or .hero and everything after it go right,
    // so the order is the page's own, and narrow screens see no change.
    var kids = [].slice.call(intro.children)
    var sideFrom = kids.filter(function (c) { return c.matches('.d-stats, .players, .hero') })[0]
    if (sideFrom && sideFrom !== kids[0] && kids.indexOf(startBtn) < kids.indexOf(sideFrom)) {
      var introMain = el('div', 'd-intro-main')
      var introSide = el('div', 'd-intro-side')
      kids.forEach(function (c, i) { (i < kids.indexOf(sideFrom) ? introMain : introSide).appendChild(c) })
      intro.appendChild(introMain)
      intro.appendChild(introSide)
      intro.classList.add('d-intro-split')
    }
    var result = duel.querySelector('.d-result')
    if (!result) {
      ui.warn('duel: no <section class="d-result" data-unit>; a plain result screen is added')
      result = el('section', 'd-result')
      result.setAttribute('data-unit', '')
      result.setAttribute('data-no-narrate', '')
      result.appendChild(el('h2', '', 'The result'))
      duel.appendChild(result)
    }
    var units = [intro].concat(cardEls, [result])

    // The players: up to four, named and coloured by the page.
    var pEls = [].slice.call(duel.querySelectorAll('.players > li')).slice(0, 4)
    var roster = [0, 1, 2, 3].map(function (i) {
      var li = pEls[i]
      var face = li ? li.querySelector('i, img, svg') : null
      var name = li ? li.getAttribute('data-name') || textOf(li) : ''
      return { name: name || 'Player ' + (i + 1), color: li ? li.getAttribute('data-color') : '', face: face }
    })

    // How many play, and against whom.
    var count = Math.max(2, Math.min(4, Math.trunc(attrNum(duel, 'data-players') || 2)))
    var mode = 'bots'
    var setup = intro.querySelector('.d-setup')
    if (!setup) {
      setup = el('div', 'd-setup')
      startBtn.parentNode.insertBefore(setup, startBtn)
    }
    setup.classList.add('vz-only')
    function seg(label, options, get, set) {
      var field = el('div', 'd-field')
      var id = 'vz-duel-' + label.toLowerCase().replace(/\W+/g, '-')
      var cap_ = el('span', 'd-field-label', label)
      cap_.id = id
      var group = el('div', 'd-seg')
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

    // ── the table ──────────────────────────────────────────────────────────
    var wrap = el('div', 'd-table-wrap vz-only')
    var table = el('div', 'd-table')
    table.setAttribute('role', 'group')
    table.setAttribute('aria-label', 'The table')
    wrap.appendChild(table)
    duel.insertBefore(wrap, list)

    var hudEl = el('div', 'vz-duel-hud vz-only')
    var roundEl = el('p', 'd-round')
    var potEl = el('p', 'd-pot')
    var quit = ui.button({ icon: 'prev', label: 'New game', aria: 'Leave this game and set up a new one', cls: 'd-quit', onClick: function () { toIntro() } })
    hudEl.appendChild(roundEl)
    hudEl.appendChild(potEl)
    hudEl.appendChild(quit)
    stage.insertBefore(hudEl, duel)

    var navEl = el('nav', 'vz-controls vz-duel-controls')
    navEl.setAttribute('aria-label', 'Game controls')
    var status = el('p', 'd-status vz-only')
    status.setAttribute('role', 'status')
    status.setAttribute('aria-live', 'polite')
    var nextBtn = ui.button({ icon: 'next', label: 'Next round', cls: 'vz-only vz-primary d-next', onClick: function () { advance() } })
    var modeBtn = ui.button({ icon: 'rows', label: 'Read the deck', cls: 'vz-duel-mode', pressed: false, onClick: toggleMode })
    ;[status, nextBtn, modeBtn].forEach(function (x) { navEl.appendChild(x) })
    if (duel.nextSibling) stage.insertBefore(navEl, duel.nextSibling)
    else stage.appendChild(navEl)
    function say(text) { status.textContent = text }

    // ── the game ───────────────────────────────────────────────────────────
    var hashSeed = ui.hashNumber('seed')
    var state = null, n = count, gen = 0, games = 0, busy = false, screen = 'intro'
    // waiting: a round is on the table until Next; ended: the event that closed the game
    var waiting = false, ended = null, card = null
    var seats = [], tally = null, roundShown = 1, leadShown = 0, dealt = 0
    function isBot(p) { return mode === 'bots' && p > 0 }
    function label(p) { return roster[p].name }
    function tag(p) { return mode === 'bots' ? (p ? 'bot' : 'you') : '' }
    // Timers belong to one game: a new game drops the old one's.
    function later(fn, ms) {
      var g = gen
      window.setTimeout(function () { if (g === gen) fn() }, ms)
    }

    function avatar(p) {
      var f = el('span', 'd-avatar')
      if (roster[p].face) f.appendChild(roster[p].face.cloneNode(true))
      else f.textContent = label(p).charAt(0).toUpperCase() || String(p + 1)
      return f
    }
    function dot(p) {
      var d = el('span', 'd-dot')
      d.setAttribute('aria-hidden', 'true')
      d.appendChild(avatar(p))
      return d
    }
    function makeSeats() {
      table.innerHTML = ''
      table.setAttribute('data-n', String(n))
      table.style.setProperty('--n', String(n))
      seats = []
      for (var p = 0; p < n; p++) {
        var seat = el('section', 'd-seat')
        seat.setAttribute('data-p', String(p + 1))
        if (roster[p].color) seat.style.setProperty('--p', roster[p].color)
        var head = el('header', 'd-seat-head')
        head.appendChild(dot(p))
        head.appendChild(el('span', 'd-seat-name', label(p)))
        if (tag(p)) head.appendChild(el('span', 'd-seat-tag', tag(p)))
        var calls = el('span', 'd-seat-calls', 'calls')
        head.appendChild(calls)
        var held = el('b', 'd-seat-count')
        held.innerHTML = glyph('cards') + '<span></span>'
        head.appendChild(held)
        var slot = el('div', 'd-slot')
        seat.appendChild(head)
        seat.appendChild(slot)
        table.appendChild(seat)
        seats.push({ el: seat, head: head, slot: slot, count: held.lastChild, held: held, face: null, spec: null, up: false, shownCount: -1 })
      }
    }
    // A card on the table: its picture and name (a button that opens the
    // written card), then a row a stat, which the leader presses to call it.
    function makeFace(sp) {
      var f = el('article', 'd-face')
      f.setAttribute('data-card', sp.id)
      if (sp.color) f.style.setProperty('--c', sp.color)
      var top = el('button', 'd-face-top')
      top.type = 'button'
      top.setAttribute('aria-label', sp.name + (sp.kicker ? ', ' + sp.kicker : '') + '. Read the card')
      var art = el('span', 'd-face-art')
      art.setAttribute('aria-hidden', 'true')
      if (sp.art) art.appendChild(sp.art.cloneNode(true))
      else art.classList.add('is-bare')
      top.appendChild(art)
      if (sp.kicker) top.appendChild(el('span', 'd-face-kicker', sp.kicker))
      top.appendChild(el('span', 'd-face-name', sp.name))
      top.addEventListener('click', function () { peek(sp) })
      f.appendChild(top)
      var rows = el('ol', 'd-rows')
      var btns = stats.map(function (s, i) {
        var li = el('li')
        var b = el('button', 'd-row')
        b.type = 'button'
        b.disabled = true
        b.setAttribute('data-stat', s.key)
        var lab = el('span', 'd-row-label')
        lab.innerHTML = glyph(s.low ? 'low' : 'high') + '<span></span>'
        lab.lastChild.textContent = s.label
        var val = el('span', 'd-row-val', sp.shown[s.key] || '–')
        b.appendChild(lab)
        b.appendChild(val)
        b.setAttribute('aria-label', s.label + ': ' + (sp.shown[s.key] || 'no figure') + '. ' + wins(s))
        b.addEventListener('click', function () { pick(i) })
        li.appendChild(b)
        rows.appendChild(li)
        return b
      })
      f.appendChild(rows)
      return { el: f, rows: btns }
    }
    function makeBack(p) {
      var b = el('div', 'd-back')
      b.setAttribute('role', 'img')
      b.setAttribute('aria-label', label(p) + '’s card, face down')
      b.innerHTML = glyph('cards')
      return b
    }
    function put(p, sp, up, how) {
      var seat = seats[p]
      seat.slot.innerHTML = ''
      seat.spec = sp
      seat.up = up
      seat.face = null
      var node
      if (!sp) node = el('p', 'd-empty', 'Out of cards')
      else if (up) { seat.face = makeFace(sp); node = seat.face.el } else node = makeBack(p)
      if (how && !reduced) node.classList.add(how)
      seat.slot.appendChild(node)
    }
    function hud() {
      if (!state) return
      roundEl.textContent = 'Round ' + Math.min(roundShown, state.cap) + ' of ' + state.cap
      potEl.textContent = state.pot.length ? 'In the pot: ' + plural(state.pot.length, 'card') : ''
      seats.forEach(function (seat, p) {
        var held = state.hands[p].length
        var lead = !ended && leadShown === p
        seat.el.classList.toggle('is-lead', lead)
        seat.el.classList.toggle('is-out', !held)
        if (seat.shownCount !== held) {
          if (seat.shownCount >= 0 && held > seat.shownCount && !reduced) {
            seat.held.classList.remove('is-bump')
            void seat.held.offsetWidth
            seat.held.classList.add('is-bump')
          }
          seat.shownCount = held
          seat.count.textContent = String(held)
        }
        seat.head.setAttribute('aria-label', label(p) + (tag(p) ? ', ' + tag(p) : '') + ': ' + plural(held, 'card') + (lead ? ', to call' : ''))
      })
    }

    // A round begins: everyone's top card goes down, and whoever has to
    // choose sees theirs (against the computer, the reader always sees theirs).
    function deal() {
      waiting = false
      roundShown = state.round + 1
      leadShown = state.lead
      for (var p = 0; p < n; p++) {
        var top = state.hands[p].length ? specs[state.hands[p][0]] : null
        put(p, top, !!top && (mode === 'bots' ? p === 0 : p === state.lead), 'is-deal')
      }
      hud()
      idle()
    }
    function canPick() {
      return !!state && state.phase === 'pick' && !busy && !waiting && !card && screen === 'play' && !isBot(state.lead)
    }
    function idle() {
      controls()
      if (!state || state.phase !== 'pick' || busy || waiting) return
      var p = state.lead, round = state.round
      if (isBot(p)) {
        say(label(p) + ' is choosing a stat…')
        // still this bot's call when the pause is over (a card read meanwhile calls idle() again)
        later(function () { if (!busy && !waiting && !card && state && state.phase === 'pick' && state.lead === p && state.round === round) dispatch({ type: 'pick', auto: true }) }, reduced ? 500 : 1100)
      } else {
        say(mode === 'bots' ? 'Your call: pick the stat you think your card wins on.' : label(p) + ' to call: pick the stat you think this card wins on.')
        var face = seats[p].face
        if (face && screen === 'play' && root.classList.contains('duel-on') && !card) { try { face.rows[0].focus({ preventScroll: true }) } catch (e) {} }
      }
    }
    function controls() {
      var pickable = canPick()
      seats.forEach(function (seat, p) {
        if (!seat.face) return
        var mine = pickable && p === state.lead
        seat.face.el.classList.toggle('is-pick', mine)
        seat.face.rows.forEach(function (b) { b.disabled = !mine })
      })
      nextBtn.hidden = screen !== 'play'
      nextBtn.disabled = !waiting || !!card
      ui.setButton(nextBtn, 'next', ended ? 'See the result' : 'Next round')
      modeBtn.hidden = screen === 'play'
      ui.setButton(modeBtn, root.classList.contains('duel-on') ? 'rows' : 'prev',
        !root.classList.contains('duel-on') ? 'Back to the game' : 'Read the deck')
    }

    // Every change to the game goes through here: the engine decides, the
    // events are shown in order, and 'duel:move' tells anyone listening.
    function dispatch(move) {
      if (!state || state.phase !== 'pick') return
      var r = engine.apply(cfg, state, move)
      if (!r.events.length) return
      state = r.state
      fire(duel, 'duel:move', { move: move, events: r.events })
      busy = true
      controls()
      var i = 0
      ;(function next() {
        if (i >= r.events.length) {
          busy = false
          waiting = true
          hud()
          controls()
          if (root.classList.contains('duel-on') && !card) { try { nextBtn.focus({ preventScroll: true }) } catch (e) {} }
          return
        }
        var e = r.events[i++]
        SHOW[e.t](e, next)
      })()
    }
    function pick(i) {
      if (!canPick()) return
      dispatch({ type: 'pick', stat: i })
    }
    function advance() {
      if (!waiting || busy || card || !state) return
      if (ended) { waiting = false; finish(); return }
      deal()
    }
    function mark(stat, cls) {
      seats.forEach(function (seat) {
        if (seat.face) seat.face.rows[stat].classList.add(cls)
      })
    }
    var round = null
    var SHOW = {
      call: function (e, next) {
        tally.calls[e.stat]++
        round = { stat: e.stat, p: e.p }
        mark(e.stat, 'is-called')
        say(label(e.p) + ' calls ' + stats[e.stat].label + ' (' + wins(stats[e.stat]).toLowerCase() + ').')
        later(next, S.dur(isBot(e.p) ? 800 : 300))
      },
      show: function (e, next) {
        round.cards = e.cards
        round.best = e.best
        e.cards.forEach(function (x) {
          var seat = seats[x.p]
          if (!seat.up) put(x.p, specs[x.c], true, 'is-flip')
          var row = seat.face.rows[e.stat]
          row.classList.add('is-called')
          var won = e.best.indexOf(x.p) >= 0
          seat.face.el.classList.add(won ? (e.best.length === 1 ? 'is-win' : 'is-tie') : 'is-lose')
          if (x.v !== null) {
            var r = el('span', 'd-row-rank', ordinal(rank[x.c][e.stat]) + ' of ' + N)
            row.appendChild(r)
          }
        })
        later(next, S.dur(520))
      },
      take: function (e, next) {
        tally.cardWins[e.cards[0]]++
        var s = stats[round.stat], mine = specs[e.cards[0]]
        var others = round.cards.filter(function (x) { return x.p !== e.p })
        var beaten = others.length === 1
          ? ' beats ' + specs[others[0].c].name + '’s ' + (specs[others[0].c].shown[s.key] || 'blank')
          : ' is the best ' + s.label + ' on the table'
        say(label(e.p) + ' takes the round: ' + mine.name + '’s ' + (mine.shown[s.key] || '–') + beaten + '.' +
          (e.pot ? ' The ' + plural(e.pot, 'card') + ' in the pot ' + (e.pot === 1 ? 'goes' : 'go') + ' too.' : ''))
        hud()
        next()
      },
      tie: function (e, next) {
        var s = stats[round.stat], first = round.cards.filter(function (x) { return x.p === e.ps[0] })[0]
        say('Level on ' + s.label + ' at ' + (specs[first.c].shown[s.key] || 'no figure') + ': the cards wait in the pot (' + e.pot + ') for whoever wins the next round.')
        hud()
        next()
      },
      out: function (e, next) {
        status.textContent += ' ' + label(e.p) + ' is out of cards.'
        next()
      },
      win: function (e, next) { ended = e; next() },
      draw: function (e, next) { ended = e; next() },
      turn: function (e, next) { next() }
    }

    // A card's own words, over the table.
    function openCard(sp) {
      closeCard()
      var li = sp.el
      card = { sp: sp }
      actBox.innerHTML = ''
      var b = ui.button({ label: 'Close', cls: 'vz-primary d-close' })
      b.addEventListener('click', function () { closeCard(); idle() })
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
    // Any card that is face up can be read.
    function peek(sp) {
      if (busy || card || screen !== 'play') return
      openCard(sp)
    }

    // ── the result ─────────────────────────────────────────────────────────
    function slot(cls, tag_) {
      var found = result.querySelector('.' + cls)
      if (found) return found
      var made = el(tag_ || 'div', cls)
      var h = result.querySelector('h1, h2, h3')
      var prev = cls === 'd-standings' ? result.querySelector('.d-winner') : cls === 'd-recap' ? result.querySelector('.d-standings') : null
      if (cls === 'd-actions') result.appendChild(made)
      else if (prev && prev.parentNode === result) result.insertBefore(made, prev.nextSibling)
      else if (h && h.parentNode === result) result.insertBefore(made, h.nextSibling)
      else result.insertBefore(made, result.firstChild)
      return made
    }
    function summary() {
      var order = [], p
      for (p = 0; p < n; p++) order.push(p)
      order.sort(function (x, y) { return state.hands[y].length - state.hands[x].length || state.won[y] - state.won[x] || x - y })
      var topStat = 0, topCard = 0, i
      for (i = 1; i < K; i++) if (tally.calls[i] > tally.calls[topStat]) topStat = i
      for (i = 1; i < N; i++) if (tally.cardWins[i] > tally.cardWins[topCard]) topCard = i
      return {
        winner: state.winner, tied: state.tied.slice(), rounds: state.round, mode: mode, cards: dealt,
        players: order.map(function (q) { return { index: q, name: label(q), bot: isBot(q), cards: state.hands[q].length, won: state.won[q] } }),
        stat: tally.calls[topStat] ? { key: stats[topStat].key, label: stats[topStat].label, calls: tally.calls[topStat] } : null,
        card: tally.cardWins[topCard] ? { id: specs[topCard].id, name: specs[topCard].name, wins: tally.cardWins[topCard] } : null
      }
    }
    var lastSummary = null
    function names(ps) {
      var list_ = ps.map(function (p) { return mode === 'bots' && p === 0 ? 'you' : label(p) })
      var s = list_.length > 1 ? list_.slice(0, -1).join(', ') + ' and ' + list_[list_.length - 1] : list_[0] || ''
      return s.charAt(0).toUpperCase() + s.slice(1)
    }
    function finish() {
      var r = lastSummary = summary()
      var w = r.winner, draw = w < 0
      var when = draw ? 'draw' : mode === 'bots' && w !== 0 ? 'lose' : 'win'
      if (draw && !result.querySelector('[data-when="draw"]')) when = mode === 'bots' && r.tied.indexOf(0) < 0 ? 'lose' : 'win'
      root.classList.add('duel-done')
      var head = slot('d-winner', 'p')
      head.setAttribute('role', 'status')
      var held = draw ? 0 : state.hands[w].length
      head.textContent = draw
        ? names(r.tied) + ' finish level on ' + plural(r.tied.length ? state.hands[r.tied[0]].length : 0, 'card') + ' each.'
        : mode === 'bots' && w === 0
          ? 'You win, with ' + (held >= dealt ? 'every card' : held + ' of the ' + dealt + ' cards') + '.'
          : label(w) + ' wins, with ' + (held >= dealt ? 'every card' : held + ' of the ' + dealt + ' cards') + '.'
      ui.each(result.querySelectorAll('[data-when]'), function (b) { b.hidden = b.getAttribute('data-when') !== when })
      var board = slot('d-standings', 'ol')
      board.innerHTML = ''
      r.players.forEach(function (pl) {
        var li = el('li')
        if (roster[pl.index].color) li.style.setProperty('--p', roster[pl.index].color)
        li.setAttribute('data-p', String(pl.index + 1))
        li.appendChild(dot(pl.index))
        li.appendChild(el('span', 'd-st-name', pl.name + (tag(pl.index) ? ' (' + tag(pl.index) + ')' : '')))
        li.appendChild(el('span', 'd-st-note', plural(pl.won, 'round') + ' won'))
        li.appendChild(el('b', '', plural(pl.cards, 'card')))
        board.appendChild(li)
      })
      slot('d-recap', 'p').textContent = plural(r.rounds, 'round') + ' played.' +
        (r.stat ? ' Called most: ' + r.stat.label + ', in ' + r.stat.calls + '.' : '') +
        (r.card ? ' The card that won most: ' + r.card.name + ', ' + plural(r.card.wins, 'round') + '.' : '')
      var actions = slot('d-actions')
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
      var detail = { title: title, winner: r.winner, tied: r.tied, rounds: r.rounds, mode: r.mode, cards: r.cards, players: r.players, stat: r.stat, card: r.card }
      fire(duel, 'duel:complete', detail)
      try {
        if (window.parent && window.parent !== window) {
          window.parent.postMessage({ type: 'vizmaya:duel-complete', title: title, winner: r.winner, tied: r.tied, rounds: r.rounds, mode: r.mode, cards: r.cards, players: r.players }, '*')
        }
      } catch (e) {}
    }

    function shareText() {
      var r = lastSummary
      if (!r) return 'Play “' + title + '”.'
      var w = r.players[0]
      if (r.winner < 0) return 'A draw on “' + title + '”: ' + plural(w.cards, 'card') + ' each after ' + plural(r.rounds, 'round') + '.'
      if (r.mode === 'bots') {
        return w.index === 0
          ? 'I won “' + title + '” with ' + w.cards + ' of ' + r.cards + ' cards.'
          : w.name + ' beat me at “' + title + '”, ' + w.cards + ' cards to ' + (r.players.filter(function (pl) { return pl.index === 0 })[0] || { cards: 0 }).cards + '.'
      }
      return w.name + ' won “' + title + '” with ' + w.cards + ' of ' + r.cards + ' cards.'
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
      round = null
      lastSummary = null
      root.classList.remove('duel-done')
      var seed = hashSeed !== null ? hashSeed + games - 1 : ((Date.now() & 0x7fffffff) ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0
      state = engine.create(cfg, n, seed)
      dealt = N - state.left.length
      tally = { calls: stats.map(function () { return 0 }), cardWins: specs.map(function () { return 0 }) }
      ui.each(result.querySelectorAll('[data-when]'), function (b) { b.hidden = false })
      makeSeats()
      show('play')
      if (state.phase !== 'pick') { say('There are not enough cards to deal ' + n + ' hands.'); hud(); return }
      deal()
      if (state.left.length) status.textContent += ' (' + plural(state.left.length, 'card') + ' stay' + (state.left.length === 1 ? 's' : '') + ' in the box, so everyone starts with ' + state.hands[0].length + '.)'
    }
    function toIntro() {
      gen++
      closeCard()
      state = null
      busy = false
      waiting = false
      ended = null
      root.classList.remove('duel-done')
      show('intro', true)
    }

    // ── input ──────────────────────────────────────────────────────────────
    stage.addEventListener('click', function (e) {
      var t = e.target.closest('[data-start], [data-retry], [data-share]')
      if (!t || !stage.contains(t)) return
      if (t.hasAttribute('data-share')) { share(t); return }
      if (!root.classList.contains('duel-on')) gameOn(true)
      newGame()
    })
    ui.keys('duel-on', function (e) {
      var onControl = e.target && e.target.closest && e.target.closest('button, a, summary')
      if (e.key === 'Escape' && card) { e.preventDefault(); closeCard(); idle(); return }
      if (!card && canPick() && /^[1-9]$/.test(e.key) && +e.key <= K) { e.preventDefault(); pick(+e.key - 1); return }
      if ((e.key === 'Enter' || e.key === ' ') && !onControl) {
        var go = card ? actBox.querySelector('.d-close') : screen === 'play' && !nextBtn.disabled ? nextBtn : screen === 'intro' ? startBtn : null
        if (go) { e.preventDefault(); go.click() }
      }
    })

    // ── the game, or the whole deck as one page ────────────────────────────
    var io = null
    function linearOn() {
      root.classList.remove('duel-on', 'vz-on')
      modeBtn.setAttribute('aria-pressed', 'true')
      units.forEach(function (u) {
        u.classList.remove('vz-cur')
        ui.reachable(u, true)
      })
      list.classList.remove('is-open')
      controls()
      io = S.observe(units)
      try { duel.scrollIntoView({ block: 'start' }) } catch (e) {}
    }
    function gameOn(quiet) {
      if (io) { io.disconnect(); io = null }
      root.classList.add('duel-on', 'vz-on')
      modeBtn.setAttribute('aria-pressed', 'false')
      cardEls.forEach(function (li) { ui.reachable(li, false) })
      if (card) { card.sp.el.classList.add('vz-cur'); list.classList.add('is-open'); ui.reachable(card.sp.el, true) }
      if (!quiet) show(screen)
      try { stage.scrollIntoView({ block: 'start' }) } catch (e) {}
    }
    function toggleMode() {
      if (root.classList.contains('duel-on')) linearOn()
      else gameOn()
    }

    // ── start ──────────────────────────────────────────────────────────────
    root.classList.add('js', 'vz-on', 'duel-on')
    cardEls.forEach(function (li) { ui.reachable(li, false) })
    show('intro')
    var rt = null
    window.addEventListener('resize', function () {
      clearTimeout(rt)
      rt = setTimeout(function () {
        S.rebuildAll(card ? card.sp.el : root.classList.contains('duel-on') ? (screen === 'intro' ? intro : result) : duel)
      }, 120)
    })

    S.duel = {
      engine: engine,
      config: cfg,
      stats: stats.map(function (s) { return { key: s.key, label: s.label, low: s.low } }),
      cards: specs.map(function (sp) { return { id: sp.id, name: sp.name } }),
      state: function () { return state ? JSON.parse(JSON.stringify(state)) : null },
      pick: function (stat) {
        var i = typeof stat === 'number' ? stat : statAt[stat]
        if (i !== undefined) pick(i)
      },
      next: advance,
      start: function (opts) {
        if (opts && opts.players) count = Math.max(2, Math.min(4, Math.trunc(opts.players)))
        if (opts && (opts.mode === 'bots' || opts.mode === 'friends')) mode = opts.mode
        if (!root.classList.contains('duel-on')) gameOn(true)
        newGame()
      },
      summary: function () { return lastSummary }
    }
  }
})()
