/** The card duel's rules: the lint's copy (./duelSim) plays the same games
 *  as the runtime's engine (../formats/duel.js), and the reference deck is
 *  a game worth playing. (run: npx tsx src/duel.test.ts) */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import vm from 'node:vm'
import { duelConfig, parseDuel, playOutDuel, simulateDuel, statAgreement, statTies, type DuelRaw } from './duelSim'

const formats = join(__dirname, '..', 'formats')

// The runtime's engine, loaded without a window: duel.js exports it then.
interface State {
  n: number
  hands: number[][]
  pot: number[]
  left: number[]
  lead: number
  phase: string
  round: number
  cap: number
  winner: number
  tied: number[]
  won: number[]
}
interface Engine {
  config(raw: unknown): { stats: { low: boolean }[]; cards: (number | null)[][]; rounds: number; skill: number; edge: number[][] }
  create(cfg: unknown, players: number, seed: number): State
  apply(cfg: unknown, state: unknown, move: unknown): { state: State; events: { t: string; p?: number; stat?: number; best?: number[]; cards?: unknown[]; pot?: number; by?: string }[] }
  playOut(cfg: unknown, players: number, seed: number): unknown
}
const sandbox = { module: { exports: {} as Partial<Engine> } }
vm.runInNewContext(readFileSync(join(formats, 'duel.js'), 'utf8'), sandbox)
const engine = sandbox.module.exports as Engine
assert.ok(engine && typeof engine.apply === 'function', 'duel.js exports its engine when there is no window')

const example = readFileSync(join(formats, 'examples', 'solar-system-duel.html'), 'utf8')
const odyssey = readFileSync(join(formats, 'examples', 'odyssey-duel.html'), 'utf8')
const premier = readFileSync(join(formats, 'examples', 'premier-league-2003-04-duel.html'), 'utf8')
const aei = readFileSync(join(formats, 'examples', 'anthropic-economic-index-countries-duel.html'), 'utf8')
const stat = (key: string, low = false) => ({ key, low })
// A deck from a formula: card c's number on stat s.
const deck = (cards: number, stats: number, at: (c: number, s: number) => number | null) =>
  Array.from({ length: cards }, (_, c) => Array.from({ length: stats }, (_, s) => at(c, s)))
const decks: DuelRaw[] = [
  // the reference deck, the Odyssey's cast, the 2003-04 Premier League and
  // the Economic Index's countries
  parseDuel(example)!.raw,
  parseDuel(odyssey)!.raw,
  parseDuel(premier)!.raw,
  parseDuel(aei)!.raw,
  // scattered numbers, one stat where the lower wins, a short game, a weak bot
  { stats: [stat('a'), stat('b', true), stat('c'), stat('d')], cards: deck(23, 4, (c, s) => ((c * 37 + s * 11) % 23) + (s === 2 ? c % 3 : 0)), rounds: 9, skill: 0.4 },
  // few distinct numbers (ties and a pot), holes in the data, a perfect bot
  { stats: [stat('a'), stat('b'), stat('c', true)], cards: deck(16, 3, (c, s) => (s === 1 && c % 5 === 0 ? null : (c + s) % 3)), rounds: null, skill: 1 },
  // one card that is the best at everything
  { stats: [stat('a'), stat('b'), stat('c')], cards: deck(12, 3, (c, s) => (c === 0 ? 99 : (c * (s + 2)) % 11)), rounds: 60, skill: null },
  // nothing to play: no stats, then a single card
  { stats: [], cards: deck(8, 0, () => 1), rounds: null, skill: null },
  { stats: [stat('a')], cards: deck(1, 1, () => 1), rounds: null, skill: null },
]
for (const [d, raw] of decks.entries()) {
  const mine = duelConfig(raw)
  // vm objects have another realm's prototypes: compare as JSON
  assert.equal(JSON.stringify(mine), JSON.stringify(engine.config(raw)), `deck ${d}: the same config`)
  for (const players of [2, 3, 4]) {
    for (let seed = 1; seed <= 150; seed++) {
      const a = playOutDuel(mine, players, seed * 104729)
      const z = engine.playOut(mine, players, seed * 104729)
      assert.equal(JSON.stringify(a), JSON.stringify(z), `deck ${d}, ${players} players, seed ${seed}: the same game`)
    }
  }
}

// The engine, a move at a time: a seed fixes the shuffle, an illegal move changes
// nothing, the best number takes every card played and calls next, and a level
// round feeds the pot.
{
  // card c is worth c on stat 0 and 10 - c on stat 1; stat 2 is 1 for everyone
  const cfg = engine.config({ stats: [stat('up'), stat('down'), stat('flat')], cards: deck(10, 3, (c, s) => (s === 0 ? c : s === 1 ? 10 - c : 1)), rounds: 6 })
  const s0 = engine.create(cfg, 2, 42)
  assert.equal(JSON.stringify(s0), JSON.stringify(engine.create(cfg, 2, 42)), 'the same seed deals the same')
  assert.notEqual(JSON.stringify(s0.hands), JSON.stringify(engine.create(cfg, 2, 43).hands), 'another seed deals another game')
  assert.deepEqual([s0.hands[0]!.length, s0.hands[1]!.length, s0.left.length, s0.cap], [5, 5, 0, 6])
  assert.deepEqual([...s0.hands[0]!, ...s0.hands[1]!].sort((a, b) => a - b), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], 'every card is dealt once')
  assert.equal(engine.create(cfg, 3, 42).left.length, 1, 'a card that does not divide stays in the box')
  assert.equal(engine.apply(cfg, s0, { type: 'pick', stat: 3 }).events.length, 0, 'no calling a stat the cards do not have')
  assert.equal(engine.apply(cfg, s0, { type: 'roll' }).events.length, 0)

  const [mine, theirs] = [s0.hands[0]![0]!, s0.hands[1]![0]!]
  const up = engine.apply(cfg, s0, { type: 'pick', stat: 0 })
  assert.equal(s0.hands[0]!.length, 5, 'apply leaves the state it was given alone')
  assert.equal(up.events.map((e) => e.t).join(), 'call,show,take,turn')
  const winner = mine > theirs ? 0 : 1
  assert.equal(up.events[2]!.p, winner, 'the higher number takes the round')
  assert.deepEqual([...up.state.hands[winner]!.slice(-2)], winner === 0 ? [mine, theirs] : [theirs, mine], 'both cards go under the winner’s pile, their own first')
  assert.deepEqual([up.state.hands[winner]!.length, up.state.hands[1 - winner]!.length, up.state.lead, up.state.won[winner]], [6, 4, winner, 1], 'and calls next')
  // the same two cards on the stat that runs the other way go to the other player
  assert.equal(engine.apply(cfg, s0, { type: 'pick', stat: 1 }).events[2]!.p, 1 - winner)
  // level: both cards wait in the pot, the caller calls again, and the next winner takes four
  const flat = engine.apply(cfg, s0, { type: 'pick', stat: 2 })
  assert.equal(flat.events.map((e) => e.t).join(), 'call,show,tie,turn')
  assert.deepEqual([flat.state.pot.length, flat.state.lead, flat.state.hands[0]!.length, flat.state.hands[1]!.length], [2, 0, 4, 4])
  const after = engine.apply(cfg, flat.state, { type: 'pick', stat: 0 })
  const take = after.events.find((e) => e.t === 'take')!
  assert.deepEqual([take.pot, take.cards!.length, after.state.pot.length], [2, 4, 0])
  // a bot's call comes from the state's own dice
  const bot = engine.apply(cfg, s0, { type: 'pick', auto: true })
  assert.equal(JSON.stringify(bot), JSON.stringify(engine.apply(cfg, s0, { type: 'pick', auto: true })))
  // the last round: most cards wins, and nothing more can be played
  let s = s0
  let last: ReturnType<Engine['apply']> | null = null
  while (s.phase !== 'over') {
    last = engine.apply(cfg, s, { type: 'pick', stat: 0 })
    s = last.state
  }
  assert.ok(s.round <= 6)
  const end = last!.events[last!.events.length - 1]!
  assert.ok(end.t === 'win' || end.t === 'draw')
  if (end.t === 'win') assert.ok(s.hands[s.winner]!.length > s.hands[1 - s.winner]!.length || s.won[s.winner]! > s.won[1 - s.winner]!)
  else assert.deepEqual([s.hands[0]!.length, s.won[0]], [s.hands[1]!.length, s.won[1]])
  assert.equal(engine.apply(cfg, s, { type: 'pick', stat: 0 }).events.length, 0, 'no calling after the game is over')
}

// The reference deck is a game: every card has every number, no card and no
// stat wins everything, and the stats rank the deck differently.
{
  const parsed = parseDuel(example)!
  const cfg = duelConfig(parsed.raw)
  assert.equal(parsed.cards.length, 20)
  assert.equal(parsed.legend, true)
  assert.deepEqual(parsed.stats.map((s) => `${s.key}${s.low ? ' (low)' : ''}`), ['width', 'density', 'brightness', 'lap (low)', 'day'])
  assert.deepEqual(parsed.stats.map((s) => s.label), ['Width', 'Density', 'Brightness', 'Lap', 'Day'])
  assert.ok(parsed.cards.every((c) => c.named && parsed.stats.every((s) => typeof c.values[s.key] === 'number')))
  const earth = parsed.cards.find((c) => c.name === 'Earth')!
  assert.deepEqual(earth.values, { width: 12756, density: 5513, brightness: 0.434, lap: 365.256, day: 23.9345 })
  // Pluto and Charon turn in step: the one level pair in the deck.
  assert.ok(statTies(cfg, 4) > 0 && statTies(cfg, 4) < 0.01)
  for (let a = 0; a < 5; a++) for (let b = a + 1; b < 5; b++) assert.ok(statAgreement(cfg, a, b) < 0.7, `stats ${a} and ${b} rank the deck alike`)
  for (const players of [2, 3, 4]) {
    const run = simulateDuel(cfg, { players })
    assert.ok(run.medianRounds >= 8 && run.medianRounds <= 24, `${players} players: ${run.medianRounds} rounds`)
    assert.ok(Math.max(...run.calls) < 0.4 && Math.min(...run.calls) > 0.08, `${players} players: calls ${run.calls.map((c) => c.toFixed(2))}`)
    assert.ok(Math.max(...run.cardWins.map((w) => w ?? 0)) < 0.8, `${players} players: a card wins too often`)
    assert.ok(Math.min(...run.cardWins.map((w) => w ?? 0)) > 0.1, `${players} players: a card never wins`)
    assert.ok(run.draws < 0.2 && run.tieRounds < 0.05)
  }
  // …and the deck above with one card that beats everything is caught.
  const rigged = simulateDuel(duelConfig(decks[6]!))
  assert.ok(rigged.cardWins[0]! > 0.95)
}

// The Odyssey deck: 32 of Homer's cast, every number counted from the Greek
// (examples/odyssey-duel.html, Sources and method). Spotlight is the call
// most often, since it is the one stat the poem's constants lose on.
{
  const parsed = parseDuel(odyssey)!
  const cfg = duelConfig(parsed.raw)
  assert.equal(parsed.cards.length, 32)
  assert.deepEqual(parsed.stats.map((s) => `${s.key}${s.low ? ' (low)' : ''}`), ['lines', 'absence', 'enters (low)', 'exits', 'spotlight'])
  assert.ok(parsed.cards.every((c) => c.named && parsed.stats.every((s) => typeof c.values[s.key] === 'number')))
  const odysseus = parsed.cards.find((c) => c.name === 'Odysseus')!
  // named in 598 lines, never more than 485 apart, first at 1.21 (line 21), last at 24.542
  assert.deepEqual(odysseus.values, { lines: 598, absence: 485, enters: 21, exits: 12101, spotlight: 10.4 })
  for (let a = 0; a < 5; a++) for (let b = a + 1; b < 5; b++) assert.ok(statAgreement(cfg, a, b) < 0.9, `odyssey: stats ${a} and ${b} rank the deck alike`)
  for (const players of [2, 3, 4]) {
    const run = simulateDuel(cfg, { players })
    assert.ok(Math.max(...run.calls) < 0.5 && Math.min(...run.calls) > 0.05, `odyssey, ${players} players: calls ${run.calls.map((c) => c.toFixed(2))}`)
    assert.ok(Math.max(...run.cardWins.map((w) => w ?? 0)) < 0.8, `odyssey, ${players} players: a card wins too often`)
    assert.ok(Math.min(...run.cardWins.map((w) => w ?? 0)) > 0.05, `odyssey, ${players} players: a card never wins`)
    assert.ok(run.draws < 0.2 && run.tieRounds < 0.05)
  }
}

// The 2003-04 Premier League: the twenty clubs, every number counted from the
// season's 380 matches (examples/premier-league-2003-04-duel.html, Sources and
// method). The unbeaten champions are not the card that wins most.
{
  const parsed = parseDuel(premier)!
  const cfg = duelConfig(parsed.raw)
  assert.equal(parsed.cards.length, 20)
  assert.deepEqual(parsed.stats.map((s) => `${s.key}${s.low ? ' (low)' : ''}`), ['points', 'shots', 'fouled', 'yellows (low)', 'home'])
  assert.ok(parsed.cards.every((c) => c.named && parsed.stats.every((s) => typeof c.values[s.key] === 'number')))
  const arsenal = parsed.cards.find((c) => c.name === 'Arsenal')!
  // 26 wins and 12 draws; 49 of the 90 points at home
  assert.deepEqual(arsenal.values, { points: 90, shots: 471, fouled: 529, yellows: 52, home: 54.4 })
  for (let a = 0; a < 5; a++) for (let b = a + 1; b < 5; b++) assert.ok(statAgreement(cfg, a, b) < 0.7, `premier league: stats ${a} and ${b} rank the deck alike`)
  for (const players of [2, 3, 4]) {
    const run = simulateDuel(cfg, { players })
    assert.ok(Math.max(...run.calls) < 0.4 && Math.min(...run.calls) > 0.08, `premier league, ${players} players: calls ${run.calls.map((c) => c.toFixed(2))}`)
    assert.ok(Math.max(...run.cardWins.map((w) => w ?? 0)) < 0.8, `premier league, ${players} players: a card wins too often`)
    assert.ok(Math.min(...run.cardWins.map((w) => w ?? 0)) > 0.08, `premier league, ${players} players: a card never wins`)
    assert.ok(run.draws < 0.2 && run.tieRounds < 0.05)
  }
}

// The Anthropic Economic Index, October 2026: the 32 countries with the
// biggest share of Claude.ai conversations, five numbers each from the
// release's country data (examples/anthropic-economic-index-countries-duel.html,
// Sources and method). Poland, with no number in the top 19, is the weakest card.
{
  const parsed = parseDuel(aei)!
  const cfg = duelConfig(parsed.raw)
  assert.equal(parsed.cards.length, 32)
  assert.deepEqual(parsed.stats.map((s) => `${s.key}${s.low ? ' (low)' : ''}`), ['share', 'perhead', 'work', 'study', 'level'])
  assert.ok(parsed.cards.every((c) => c.named && parsed.stats.every((s) => typeof c.values[s.key] === 'number')))
  const us = parsed.cards.find((c) => c.name === 'United States')!
  // a sixth of all conversations, ninth per head
  assert.deepEqual(us.values, { share: 17.34, perhead: 3.25, work: 42.21, study: 12.32, level: 12.33 })
  for (let a = 0; a < 5; a++) for (let b = a + 1; b < 5; b++) assert.ok(statAgreement(cfg, a, b) < 0.5, `economic index: stats ${a} and ${b} rank the deck alike`)
  for (const players of [2, 3, 4]) {
    const run = simulateDuel(cfg, { players })
    assert.ok(Math.max(...run.calls) < 0.4 && Math.min(...run.calls) > 0.08, `economic index, ${players} players: calls ${run.calls.map((c) => c.toFixed(2))}`)
    assert.ok(Math.max(...run.cardWins.map((w) => w ?? 0)) < 0.8, `economic index, ${players} players: a card wins too often`)
    assert.ok(Math.min(...run.cardWins.map((w) => w ?? 0)) > 0.02, `economic index, ${players} players: a card never wins`)
    assert.ok(run.draws < 0.2 && run.tieRounds < 0.05)
  }
}

console.log('duel: ok')
