/*
 * vizmaya quiz format, v1: the runtime behind quiz@1.js (which bundles the
 * story runtime above it). Pair with quiz@1.css.
 *
 * Contract: <main class="stage"> holds <div class="quiz">, whose [data-unit]
 * children are the screens in order:
 *   .q-intro     the opening screen; a [data-start] button begins the quiz
 *   .question    one question: a prompt, then either
 *                  <ol class="options"> of <li> (the right ones data-correct;
 *                  several right ones, or data-multi, make it "choose all"), or
 *                  <div class="estimate" data-answer data-min data-max> (a
 *                  slider; data-by, data-from, data-tolerance, data-prefix, data-suffix)
 *                and a .explain shown once it is answered
 *   .q-result    the last screen: the runtime fills .q-score, shows the one
 *                .band[data-min] the score reaches, and adds a per-topic
 *                breakdown (questions carry data-topic), a review list and
 *                the Play again / Share / Review buttons
 *   anything else is a plain screen between questions.
 * One screen shows at a time. A question must be answered to move on; the
 * answer is marked, its explanation revealed (Story.enter() plays the charts
 * and count-ups inside it then) and the score updated. Nothing is stored: the
 * site's sandbox has no storage, so a reload starts the quiz again.
 *
 * Scoring: a question is worth data-points (default 1). One right answer:
 * all or nothing. Choose-all: (right picks − wrong picks) / right answers,
 * never below zero. Estimate: full marks within data-tolerance of the answer,
 * half within twice that.
 *
 * Events: 'quiz:answer' on the question ({ index, earned, points, correct })
 * and 'quiz:complete' on .quiz ({ score, max, percent, band, topics,
 * answers }); the latter is also posted to a parent window as
 * { type: 'vizmaya:quiz-complete', … } for pages that embed the story.
 *
 * Optional: data-title on .quiz (the share text's title; default: the
 * document title), data-shuffle on .quiz or an .options list (shuffle the
 * options each play), [data-retry] and [data-share] buttons of the page's own.
 */
(function () {
  'use strict'
  var S = window.Story
  if (!S || !S.ui) return
  var ui = S.ui
  var SRC = document.currentScript && document.currentScript.src
  ui.boot('quiz', SRC, start)

  function start() {
    var doc = document
    var root = doc.documentElement
    var stage = doc.querySelector('.stage')
    var quiz = stage && stage.querySelector('.quiz')
    if (!quiz) { ui.warn('quiz: no <div class="quiz"> inside <main class="stage">; the page stays one column'); return }
    var units = [].filter.call(quiz.children, function (el) { return el.matches('[data-unit]') })
    var qEls = units.filter(function (u) { return u.matches('.question') })
    if (!qEls.length) { ui.warn('quiz: .quiz has no <section class="question" data-unit>'); return }
    var result = units.filter(function (u) { return u.matches('.q-result') })[0]
    if (!result) {
      ui.warn('quiz: no <section class="q-result" data-unit>; a plain score screen is added')
      result = el('section', 'q-result')
      result.setAttribute('data-unit', '')
      result.setAttribute('data-no-narrate', '')
      result.appendChild(el('h2', '', 'Your score'))
      quiz.appendChild(result)
      units.push(result)
    }
    var resultAt = units.indexOf(result)

    ui.themeVars()
    ui.markAura()
    var reduced = S.reduced
    var title = quiz.getAttribute('data-title') || doc.title || 'this quiz'
    var cur = 0, done = false, streak = 0

    function el(tag, cls, text) {
      var n = doc.createElement(tag)
      if (cls) n.className = cls
      if (text != null) n.textContent = text
      return n
    }
    function num(v) {
      try { return v.toLocaleString('en-US', { maximumFractionDigits: 2 }) } catch (e) { return String(v) }
    }
    function pts(v) { return num(Math.round(v * 10) / 10) }
    function attrNum(node, name, fallback) {
      var v = parseFloat(node.getAttribute(name))
      return isFinite(v) ? v : fallback
    }
    function fire(node, type, detail) {
      try { node.dispatchEvent(new CustomEvent(type, { bubbles: true, detail: detail })) } catch (e) {}
    }
    function headingOf(node) {
      var h = node.querySelector('h1, h2, h3, h4')
      return h ? h.textContent.replace(/\s+/g, ' ').trim() : ''
    }

    // ── questions ──────────────────────────────────────────────────────────
    var LETTERS = 'ABCDEFGHIJ'
    var questions = qEls.map(function (qel, qi) {
      var q = { el: qel, index: qi, points: Math.max(0, attrNum(qel, 'data-points', 1)), answered: false, earned: 0, topic: qel.getAttribute('data-topic') || '' }
      q.explain = qel.querySelector('.explain')
      q.verdict = el('p', 'q-verdict')
      q.verdict.setAttribute('role', 'status')
      q.verdict.hidden = true
      var est = qel.querySelector('.estimate[data-answer]')
      var list = qel.querySelector('.options')
      if (est) setupEstimate(q, est)
      else if (list) setupChoice(q, list)
      else { q.kind = 'none'; q.points = 0; ui.warn('quiz: question ' + (qi + 1) + ' has no <ol class="options"> and no .estimate; it can\'t be answered') }
      if (q.explain) q.explain.parentNode.insertBefore(q.verdict, q.explain)
      else qel.appendChild(q.verdict)
      return q
    })
    var max = questions.reduce(function (a, q) { return a + q.points }, 0)

    function setupChoice(q, list) {
      q.kind = 'choice'
      q.list = list
      q.opts = [].filter.call(list.children, function (li) { return li.tagName === 'LI' }).map(function (li) {
        var btn = el('button', 'q-opt')
        btn.type = 'button'
        var key = el('span', 'q-key')
        key.setAttribute('aria-hidden', 'true')
        var body = el('span', 'q-opt-body')
        while (li.firstChild) body.appendChild(li.firstChild)
        btn.appendChild(key)
        btn.appendChild(body)
        li.appendChild(btn)
        var o = { li: li, btn: btn, key: key, correct: li.hasAttribute('data-correct'), picked: false }
        btn.addEventListener('click', function () { pick(q, o) })
        return o
      })
      var right = q.opts.filter(function (o) { return o.correct }).length
      if (!right) { q.points = 0; ui.warn('quiz: question ' + (q.index + 1) + ' has no option marked data-correct; it scores nothing') }
      q.multi = q.el.hasAttribute('data-multi') || right > 1
      q.shuffle = list.hasAttribute('data-shuffle') || quiz.hasAttribute('data-shuffle')
      if (q.multi) {
        list.setAttribute('aria-label', 'Choose every answer that applies')
        var hint = el('p', 'q-hint', 'Choose every answer that applies.')
        list.parentNode.insertBefore(hint, list)
        q.check = ui.button({ label: 'Check answer', cls: 'vz-primary q-check', onClick: function () { grade(q) } })
        q.check.disabled = true
        list.parentNode.insertBefore(q.check, list.nextSibling)
      }
      letter(q)
    }
    function letter(q) {
      q.opts.forEach(function (o, i) {
        o.key.textContent = LETTERS.charAt(i) || String(i + 1)
        if (q.multi) o.btn.setAttribute('aria-pressed', String(o.picked))
      })
    }
    function shuffle(q) {
      if (!q.shuffle) return
      for (var i = q.opts.length - 1; i > 0; i--) {
        var j = Math.floor(Math.random() * (i + 1))
        var t = q.opts[i]
        q.opts[i] = q.opts[j]
        q.opts[j] = t
      }
      q.opts.forEach(function (o) { q.list.appendChild(o.li) })
      letter(q)
    }
    function pick(q, o) {
      if (q.answered) return
      if (!q.multi) {
        o.picked = true
        grade(q)
        return
      }
      o.picked = !o.picked
      o.li.classList.toggle('is-picked', o.picked)
      o.btn.setAttribute('aria-pressed', String(o.picked))
      q.check.disabled = !q.opts.some(function (x) { return x.picked })
    }

    function setupEstimate(q, box) {
      q.kind = 'estimate'
      q.box = box
      var answer = attrNum(box, 'data-answer', 0)
      var lo = attrNum(box, 'data-min', 0)
      var hi = attrNum(box, 'data-max', Math.max(100, answer * 2))
      if (hi <= lo) hi = lo + 1
      var by = attrNum(box, 'data-by', (hi - lo) / 100)
      q.est = { answer: answer, lo: lo, hi: hi, tol: Math.abs(attrNum(box, 'data-tolerance', (hi - lo) * 0.05)), pre: box.getAttribute('data-prefix') || '', suf: box.getAttribute('data-suffix') || '' }
      // What the page wrote inside is the answer in words: kept for the one-column view.
      var truth = el('div', 'q-est-truth')
      while (box.firstChild) truth.appendChild(box.firstChild)
      var id = 'vz-est-' + q.index
      var out = el('output', 'q-est-value')
      out.setAttribute('for', id)
      var range = el('input', 'q-est-range')
      range.type = 'range'
      range.id = id
      range.min = String(lo)
      range.max = String(hi)
      range.step = String(by)
      range.value = String(attrNum(box, 'data-from', lo + (hi - lo) / 2))
      range.setAttribute('aria-label', headingOf(q.el) || 'Your estimate')
      var ends = el('div', 'q-est-ends')
      ends.setAttribute('aria-hidden', 'true')
      ends.appendChild(el('span', '', fmt(q, lo)))
      ends.appendChild(el('span', '', fmt(q, hi)))
      var scale = el('div', 'q-est-scale')
      scale.setAttribute('aria-hidden', 'true')
      scale.hidden = true
      var lock = ui.button({ label: 'Lock it in', cls: 'vz-primary q-check', onClick: function () { grade(q) } })
      var ui_ = el('div', 'q-est-ui')
      ;[out, range, scale, ends, lock].forEach(function (n) { ui_.appendChild(n) })
      box.appendChild(ui_)
      box.appendChild(truth)
      q.range = range
      q.out = out
      q.scale = scale
      q.check = lock
      function sync() {
        out.textContent = fmt(q, +range.value)
        range.setAttribute('aria-valuetext', fmt(q, +range.value))
      }
      range.addEventListener('input', sync)
      q.syncEst = sync
      sync()
    }
    function fmt(q, v) { return q.est.pre + num(v) + (q.est.suf ? ' ' + q.est.suf : '') }
    function pct(q, v) { return Math.max(0, Math.min(100, (v - q.est.lo) / (q.est.hi - q.est.lo) * 100)) }

    // ── grading ────────────────────────────────────────────────────────────
    function grade(q) {
      if (q.answered || q.kind === 'none') return
      var frac = 0, said = ''
      if (q.kind === 'choice') {
        var right = 0, hits = 0, misses = 0
        q.opts.forEach(function (o) {
          if (o.correct) right++
          if (o.picked && o.correct) hits++
          if (o.picked && !o.correct) misses++
        })
        if (!right) frac = 0
        else if (q.multi) frac = Math.max(0, (hits - misses) / right)
        else frac = hits ? 1 : 0
        q.opts.forEach(function (o) {
          o.btn.disabled = true
          o.li.classList.toggle('is-picked', o.picked)
          o.li.classList.toggle('is-right', o.correct)
          o.li.classList.toggle('is-wrong', o.picked && !o.correct)
          o.li.classList.toggle('is-missed', o.correct && !o.picked)
          // a mark as well as a colour
          if (o.correct) o.key.textContent = '✓'
          else if (o.picked) o.key.textContent = '✕'
        })
        said = q.opts.filter(function (o) { return o.correct }).map(function (o) { return o.li.querySelector('.q-opt-body').textContent.replace(/\s+/g, ' ').trim() }).join('; ')
      } else {
        var guess = +q.range.value
        var d = Math.abs(guess - q.est.answer)
        // a hair of slack so a slider step that lands on the edge still counts
        var tol = q.est.tol + 1e-9
        frac = d <= tol ? 1 : d <= tol * 2 ? 0.5 : 0
        q.range.disabled = true
        q.guess = guess
        var a = pct(q, q.est.answer - q.est.tol), b = pct(q, q.est.answer + q.est.tol)
        q.scale.innerHTML = ''
        var band = el('i', 'q-est-tol')
        band.style.left = a + '%'
        band.style.width = Math.max(0.5, b - a) + '%'
        var you = el('i', 'q-est-you')
        you.style.left = pct(q, guess) + '%'
        var it = el('i', 'q-est-it')
        it.style.left = pct(q, q.est.answer) + '%'
        ;[band, you, it].forEach(function (n) { q.scale.appendChild(n) })
        q.scale.hidden = false
        q.out.textContent = 'You said ' + fmt(q, guess) + '. It is ' + fmt(q, q.est.answer) + '.'
        said = fmt(q, q.est.answer)
      }
      if (q.check) q.check.hidden = true
      q.answered = true
      q.frac = frac
      q.earned = frac * q.points
      q.state = frac >= 1 ? 'right' : frac > 0 ? 'partial' : 'wrong'
      streak = q.state === 'right' ? streak + 1 : 0
      q.el.classList.add('is-answered', 'is-' + q.state)
      var gained = q.points ? ' (+' + pts(q.earned) + ')' : ''
      q.verdict.textContent =
        q.state === 'right'
          ? 'Correct' + gained
          : q.state === 'partial'
            ? (q.kind === 'estimate' ? 'Close' : 'Partly right') + gained
            : q.kind === 'estimate' ? 'Not close enough' : 'Not quite. The answer: ' + said
      q.verdict.hidden = false
      reveal(q)
      hud()
      nav()
      fire(q.el, 'quiz:answer', { index: q.index, earned: q.earned, points: q.points, correct: q.state === 'right' })
      if (cur === units.indexOf(q.el)) {
        var target = q.explain || q.verdict
        try { target.scrollIntoView({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' }) } catch (e) {}
        try { nextBtn.focus({ preventScroll: true }) } catch (e) {}
      }
    }

    // A hidden explanation's count-ups wait for the answer: Story.enter()
    // counts every [data-count] in the unit, so they are set aside until then.
    function hold(q) {
      if (!q.explain || q.answered) return
      ui.each(q.explain.querySelectorAll('[data-count]'), function (n) {
        n.setAttribute('data-vz-count', n.getAttribute('data-count'))
        n.removeAttribute('data-count')
      })
    }
    function reveal(q) {
      if (!q.explain) return
      ui.each(q.explain.querySelectorAll('[data-vz-count]'), function (n) {
        n.setAttribute('data-count', n.getAttribute('data-vz-count'))
        n.removeAttribute('data-vz-count')
      })
      S.enter(q.explain)
    }

    // ── chrome ─────────────────────────────────────────────────────────────
    var hudEl = el('div', 'vz-quiz-hud vz-only')
    var pips = el('ol', 'vz-pips')
    pips.setAttribute('aria-hidden', 'true')
    var pipEls = questions.map(function () {
      var li = el('li')
      pips.appendChild(li)
      return li
    })
    var scoreEl = el('span', 'vz-quiz-score')
    var streakEl = el('span', 'vz-quiz-streak')
    streakEl.hidden = true
    hudEl.appendChild(pips)
    hudEl.appendChild(streakEl)
    hudEl.appendChild(scoreEl)
    stage.insertBefore(hudEl, quiz)

    var navEl = el('nav', 'vz-controls')
    navEl.setAttribute('aria-label', 'Quiz controls')
    var prevBtn = ui.button({ icon: 'prev', aria: 'Previous', cls: 'vz-only', onClick: function () { go(cur - 1) } })
    var where = el('span', 'vz-where vz-only')
    where.setAttribute('aria-live', 'polite')
    var nextBtn = ui.button({ label: 'Next', cls: 'vz-only vz-primary vz-quiz-next', onClick: function () { go(cur + 1) } })
    var modeBtn = ui.button({ icon: 'rows', label: 'Review every answer', cls: 'vz-quiz-mode', pressed: false, onClick: toggleMode })
    modeBtn.hidden = true
    ;[prevBtn, where, nextBtn, modeBtn].forEach(function (n) { navEl.appendChild(n) })
    if (quiz.nextSibling) stage.insertBefore(navEl, quiz.nextSibling)
    else stage.appendChild(navEl)

    function score() { return questions.reduce(function (a, q) { return a + q.earned }, 0) }
    function hud() {
      var answered = 0
      questions.forEach(function (q, i) {
        if (q.answered) answered++
        pipEls[i].className = (q.answered ? 'is-' + q.state : '') + (units[cur] === q.el ? ' is-cur' : '')
      })
      scoreEl.textContent = 'Score ' + pts(score()) + (answered ? ' / ' + pts(questions.reduce(function (a, q) { return a + (q.answered ? q.points : 0) }, 0)) : '')
      streakEl.hidden = streak < 2
      streakEl.textContent = streak + ' in a row'
    }
    function screenOf(u) {
      return u === result ? 'result' : u.matches('.question') ? 'question' : u.matches('.q-intro') ? 'intro' : 'note'
    }
    function nav() {
      var u = units[cur]
      var kind = screenOf(u)
      var qi = qEls.indexOf(u)
      var q = qi >= 0 ? questions[qi] : null
      root.setAttribute('data-vz-screen', kind)
      prevBtn.disabled = cur === 0
      prevBtn.hidden = kind === 'intro'
      nextBtn.hidden = cur === units.length - 1 || (kind === 'intro' && !!u.querySelector('[data-start]'))
      nextBtn.disabled = !!q && !q.answered && q.kind !== 'none'
      var toResult = cur + 1 === resultAt && questions.every(function (x) { return x.answered || x.kind === 'none' })
      ui.setButton(nextBtn, 'next', kind === 'intro' ? 'Start' : toResult ? 'See your score' : 'Next')
      where.textContent = q ? 'Question ' + (qi + 1) + ' of ' + questions.length : kind === 'result' ? 'Your score' : ''
      modeBtn.hidden = !done
    }

    function show(i, focus) {
      cur = Math.max(0, Math.min(units.length - 1, i))
      var u = units[cur]
      units.forEach(function (x, k) {
        x.classList.toggle('vz-cur', k === cur)
        ui.reachable(x, k === cur)
      })
      u.scrollTop = 0
      var qi = qEls.indexOf(u)
      if (qi >= 0) hold(questions[qi])
      if (u === result && !done) finish()
      hud()
      nav()
      S.enter(u)
      if (focus) {
        if (!u.hasAttribute('tabindex')) u.setAttribute('tabindex', '-1')
        try { u.focus({ preventScroll: true }) } catch (e) {}
      }
    }
    function go(i) {
      if (!root.classList.contains('quiz-on')) return
      i = Math.max(0, Math.min(units.length - 1, i))
      if (i === cur) return
      // forward only past an answered question
      if (i > cur) {
        for (var k = cur; k < i; k++) {
          var qi = qEls.indexOf(units[k])
          if (qi >= 0 && !questions[qi].answered && questions[qi].kind !== 'none') { i = k; break }
        }
        if (i === cur) return
      }
      show(i, true)
    }

    // ── the result ─────────────────────────────────────────────────────────
    var bands = [].slice.call(result.querySelectorAll('.band[data-min]'))
    var scoreBox = result.querySelector('.q-score')
    if (!scoreBox) {
      scoreBox = el('div', 'q-score')
      var h = result.querySelector('h1, h2, h3')
      if (h && h.parentNode === result) result.insertBefore(scoreBox, h.nextSibling)
      else result.insertBefore(scoreBox, result.firstChild)
    }
    scoreBox.setAttribute('role', 'status')
    function slot(cls, tag) {
      var found = result.querySelector('.' + cls)
      if (found) return found
      var made = el(tag || 'div', cls)
      var actions = result.querySelector('.q-actions')
      var lastBand = bands.length ? bands[bands.length - 1] : null
      var after = cls === 'q-actions' ? result.querySelector('.q-review') : cls === 'q-review' ? result.querySelector('.q-topics') : null
      after = after || (lastBand && lastBand.parentNode === result ? lastBand : scoreBox.parentNode === result ? scoreBox : null)
      if (cls !== 'q-actions' && actions && actions.parentNode === result) result.insertBefore(made, actions)
      else if (after && after.parentNode === result) result.insertBefore(made, after.nextSibling)
      else result.appendChild(made)
      return made
    }

    function bandFor(percent) {
      var best = null
      bands.forEach(function (b) {
        var m = attrNum(b, 'data-min', 0)
        if (percent + 1e-9 >= m && (!best || m >= attrNum(best, 'data-min', 0))) best = b
      })
      return best
    }
    function summary() {
      var s = score()
      var percent = max ? Math.round(s / max * 100) : 0
      var band = bandFor(percent)
      var topics = {}
      questions.forEach(function (q) {
        if (!q.topic) return
        var t = topics[q.topic] || (topics[q.topic] = { score: 0, max: 0 })
        t.score += q.earned
        t.max += q.points
      })
      return {
        score: Math.round(s * 100) / 100, max: max, percent: percent,
        band: band ? band.getAttribute('data-label') || headingOf(band) : '',
        bandEl: band, topics: topics,
        answers: questions.map(function (q) { return { index: q.index, state: q.state || 'unanswered', earned: q.earned, points: q.points, topic: q.topic } })
      }
    }

    function countTo(node, end) {
      var D = S.dur(900)
      if (!D || !window.requestAnimationFrame) { node.textContent = pts(end); return }
      var t0 = null
      function frame(t) {
        if (t0 === null) t0 = t
        var p = Math.min(1, (t - t0) / D)
        node.textContent = pts(p < 1 ? Math.floor(end * (1 - Math.pow(1 - p, 3))) : end)
        if (p < 1) window.requestAnimationFrame(frame)
      }
      window.requestAnimationFrame(frame)
    }

    var lastSummary = null
    function finish() {
      done = true
      var r = lastSummary = summary()
      root.classList.add('quiz-done')

      scoreBox.innerHTML = ''
      var line = el('p', 'q-score-num')
      var big = el('b', '', '0')
      line.appendChild(big)
      line.appendChild(el('span', '', ' / ' + pts(r.max)))
      line.setAttribute('aria-label', 'You scored ' + pts(r.score) + ' out of ' + pts(r.max) + ', ' + r.percent + ' percent')
      var meter = el('div', 'q-meter')
      meter.setAttribute('aria-hidden', 'true')
      var fill = el('i')
      meter.appendChild(fill)
      scoreBox.appendChild(line)
      scoreBox.appendChild(el('p', 'q-score-pct', r.percent + '% right'))
      scoreBox.appendChild(meter)
      countTo(big, r.score)
      window.setTimeout(function () { fill.style.width = r.percent + '%' }, reduced ? 0 : 60)

      bands.forEach(function (b) {
        b.classList.toggle('is-on', b === r.bandEl)
        b.hidden = b !== r.bandEl
      })

      var names = Object.keys(r.topics)
      var topicsEl = result.querySelector('.q-topics')
      if (names.length > 1) {
        topicsEl = slot('q-topics')
        topicsEl.innerHTML = ''
        topicsEl.appendChild(el('h3', '', 'By topic'))
        var ul = el('ul')
        names.forEach(function (name) {
          var t = r.topics[name]
          var li = el('li')
          li.appendChild(el('span', 'q-topic-name', name))
          var bar = el('span', 'q-bar')
          bar.setAttribute('aria-hidden', 'true')
          var i = el('i')
          i.style.width = (t.max ? t.score / t.max * 100 : 0) + '%'
          bar.appendChild(i)
          li.appendChild(bar)
          li.appendChild(el('b', '', pts(t.score) + ' / ' + pts(t.max)))
          ul.appendChild(li)
        })
        topicsEl.appendChild(ul)
      } else if (topicsEl) topicsEl.hidden = true

      var review = slot('q-review')
      review.innerHTML = ''
      review.appendChild(el('h3', '', 'Your answers'))
      var ol = el('ol')
      questions.forEach(function (q) {
        var li = el('li', 'is-' + (q.state || 'wrong'))
        var b = el('button', 'q-review-item')
        b.type = 'button'
        var mark = el('span', 'q-mark', q.state === 'right' ? '✓' : q.state === 'partial' ? '½' : '✕')
        mark.setAttribute('aria-hidden', 'true')
        b.appendChild(mark)
        b.appendChild(el('span', '', headingOf(q.el) || 'Question ' + (q.index + 1)))
        b.setAttribute('aria-label', 'Question ' + (q.index + 1) + ', ' + (q.state === 'right' ? 'correct' : q.state === 'partial' ? 'partly right' : 'wrong') + ': ' + headingOf(q.el))
        b.addEventListener('click', function () { jump(q) })
        li.appendChild(b)
        ol.appendChild(li)
      })
      review.appendChild(ol)

      var actions = slot('q-actions')
      if (!actions.querySelector('[data-retry]')) {
        var again = ui.button({ label: 'Play again', cls: 'vz-primary' })
        again.setAttribute('data-retry', '')
        actions.appendChild(again)
      }
      if (!actions.querySelector('[data-share]') && !result.querySelector('[data-share]')) {
        var share = ui.button({ label: 'Share your score' })
        share.setAttribute('data-share', '')
        actions.appendChild(share)
      }

      var detail = { score: r.score, max: r.max, percent: r.percent, band: r.band, topics: r.topics, answers: r.answers }
      fire(quiz, 'quiz:complete', detail)
      try {
        if (window.parent && window.parent !== window) {
          window.parent.postMessage({ type: 'vizmaya:quiz-complete', title: title, score: r.score, max: r.max, percent: r.percent, band: r.band, topics: r.topics, answers: r.answers }, '*')
        }
      } catch (e) {}
    }

    function jump(q) {
      var i = units.indexOf(q.el)
      if (root.classList.contains('quiz-on')) show(i, true)
      else q.el.scrollIntoView({ block: 'start', behavior: reduced ? 'auto' : 'smooth' })
    }

    function retry() {
      if (!root.classList.contains('quiz-on')) quizOn()
      done = false
      streak = 0
      lastSummary = null
      root.classList.remove('quiz-done')
      questions.forEach(function (q) {
        q.answered = false
        q.earned = 0
        q.state = ''
        q.frac = 0
        q.el.classList.remove('is-answered', 'is-right', 'is-partial', 'is-wrong')
        q.verdict.hidden = true
        q.verdict.textContent = ''
        if (q.check) q.check.hidden = false
        if (q.kind === 'choice') {
          q.opts.forEach(function (o) {
            o.picked = false
            o.btn.disabled = false
            o.li.classList.remove('is-picked', 'is-right', 'is-wrong', 'is-missed')
          })
          if (q.multi) q.check.disabled = true
          shuffle(q)
          letter(q)
        } else if (q.kind === 'estimate') {
          q.range.disabled = false
          q.range.value = String(attrNum(q.box, 'data-from', q.est.lo + (q.est.hi - q.est.lo) / 2))
          q.scale.hidden = true
          q.syncEst()
        }
      })
      bands.forEach(function (b) { b.hidden = false; b.classList.remove('is-on') })
      scoreBox.innerHTML = ''
      show(units.indexOf(qEls[0]), true)
    }

    function shareText() {
      var r = lastSummary || summary()
      return 'I scored ' + pts(r.score) + '/' + pts(r.max) + ' (' + r.percent + '%) on “' + title + '”' + (r.band ? ': ' + r.band : '') + '.'
    }
    function shareUrl() {
      try { return location.origin && location.origin !== 'null' ? location.origin + location.pathname : location.href.split(/[?#]/)[0] } catch (e) { return '' }
    }
    function copy(text, btn) {
      function ok() {
        if (!btn) return
        var label = btn.querySelector('.vz-label') || btn
        var was = label.textContent
        label.textContent = 'Copied'
        window.setTimeout(function () { label.textContent = was }, 1800)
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
        else try { window.prompt('Copy your score:', text) } catch (e) {}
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

    // ── input ──────────────────────────────────────────────────────────────
    stage.addEventListener('click', function (e) {
      var t = e.target.closest('[data-start], [data-retry], [data-share]')
      if (!t || !stage.contains(t)) return
      if (t.hasAttribute('data-start')) {
        if (root.classList.contains('quiz-on')) go(cur + 1)
      } else if (t.hasAttribute('data-retry')) retry()
      else share(t)
    })
    ui.keys('quiz-on', function (e) {
      var u = units[cur]
      var qi = qEls.indexOf(u)
      var q = qi >= 0 ? questions[qi] : null
      var onControl = e.target && e.target.closest && e.target.closest('button, a, summary')
      if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); go(cur + 1) }
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); go(cur - 1) }
      else if (e.key === 'Enter' && !onControl) {
        if (q && !q.answered && q.check && !q.check.disabled) { e.preventDefault(); grade(q) }
        else if (!nextBtn.hidden && !nextBtn.disabled) { e.preventDefault(); go(cur + 1) }
        else if (screenOf(u) === 'intro') { e.preventDefault(); go(cur + 1) }
      } else if (q && q.kind === 'choice' && !q.answered && e.key.length === 1) {
        var k = e.key.toUpperCase()
        var n = /[1-9]/.test(k) ? +k - 1 : LETTERS.indexOf(k)
        if (n >= 0 && n < q.opts.length) { e.preventDefault(); pick(q, q.opts[n]) }
      }
    })

    // ── the quiz, or every answer on one page (once it has been played) ────
    var io = null
    function linearOn() {
      root.classList.remove('quiz-on', 'vz-on')
      modeBtn.setAttribute('aria-pressed', 'true')
      ui.setButton(modeBtn, 'prev', 'Back to your score')
      units.forEach(function (u) {
        u.classList.remove('vz-cur')
        ui.reachable(u, true)
      })
      io = S.observe(units)
      try { quiz.scrollIntoView({ block: 'start' }) } catch (e) {}
    }
    function quizOn() {
      if (io) { io.disconnect(); io = null }
      root.classList.add('quiz-on', 'vz-on')
      modeBtn.setAttribute('aria-pressed', 'false')
      ui.setButton(modeBtn, 'rows', 'Review every answer')
      show(resultAt)
      try { stage.scrollIntoView({ block: 'start' }) } catch (e) {}
    }
    function toggleMode() {
      if (root.classList.contains('quiz-on')) linearOn()
      else quizOn()
    }

    // ── start ──────────────────────────────────────────────────────────────
    questions.forEach(shuffle)
    root.classList.add('js', 'vz-on', 'quiz-on')
    show(0)
    var rt = null
    window.addEventListener('resize', function () {
      clearTimeout(rt)
      rt = setTimeout(function () { S.rebuildAll(root.classList.contains('quiz-on') ? units[cur] : quiz) }, 120)
    })

    S.quiz = { go: go, retry: retry, summary: function () { var r = summary(); delete r.bandEl; return r } }
  }
})()
