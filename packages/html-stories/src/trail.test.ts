/** The trail game's rules: the lint's copy (./trailSim) plays the same games
 *  as the runtime's engine (../formats/trail.js), and the reference board is
 *  a game worth playing. (run: npx tsx src/trail.test.ts) */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import vm from 'node:vm'
import { parseTrail, playOutTrail, simulateTrail, trailConfig, type TrailRaw } from './trailSim'

const formats = join(__dirname, '..', 'formats')

// The runtime's engine, loaded without a window: trail.js exports it then.
interface Engine {
  config(raw: unknown): { size: number; die: number; exact: boolean; skill: number; squares: Record<string, unknown> }
  create(cfg: unknown, players: number, seed: number): { phase: string; turn: number; pos: number[]; rolls: number }
  apply(cfg: unknown, state: unknown, move: unknown): { state: { phase: string; turn: number; pos: number[]; skip: number[]; rolls: number; winner: number; spent: Record<string, boolean> }; events: { t: string }[] }
  playOut(cfg: unknown, players: number, seed: number, cap?: number): { over: boolean; rolls: number; winner: number; pos: number[] }
}
const sandbox = { module: { exports: {} as Partial<Engine> } }
vm.runInNewContext(readFileSync(join(formats, 'trail.js'), 'utf8'), sandbox)
const engine = sandbox.module.exports as Engine
assert.ok(engine && typeof engine.apply === 'function', 'trail.js exports its engine when there is no window')

const sq = (at: number, over: Partial<TrailRaw['squares'][number]> = {}) => ({ at, move: null, to: null, question: false, right: null, wrong: null, skip: 0, again: false, ...over })
const boards: TrailRaw[] = [
  // the reference board
  parseTrail(readFileSync(join(formats, 'examples', 'odyssey-trail.html'), 'utf8'))!.raw,
  // every kind of square, an exact finish, an odd die
  {
    size: 30, die: 4, exact: true, skill: 0.35,
    squares: [sq(3, { move: 6 }), sq(5, { question: true }), sq(8, { to: 2 }), sq(11, { skip: 2 }), sq(14, { again: true }), sq(17, { question: true, right: 13, wrong: -20 }), sq(22, { move: -9 }), sq(26, { to: 30 }), sq(29, { skip: 9 })],
  },
  // nothing written but the ends; effects on the start and the finish are dropped, a duplicate keeps the first
  { size: null, die: null, exact: false, skill: null, squares: [sq(1, { move: 5 }), sq(12, { move: 0 }), sq(12, { move: 3 }), sq(20, { again: true })] },
  // a board that can't be finished: every square near the end sends you back
  { size: 12, die: 2, exact: false, skill: 1, squares: [sq(10, { to: 2 }), sq(11, { to: 2 })] },
]
for (const [b, raw] of boards.entries()) {
  const mine = trailConfig(raw)
  // vm objects have another realm's prototypes: compare as JSON
  assert.equal(JSON.stringify(mine), JSON.stringify(engine.config(raw)), `board ${b}: the same config`)
  for (const players of [2, 3, 4]) {
    for (let seed = 1; seed <= 150; seed++) {
      const a = playOutTrail(mine, players, seed * 104729, 500)
      const z = engine.playOut(mine, players, seed * 104729, 500)
      assert.equal(JSON.stringify(a), JSON.stringify(z), `board ${b}, ${players} players, seed ${seed}: the same game`)
    }
  }
}

// The engine, a move at a time: a seed fixes the dice, an illegal move changes nothing,
// a question waits for its answer and is asked once.
{
  const cfg = engine.config({ size: 20, squares: [sq(2, { question: true, right: 4, wrong: -1 }), sq(3, { question: true }), sq(4, { question: true }), sq(5, { question: true }), sq(6, { question: true }), sq(7, { question: true })] })
  const s0 = engine.create(cfg, 2, 42)
  const a = engine.apply(cfg, s0, { type: 'roll' })
  const b = engine.apply(cfg, s0, { type: 'roll' })
  assert.equal(JSON.stringify(a), JSON.stringify(b), 'the same seed rolls the same')
  assert.equal(s0.pos.join(), '1,1', 'apply leaves the state it was given alone')
  assert.equal(a.state.phase, 'ask')
  assert.equal(a.events.map((e) => e.t).join(), 'roll,ask')
  assert.equal(engine.apply(cfg, a.state, { type: 'roll' }).events.length, 0, 'no rolling while a question is open')
  assert.equal(engine.apply(cfg, s0, { type: 'answer', correct: true }).events.length, 0, 'no answering before one is asked')
  const at = a.state.pos[0]!
  const right = engine.apply(cfg, a.state, { type: 'answer', correct: true })
  const wrong = engine.apply(cfg, a.state, { type: 'answer', correct: false })
  assert.equal(right.state.pos[0], at + (at === 2 ? 4 : 3))
  assert.equal(wrong.state.pos[0], at - (at === 2 ? 1 : 2))
  assert.equal(right.state.turn, 1)
  assert.equal(right.state.spent[String(at)], true)
  assert.equal(right.events.map((e) => e.t).join(), 'answer,turn')
}

// The reference board is a game: always finishable, a few minutes long, and
// no lift or setback drops a player on a square with an effect of its own.
{
  const parsed = parseTrail(readFileSync(join(formats, 'examples', 'odyssey-trail.html'), 'utf8'))!
  const cfg = trailConfig(parsed.raw)
  assert.equal(cfg.size, 44)
  assert.deepEqual(parsed.duplicates, [])
  const kinds = Object.values(cfg.squares).map((s) => s.kind)
  assert.equal(kinds.filter((k) => k === 'question').length, 4)
  assert.ok(kinds.filter((k) => k === 'move').length >= 6)
  for (const [at, s] of Object.entries(cfg.squares)) {
    if (s.kind === 'move') assert.ok(!cfg.squares[s.to], `square ${at} sends a player to ${s.to}, which has its own effect`)
    if (s.kind === 'question') assert.ok(!cfg.squares[+at + s.right], `a right answer on ${at} lands on an effect`)
  }
  for (const players of [2, 4]) {
    const run = simulateTrail(cfg, { players })
    assert.equal(run.finished, 1)
    assert.ok(run.medianRolls >= 7 && run.medianRolls <= 16, `${players} players: ${run.medianRolls} rolls each`)
  }
  // …and the unfinishable board above is caught.
  assert.ok(simulateTrail(trailConfig(boards[3]!)).finished < 0.5)
}

console.log('trail: ok')
