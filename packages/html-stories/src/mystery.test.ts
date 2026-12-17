/** The mystery card's rules: the lint's copy (./mysterySim) plays the same
 *  games as the runtime's engine (../formats/mystery.js), and the reference
 *  deck is a game worth playing. (run: npx tsx src/mystery.test.ts) */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import vm from 'node:vm'
import {
  applyMystery,
  createMystery,
  mysteryConfig,
  mysteryTwins,
  parseMystery,
  playOutMystery,
  simulateMystery,
  type MysteryMove,
  type MysteryRaw,
  type MysteryState,
} from './mysterySim'

const formats = join(__dirname, '..', 'formats')

// The runtime's engine, loaded without a window: mystery.js exports it then.
interface Engine {
  config(raw: unknown): unknown
  create(cfg: unknown, players: number, seed: number): MysteryState
  apply(cfg: unknown, state: unknown, move: unknown): { state: MysteryState; events: { t: string }[] }
  playOut(cfg: unknown, players: number, seed: number): unknown
}
const sandbox = { module: { exports: {} as Partial<Engine> } }
vm.runInNewContext(readFileSync(join(formats, 'mystery.js'), 'utf8'), sandbox)
const engine = sandbox.module.exports as Engine
assert.ok(engine && typeof engine.apply === 'function', 'mystery.js exports its engine when there is no window')
const json = (v: unknown) => JSON.stringify(v)

const example = readFileSync(join(formats, 'examples', 'solar-system-mystery.html'), 'utf8')
const parsed = parseMystery(example)
assert.ok(parsed, 'the reference page parses')
assert.equal(parsed.cards.length, 20)
assert.equal(parsed.stats.length, 5)
assert.deepEqual(parsed.raw.clues, Array.from({ length: 20 }, () => 2), 'two written clues a card')
assert.equal(parsed.raw.rounds, 5)

// A duel deck reads as a mystery deck once its wrapper says so.
const duelPage = readFileSync(join(formats, 'examples', 'solar-system-duel.html'), 'utf8')
assert.equal(parseMystery(duelPage), null, 'a duel page is not a mystery')
const asMystery = parseMystery(duelPage.replace('class="duel"', 'class="mystery"').replace('class="d-result"', 'class="m-result"'))
assert.ok(asMystery && asMystery.cards.length === 20 && asMystery.raw.clues.every((n) => n === 0))

const stat = (low = false) => ({ low })
const deck = (cards: number, stats: number, at: (c: number, s: number) => number | null) =>
  Array.from({ length: cards }, (_, c) => Array.from({ length: stats }, (_, s) => at(c, s)))
const decks: MysteryRaw[] = [
  parsed.raw,
  // scattered numbers, a low stat, uneven written clues, a sharp bot, a long game
  { stats: [stat(), stat(true), stat(), stat()], cards: deck(23, 4, (c, s) => ((c * 37 + s * 11) % 23) + (s === 2 ? c % 3 : 0)), clues: Array.from({ length: 23 }, (_, i) => i % 3), rounds: 9, skill: 0.95 },
  // few distinct numbers, holes in the data, a dim bot
  { stats: [stat(), stat(), stat(true)], cards: deck(16, 3, (c, s) => (s === 1 && c % 5 === 0 ? null : (c + s) % 3)), clues: [], rounds: null, skill: 0 },
  // written clues only
  { stats: [], cards: deck(10, 0, () => null), clues: Array.from({ length: 10 }, () => 3), rounds: 4, skill: null },
  // nothing to play: no clues at all, then a single card
  { stats: [], cards: deck(8, 0, () => 1), clues: [], rounds: null, skill: null },
  { stats: [stat()], cards: deck(1, 1, () => 1), clues: [1], rounds: null, skill: null },
]

for (const [d, raw] of decks.entries()) {
  const mine = mysteryConfig(raw)
  const theirs = engine.config(raw)
  assert.equal(json(mine), json(theirs), `deck ${d}: the same config`)
  for (const players of [1, 2, 3, 4]) {
    for (let seed = 1; seed <= 40; seed++) {
      // bots only: the whole game, both ways
      assert.equal(json(playOutMystery(mine, players, seed)), json(engine.playOut(theirs, players, seed)), `deck ${d}, ${players} players, seed ${seed}: the same bot game`)
      // a game of mixed moves, guesses right and wrong, passes and illegal ones
      let a = createMystery(mine, players, seed)
      let b = engine.create(theirs, players, seed)
      assert.equal(json(a), json(b), `deck ${d}: the same deal`)
      let pick = seed * 2654435761
      for (let step = 0; step < 400 && a.phase !== 'over'; step++) {
        pick = (Math.imul(pick ^ (pick >>> 13), 0x5bd1e995) + step) >>> 0
        const k = pick % 5
        const move: MysteryMove =
          k === 0 ? { type: 'guess', card: a.card } : k === 1 ? { type: 'guess', card: pick % Math.max(1, mine.cards.length + 2) } : k === 2 ? { type: 'auto' } : { type: 'pass' }
        const ra = applyMystery(mine, a, move)
        const rb = engine.apply(theirs, b, move)
        assert.equal(json(ra), json(rb), `deck ${d}, ${players} players, seed ${seed}, step ${step}: the same move`)
        a = ra.state
        b = rb.state
      }
    }
  }
}

// The rules.
{
  const cfg = mysteryConfig(parsed.raw)
  const s = createMystery(cfg, 2, 7)
  assert.equal(s.cap, 5)
  assert.equal(new Set(s.deck).size, 5, 'five different cards')
  assert.equal(s.shown, 1)
  // a right guess on the first clue scores every clue
  const right = applyMystery(cfg, s, { type: 'guess', card: s.card })
  assert.equal(right.state.score[0], 7)
  assert.deepEqual(right.events.map((e) => e.t), ['guess', 'solve', 'next'])
  assert.equal(right.state.turn, 1, 'the next card starts with the next player')
  // a wrong guess: that card is out, that player too; the other still plays
  const wrongCard = s.card === 0 ? 1 : 0
  const wrong = applyMystery(cfg, s, { type: 'guess', card: wrongCard })
  assert.deepEqual(wrong.state.out, [wrongCard])
  assert.deepEqual(wrong.state.locked, [0])
  assert.equal(wrong.state.turn, 1)
  assert.equal(applyMystery(cfg, wrong.state, { type: 'guess', card: wrongCard }).events.length, 0, 'a card already ruled out cannot be guessed')
  // the other passes: next clue, and the locked player sits it out
  const passed = applyMystery(cfg, wrong.state, { type: 'pass' })
  assert.deepEqual(passed.events.map((e) => e.t), ['pass', 'clue', 'turn'])
  assert.equal(passed.state.shown, 2)
  assert.equal(passed.state.turn, 1)
  assert.equal(applyMystery(cfg, passed.state, { type: 'guess', card: passed.state.card }).state.score[1], 6)
  // alone: passing through every clue reveals it, for nothing
  let solo = createMystery(cfg, 1, 3)
  const first = solo.card
  for (let i = 0; i < 7; i++) solo = applyMystery(cfg, solo, { type: 'pass' }).state
  assert.equal(solo.solved[0]!.c, first)
  assert.equal(solo.solved[0]!.p, -1)
  assert.equal(solo.round, 1)
  // clues are each card's numbers, vaguest first, then its written lines
  for (const order of cfg.order) assert.deepEqual(order.slice(5), [-1, -2])
  assert.equal(mysteryTwins(cfg).length, 0)
  assert.deepEqual(mysteryTwins(mysteryConfig({ stats: [stat()], cards: [[1], [1], [2]], clues: [], rounds: null, skill: null })), [[0, 1]])
}

// The reference deck is a game: bots name most cards, few on the first clue.
{
  const run = simulateMystery(mysteryConfig(parsed.raw))
  assert.ok(run.unsolved < 0.2, `most cards get named (${run.unsolved} unsolved)`)
  assert.ok(run.firstClue < 0.25, `few on the first clue (${run.firstClue})`)
  assert.ok(run.meanDepth > 0.25 && run.meanDepth < 0.8, `named part way through the clues (${run.meanDepth})`)
}

console.log('mystery: ok')
