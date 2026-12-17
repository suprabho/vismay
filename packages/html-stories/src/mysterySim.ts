/**
 * The mystery card's rules, for the lint: read a mystery page's deck out of
 * its markup (the duel's deck markup, ./duelSim's parser), and play it a few
 * hundred times to see that the cards can be told apart, and are neither
 * named on the first clue nor never named at all.
 *
 * The rules themselves live in the runtime (../formats/mystery.js, the
 * `engine` at its top), which is what readers play. `mysteryConfig`,
 * `createMystery`, `applyMystery` and `playOutMystery` mirror its `config`,
 * `create`, `apply` and `playOut` exactly: same seed, same game.
 * src/mystery.test.ts runs both and fails when they part, so a rule changed
 * in one must be changed in the other.
 */
import { parseDuel, type ParsedDuel } from './duelSim'

export interface MysteryRaw {
  /** The stats, in the order a card lists them; `low`: the lower number ranks first. */
  stats: { key?: string; low: boolean }[]
  /** A card a row: its number for each stat, null where it has none. */
  cards: (number | null)[][]
  /** How many written clues (`.c-clues > li`) each card has. */
  clues: number[]
  /** `data-rounds` on `.mystery`: cards a game (null: 5). */
  rounds: number | null
  /** `data-bot`: how sharp the bots are, 0 to 1. */
  skill: number | null
}

export interface MysteryConfig {
  stats: { low: boolean }[]
  cards: (number | null)[][]
  written: number[]
  rounds: number
  skill: number
  /** `rank[c][s]`: 1 for the first card on stat s (level cards share it), null without a number. */
  rank: (number | null)[][]
  /** `order[c]`: card c's clues, vaguest first: stat indexes, then -1, -2, … for its written clues. */
  order: number[][]
  /** How many places off a bot's memory of a rank can be. */
  spread: number
}

export interface MysterySolved {
  /** Who named it (-1: nobody). */
  p: number
  c: number
  /** The clue it was named on (or the last one shown). */
  at: number
  /** The card's clues. */
  of: number
  points: number
}

export interface MysteryState {
  n: number
  rng: number
  cap: number
  round: number
  deck: number[]
  card: number
  shown: number
  starter: number
  turn: number
  acted: number[]
  locked: number[]
  out: number[]
  score: number[]
  solved: MysterySolved[]
  phase: 'guess' | 'over'
  winner: number
  tied: number[]
}

export type MysteryMove = { type: 'guess'; card: number } | { type: 'pass' } | { type: 'auto' }

export type MysteryEvent =
  | { t: 'guess'; p: number; c: number; right: boolean }
  | { t: 'pass'; p: number; auto: boolean }
  | { t: 'solve'; p: number; c: number; points: number; at: number }
  | { t: 'reveal'; c: number }
  | { t: 'next'; round: number; p: number }
  | { t: 'clue'; n: number }
  | { t: 'turn'; p: number }
  | { t: 'win'; p: number }
  | { t: 'draw'; ps: number[] }
  | { t: 'done'; score: number }

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
const int = (v: number | null | undefined, fallback: number) => (typeof v === 'number' && isFinite(v) ? Math.trunc(v) : fallback)
const num = (v: number | null | undefined): number | null => (typeof v === 'number' && isFinite(v) ? v : null)

/** mulberry32: [next seed, a number in [0, 1)]. */
function rand(seed: number): [number, number] {
  const s = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(s ^ (s >>> 15), 1 | s)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return [s, ((t ^ (t >>> 14)) >>> 0) / 4294967296]
}

/** 1: a ranks ahead of b, -1: behind, 0: level (higher first, or lower with `low`). */
function cmp(low: boolean, a: number, b: number): number {
  if (a === b) return 0
  return a > b !== low ? 1 : -1
}

export function mysteryConfig(raw: MysteryRaw): MysteryConfig {
  const stats = (raw.stats || []).map((s) => ({ low: !!(s && s.low) }))
  const cards = (raw.cards || []).map((c) => stats.map((_, i) => num(c ? c[i] : null)))
  const N = cards.length
  const written = cards.map((_, i) => clamp(int(raw.clues ? raw.clues[i] : 0, 0), 0, 12))
  const skill = typeof raw.skill === 'number' && isFinite(raw.skill) ? clamp(raw.skill, 0, 1) : 0.6
  const rank = cards.map((v) =>
    stats.map((s, i) => {
      if (v[i] === null) return null
      let ahead = 0
      for (let k = 0; k < N; k++) if (cards[k]![i] !== null && cmp(s.low, cards[k]![i]!, v[i]!) > 0) ahead++
      return ahead + 1
    }),
  )
  const band = Math.max(1, Math.round(N / 8))
  const order = cards.map((_, c) => {
    const list: { i: number; crowd: number }[] = []
    stats.forEach((_s, i) => {
      const r = rank[c]![i]
      if (r === null) return
      let crowd = 0
      for (let k = 0; k < N; k++) {
        const o = rank[k]![i] ?? null
        if (k !== c && o !== null && r != null && Math.abs(o - r) <= band) crowd++
      }
      list.push({ i, crowd })
    })
    list.sort((a, b) => b.crowd - a.crowd || a.i - b.i)
    const seq = list.map((x) => x.i)
    for (let w = 0; w < written[c]!; w++) seq.push(-1 - w)
    return seq
  })
  return { stats, cards, written, rounds: clamp(int(raw.rounds, 0), 0, 50), skill, rank, order, spread: Math.round(((1 - skill) * N) / 3) }
}

export function createMystery(cfg: MysteryConfig, players: number, seed: number): MysteryState {
  const n = clamp(int(players, 1), 1, 4)
  const pool: number[] = []
  let rng = int(seed, 1) >>> 0
  for (let i = 0; i < cfg.cards.length; i++) if (cfg.order[i]!.length) pool.push(i)
  for (let i = pool.length - 1; i > 0; i--) {
    const r = rand(rng)
    rng = r[0]
    const j = Math.floor(r[1] * (i + 1))
    const t = pool[i]!
    pool[i] = pool[j]!
    pool[j] = t
  }
  const cap = Math.min(cfg.rounds || 5, pool.length)
  return {
    n, rng, cap, round: 0, deck: pool.slice(0, cap), card: cap ? pool[0]! : -1, shown: cap ? 1 : 0,
    starter: 0, turn: 0, acted: [], locked: [], out: [], score: Array.from({ length: n }, () => 0), solved: [],
    phase: cap ? 'guess' : 'over', winner: -1, tied: [],
  }
}

function copy(s: MysteryState): MysteryState {
  return { ...s, deck: [...s.deck], acted: [...s.acted], locked: [...s.locked], out: [...s.out], score: [...s.score], solved: s.solved.map((x) => ({ ...x })), tied: [...s.tied] }
}
const total = (cfg: MysteryConfig, c: number) => cfg.order[c]!.length

/** The points a right guess scores now. */
export function mysteryWorth(cfg: MysteryConfig, s: MysteryState): number {
  return s.card < 0 ? 0 : total(cfg, s.card) - s.shown + 1
}

/** The cards a bot can't rule out after the clues shown. */
export function mysteryCandidates(cfg: MysteryConfig, s: MysteryState): number[] {
  const m = s.card
  const shownStats: number[] = []
  let halve = 0
  for (const x of cfg.order[m]!.slice(0, s.shown)) {
    if (x >= 0) shownStats.push(x)
    else halve++
  }
  const spread = cfg.spread >> halve
  const res: number[] = []
  for (let c = 0; c < cfg.cards.length; c++) {
    if (s.out.includes(c)) continue
    let ok = true
    for (let k = 0; k < shownStats.length && ok; k++) {
      const i = shownStats[k]!
      const r = cfg.rank[c]![i] ?? null
      if (r === null || Math.abs(r - cfg.rank[m]![i]!) > spread) ok = false
    }
    if (ok) res.push(c)
  }
  return res
}

function seatAfter(s: MysteryState, from: number): number {
  for (let k = 1; k <= s.n; k++) {
    const q = (from + k) % s.n
    if (!s.locked.includes(q) && !s.acted.includes(q)) return q
  }
  return -1
}

function endRound(s: MysteryState, ev: MysteryEvent[]): void {
  s.round++
  if (s.round >= s.cap) {
    s.phase = 'over'
    if (s.n === 1) {
      s.winner = 0
      ev.push({ t: 'done', score: s.score[0]! })
      return
    }
    let top: number[] = []
    for (let p = 0; p < s.n; p++) {
      const d = top.length ? s.score[p]! - s.score[top[0]!]! : 1
      if (d > 0) top = [p]
      else if (d === 0) top.push(p)
    }
    if (top.length === 1) {
      s.winner = top[0]!
      ev.push({ t: 'win', p: top[0]! })
    } else {
      s.tied = top
      ev.push({ t: 'draw', ps: top })
    }
    return
  }
  s.card = s.deck[s.round]!
  s.shown = 1
  s.acted = []
  s.locked = []
  s.out = []
  s.starter = (s.starter + 1) % s.n
  s.turn = s.starter
  ev.push({ t: 'next', round: s.round, p: s.turn })
}

export function applyMystery(cfg: MysteryConfig, s0: MysteryState, move: MysteryMove | null): { state: MysteryState; events: MysteryEvent[] } {
  const s = copy(s0)
  const ev: MysteryEvent[] = []
  const p = s.turn
  let guess = -1
  let auto = false
  if (!move || s.phase !== 'guess') return { state: s, events: ev }
  if (move.type === 'auto') {
    auto = true
    const cands = mysteryCandidates(cfg, s)
    if (cands.length && (cands.length <= 2 || s.shown >= total(cfg, s.card))) {
      const r = rand(s.rng)
      s.rng = r[0]
      guess = cands[Math.floor(r[1] * cands.length)]!
    }
  } else if (move.type === 'guess') {
    guess = int(move.card, -1)
    if (guess < 0 || guess >= cfg.cards.length || s.out.includes(guess)) return { state: s, events: [] }
  } else if (move.type !== 'pass') return { state: s, events: ev }

  const nobody = () => {
    s.solved.push({ p: -1, c: s.card, at: s.shown, of: total(cfg, s.card), points: 0 })
    ev.push({ t: 'reveal', c: s.card })
    endRound(s, ev)
    return { state: s, events: ev }
  }
  if (guess >= 0) {
    const right = guess === s.card
    ev.push({ t: 'guess', p, c: guess, right })
    if (right) {
      const pts = mysteryWorth(cfg, s)
      s.score[p]! += pts
      s.solved.push({ p, c: s.card, at: s.shown, of: total(cfg, s.card), points: pts })
      ev.push({ t: 'solve', p, c: s.card, points: pts, at: s.shown })
      endRound(s, ev)
      return { state: s, events: ev }
    }
    s.out.push(guess)
    s.locked.push(p)
    if (s.locked.length >= s.n) return nobody()
  } else {
    ev.push({ t: 'pass', p, auto })
    s.acted.push(p)
  }
  let q = seatAfter(s, p)
  if (q < 0) {
    if (s.shown >= total(cfg, s.card)) return nobody()
    s.shown++
    s.acted = []
    ev.push({ t: 'clue', n: s.shown })
    q = seatAfter(s, (s.starter + s.n - 1) % s.n)
  }
  s.turn = q
  ev.push({ t: 'turn', p: q })
  return { state: s, events: ev }
}

export interface MysteryPlayOut {
  score: number[]
  winner: number
  tied: number[]
  solved: MysterySolved[]
  wrong: number
}

/** A whole game with every move made by the bot rule. */
export function playOutMystery(cfg: MysteryConfig, players: number, seed: number): MysteryPlayOut {
  let s = createMystery(cfg, players, seed)
  let wrong = 0
  let moves = 0
  while (s.phase !== 'over' && moves < 2000) {
    const r = applyMystery(cfg, s, { type: 'auto' })
    if (!r.events.length) break
    for (const e of r.events) if (e.t === 'guess' && !e.right) wrong++
    s = r.state
    moves++
  }
  return { score: s.score, winner: s.winner, tied: s.tied, solved: s.solved, wrong }
}

export interface MysteryRun {
  games: number
  /** Cards drawn in all. */
  drawn: number
  /** The share of drawn cards nobody named. */
  unsolved: number
  /** The share of named cards named on their first clue. */
  firstClue: number
  /** Of the cards named, the mean share of their clues it took (1: the last clue). */
  meanDepth: number
  /** Per card: how often drawn, and the share of those nobody named. */
  draws: number[]
  missed: (number | null)[]
}

/**
 * Play the deck `games` times, one bot against `players - 1` others, from
 * fixed seeds: do the clues get the cards named, and not all at once?
 */
export function simulateMystery(cfg: MysteryConfig, { games = 300, players = 2 }: { games?: number; players?: number } = {}): MysteryRun {
  const draws = cfg.cards.map(() => 0)
  const misses = cfg.cards.map(() => 0)
  let drawn = 0
  let unsolved = 0
  let named = 0
  let first = 0
  let depth = 0
  for (let g = 1; g <= games; g++) {
    const r = playOutMystery(cfg, players, g * 7919)
    for (const x of r.solved) {
      drawn++
      draws[x.c]!++
      if (x.p < 0) {
        unsolved++
        misses[x.c]!++
      } else {
        named++
        if (x.at === 1) first++
        depth += x.of ? x.at / x.of : 1
      }
    }
  }
  const share = (a: number, b: number) => (b ? a / b : 0)
  return {
    games,
    drawn,
    unsolved: share(unsolved, drawn),
    firstClue: share(first, named),
    meanDepth: share(depth, named),
    draws,
    missed: draws.map((d, i) => (d ? misses[i]! / d : null)),
  }
}

/** Cards no clue tells apart: the same number on every stat and no written clues to separate them. */
export function mysteryTwins(cfg: MysteryConfig): [number, number][] {
  const pairs: [number, number][] = []
  for (let a = 0; a < cfg.cards.length; a++) {
    for (let b = a + 1; b < cfg.cards.length; b++) {
      if (cfg.written[a] || cfg.written[b]) continue
      if (cfg.cards[a]!.every((v, i) => v === cfg.cards[b]![i])) pairs.push([a, b])
    }
  }
  return pairs
}

export interface ParsedMystery extends ParsedDuel {
  raw: ParsedDuel['raw'] & { clues: number[] }
}

/**
 * The deck as the runtime reads it: the duel's deck markup inside
 * `.mystery`, with each card's written clues counted from its
 * `<ol class="c-clues">`. Null when the page has no `.mystery` with cards.
 */
export function parseMystery(html: string): ParsedMystery | null {
  const parsed = parseDuel(html, { root: 'mystery', result: 'm-result', legend: 'd-stats|m-stats' })
  if (!parsed) return null
  const clues = parsed.cards.map((c) => {
    const at = c.html.search(/<(ol|ul)\b[^>]*\sclass="(?:[^"]*\s)?c-clues(?:\s[^"]*)?"[^>]*>/i)
    if (at < 0) return 0
    const rest = c.html.slice(at)
    const close = rest.search(/<\/(?:ol|ul)>/i)
    const block = close >= 0 ? rest.slice(0, close) : rest
    return (block.match(/<li\b/gi) ?? []).length
  })
  return { ...parsed, raw: { ...parsed.raw, clues } }
}
