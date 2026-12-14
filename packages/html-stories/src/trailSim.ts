/**
 * The trail game's rules, for the lint: read a trail page's board out of its
 * markup, and play it a few hundred times to see that it can be finished and
 * how long it takes.
 *
 * The rules themselves live in the runtime (../formats/trail.js, the `engine`
 * at its top), which is what readers play. `trailConfig` and `playOutTrail`
 * mirror its `config` and `playOut` exactly: same seed, same game.
 * src/trail.test.ts runs both and fails when they part, so a rule changed in
 * one must be changed in the other.
 */

/** A square as written on the page: `<li class="square" data-at …>`. */
export interface TrailSquareSpec {
  at: number
  /** `data-move="+6"`: squares forward (or back). */
  move: number | null
  /** `data-to="18"`: the square it sends a player to. */
  to: number | null
  /** `class="square question"` with an `<ol class="options">`. */
  question: boolean
  right: number | null
  wrong: number | null
  /** `data-skip`: turns missed (0: none). */
  skip: number
  again: boolean
}

export interface TrailRaw {
  size: number | null
  die: number | null
  exact: boolean
  skill: number | null
  squares: TrailSquareSpec[]
}

export type TrailSquare =
  | { kind: 'move'; to: number }
  | { kind: 'question'; right: number; wrong: number }
  | { kind: 'skip'; turns: number }
  | { kind: 'again' }

export interface TrailConfig {
  size: number
  die: number
  exact: boolean
  skill: number
  squares: Record<number, TrailSquare>
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
const int = (v: number | null | undefined, fallback: number) => (typeof v === 'number' && isFinite(v) ? Math.trunc(v) : fallback)
const has = (v: number | null | undefined): v is number => typeof v === 'number' && isFinite(v)

/** mulberry32: [next seed, a number in [0, 1)]. */
function rand(seed: number): [number, number] {
  const s = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(s ^ (s >>> 15), 1 | s)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return [s, ((t ^ (t >>> 14)) >>> 0) / 4294967296]
}

/**
 * The board the engine plays: the start and the finish have no effect, a
 * square has one (question, then move, skip, again), and a move that goes
 * nowhere is none.
 */
export function trailConfig(raw: TrailRaw): TrailConfig {
  let size = int(raw.size, 0)
  for (const s of raw.squares) if (int(s.at, 0) > size) size = int(s.at, 0)
  size = Math.max(2, size)
  const cfg: TrailConfig = {
    size,
    die: clamp(int(raw.die, 6), 2, 20),
    exact: raw.exact,
    skill: has(raw.skill) ? clamp(raw.skill, 0, 1) : 0.6,
    squares: {},
  }
  for (const s of raw.squares) {
    const at = int(s.at, 0)
    if (at <= 1 || at >= size || cfg.squares[at]) continue
    if (s.question) {
      cfg.squares[at] = { kind: 'question', right: int(s.right, 3), wrong: int(s.wrong, -2) }
    } else if (has(s.to) || has(s.move)) {
      const to = clamp(has(s.to) ? int(s.to, 0) : at + int(s.move, 0), 1, size)
      if (to !== at) cfg.squares[at] = { kind: 'move', to }
    } else if (s.skip) {
      cfg.squares[at] = { kind: 'skip', turns: clamp(int(s.skip, 1), 1, 3) }
    } else if (s.again) {
      cfg.squares[at] = { kind: 'again' }
    }
  }
  return cfg
}

export interface TrailGame {
  over: boolean
  rolls: number
  winner: number
  pos: number[]
}

/** A whole game from a seed, every question answered right `skill` of the time. */
export function playOutTrail(cfg: TrailConfig, players: number, seed: number, cap = 2000): TrailGame {
  const n = clamp(int(players, 2), 1, 8)
  const pos = Array<number>(n).fill(1)
  const skip = Array<number>(n).fill(0)
  const spent: Record<number, true> = {}
  let rng = int(seed, 1) >>> 0
  let turn = 0
  let rolls = 0
  let winner = -1
  const next = () => {
    const r = rand(rng)
    rng = r[0]
    return r[1]
  }
  const pass = () => {
    let p = (turn + 1) % n
    for (let guard = 0; skip[p]! > 0 && guard < 64; guard++) {
      skip[p]!--
      p = (p + 1) % n
    }
    turn = p
  }
  while (winner < 0 && rolls < cap) {
    const p = turn
    const v = 1 + Math.floor(next() * cfg.die)
    const from = pos[p]!
    let to = from + v
    let over = false
    if (to > cfg.size) {
      if (cfg.exact) {
        to = from
        over = true
      } else to = cfg.size
    }
    pos[p] = to
    rolls++
    if (to === cfg.size) {
      winner = p
      break
    }
    const sq = over ? undefined : cfg.squares[to]
    let again = false
    if (sq?.kind === 'move') {
      pos[p] = sq.to
      if (sq.to === cfg.size) {
        winner = p
        break
      }
    } else if (sq?.kind === 'skip') {
      skip[p]! += sq.turns
    } else if (sq?.kind === 'again') {
      again = true
    } else if (sq?.kind === 'question' && !spent[to]) {
      const ok = next() < cfg.skill
      const dest = clamp(to + (ok ? sq.right : sq.wrong), 1, cfg.size)
      spent[to] = true
      pos[p] = dest
      if (dest === cfg.size) {
        winner = p
        break
      }
    }
    if (!again) pass()
  }
  return { over: winner >= 0, rolls, winner, pos }
}

export interface TrailRun {
  games: number
  /** Share of games somebody finished before the cap, 0 to 1. */
  finished: number
  /** Rolls each player made in a typical game. */
  medianRolls: number
  /** …and in a long one (nine games in ten are shorter). */
  longRolls: number
}

/** Play the board `games` times with `players` players, from fixed seeds. */
export function simulateTrail(cfg: TrailConfig, { games = 300, players = 2, cap = 400 }: { games?: number; players?: number; cap?: number } = {}): TrailRun {
  const lengths: number[] = []
  let finished = 0
  for (let g = 1; g <= games; g++) {
    const r = playOutTrail(cfg, players, g * 7919, cap * players)
    if (r.over) finished++
    lengths.push(r.rolls / players)
  }
  lengths.sort((a, b) => a - b)
  return {
    games,
    finished: finished / games,
    medianRolls: lengths[Math.floor(games / 2)] ?? 0,
    longRolls: lengths[Math.floor(games * 0.9)] ?? 0,
  }
}

/** A square of the page, with the markup the lint reads its content from. */
export interface ParsedTrailSquare extends TrailSquareSpec {
  /** Its `data-at` was written (else it was numbered after the square before it). */
  numbered: boolean
  /** The square's opening tag. */
  tag: string
  /** From its opening tag to the next square's. */
  html: string
}

export interface ParsedTrail {
  raw: TrailRaw
  squares: ParsedTrailSquare[]
  /** Numbers written on more than one square (the runtime keeps the first). */
  duplicates: number[]
}

function attr(tag: string, name: string): string | null {
  const m = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i').exec(tag)
  return m ? (m[1] ?? m[2] ?? '') : null
}
function hasAttr(tag: string, name: string): boolean {
  return new RegExp(`\\s${name}(?=[\\s=>/])`, 'i').test(tag)
}
function num(tag: string, name: string): number | null {
  const v = parseFloat(attr(tag, name) ?? '')
  return isFinite(v) ? v : null
}

/**
 * The board as the runtime reads it from the DOM, read from the markup
 * instead: the `.trail` element's settings and every `<li class="square">`.
 * Null when the page has no `.trail` with squares.
 */
export function parseTrail(html: string): ParsedTrail | null {
  const markup = html.replace(/<script\b[\s\S]*?<\/script>/gi, '').replace(/<style\b[\s\S]*?<\/style>/gi, '').replace(/<!--[\s\S]*?-->/g, '')
  const trail = /<[a-z]+\b[^>]*\sclass="(?:[^"]*\s)?trail(?:\s[^"]*)?"[^>]*>/i.exec(markup)?.[0]
  if (!trail) return null
  // The squares end where the result screen starts.
  const end = markup.search(/<section\b[^>]*\sclass="(?:[^"]*\s)?t-result(?:\s[^"]*)?"/i)
  const body = end >= 0 ? markup.slice(0, end) : markup
  const chunks = body.split(/(?=<li\b[^>]*\sclass="(?:[^"]*\s)?square(?:\s[^"]*)?")/i).slice(1)
  if (!chunks.length) return null
  const squares: ParsedTrailSquare[] = []
  const seen = new Set<number>()
  const duplicates: number[] = []
  let at = 0
  for (const chunk of chunks) {
    const tag = /^<li\b[^>]*>/i.exec(chunk)?.[0] ?? ''
    const a = num(tag, 'data-at')
    const numbered = a !== null && a >= 1
    at = numbered ? Math.trunc(a) : at + 1
    if (seen.has(at)) {
      duplicates.push(at)
      continue
    }
    seen.add(at)
    squares.push({
      at,
      numbered,
      tag,
      html: chunk,
      move: num(tag, 'data-move'),
      to: num(tag, 'data-to'),
      question: /\sclass="(?:[^"]*\s)?question(?:\s[^"]*)?"/i.test(tag) && /<ol\b[^>]*\sclass="(?:[^"]*\s)?options(?:\s[^"]*)?"/i.test(chunk),
      right: num(tag, 'data-right'),
      wrong: num(tag, 'data-wrong'),
      skip: hasAttr(tag, 'data-skip') ? num(tag, 'data-skip') || 1 : 0,
      again: hasAttr(tag, 'data-again'),
    })
  }
  return {
    raw: { size: num(trail, 'data-squares'), die: num(trail, 'data-die'), exact: hasAttr(trail, 'data-exact'), skill: num(trail, 'data-bot'), squares },
    squares,
    duplicates,
  }
}
