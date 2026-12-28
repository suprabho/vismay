/**
 * The card duel's rules, for the lint: read a duel page's deck out of its
 * markup, and play it a few hundred times to see that no single card or stat
 * wins everything.
 *
 * The rules themselves live in the runtime (../formats/duel.js, the `engine`
 * at its top), which is what readers play. `duelConfig` and `playOutDuel`
 * mirror its `config` and `playOut` exactly: same seed, same game.
 * src/duel.test.ts runs both and fails when they part, so a rule changed in
 * one must be changed in the other.
 */

export interface DuelRaw {
  /** The stats, in the order a card lists them; `low`: the lower number wins. */
  stats: { key: string; low: boolean }[]
  /** A card a row: its number for each stat, null where it has none. */
  cards: (number | null)[][]
  /** `data-rounds` on `.duel`: the last round (null: the engine picks). */
  rounds: number | null
  /** `data-bot`: how often a bot calls its card's best stat. */
  skill: number | null
}

export interface DuelConfig {
  stats: { low: boolean }[]
  cards: (number | null)[][]
  rounds: number
  skill: number
  /** `edge[c][s]`: the share of the rest of the deck card c beats on stat s (a tie counts half). */
  edge: number[][]
}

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

/** 1: a beats b, -1: b beats a, 0: level. A card with no number loses to one that has it. */
export function compareStat(low: boolean, a: number | null, b: number | null): number {
  if (a === null || b === null) return a === b ? 0 : a === null ? -1 : 1
  if (a === b) return 0
  return a > b !== low ? 1 : -1
}

/** The deck the engine plays. */
export function duelConfig(raw: DuelRaw): DuelConfig {
  const stats = raw.stats.map((s) => ({ low: !!s.low }))
  const cards = raw.cards.map((c) => stats.map((_, i) => num(c[i])))
  const edge = cards.map((v, c) =>
    stats.map((s, i) => {
      let pts = 0
      for (let k = 0; k < cards.length; k++) {
        if (k === c) continue
        const r = compareStat(s.low, v[i]!, cards[k]![i]!)
        pts += r > 0 ? 2 : r === 0 ? 1 : 0
      }
      return cards.length > 1 ? pts / (2 * (cards.length - 1)) : 0
    }),
  )
  return {
    stats,
    cards,
    rounds: clamp(int(raw.rounds, 0), 0, 200),
    skill: typeof raw.skill === 'number' && isFinite(raw.skill) ? clamp(raw.skill, 0, 1) : 0.75,
    edge,
  }
}

export interface DuelGame {
  rounds: number
  /** The player with the most cards at the end (level on cards: the most rounds won), or -1 for a draw. */
  winner: number
  tied: number[]
  counts: number[]
  /** It ended because everyone else ran out of cards, not at the last round. */
  knockout: boolean
  /** Rounds that were level, and rounds whoever called won. */
  ties: number
  ledWon: number
  /** Times each stat was called; times each card was played, and won a round. */
  calls: number[]
  plays: number[]
  wins: number[]
}

/** A whole game from a seed, every call made by the bot rule. */
export function playOutDuel(cfg: DuelConfig, players: number, seed: number): DuelGame {
  const n = clamp(int(players, 2), 2, 4)
  const N = cfg.cards.length
  const k = cfg.stats.length
  let rng = int(seed, 1) >>> 0
  const next = () => {
    const r = rand(rng)
    rng = r[0]
    return r[1]
  }
  const deck = Array.from({ length: N }, (_, i) => i)
  for (let i = N - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1))
    const t = deck[i]!
    deck[i] = deck[j]!
    deck[j] = t
  }
  const per = Math.floor(N / n)
  const hands: number[][] = Array.from({ length: n }, () => [])
  for (let i = 0; i < per * n; i++) hands[i % n]!.push(deck[i]!)
  const cap = cfg.rounds || clamp(2 * per, 8, 40) | 1
  const calls = Array<number>(k).fill(0)
  const plays = Array<number>(N).fill(0)
  const wins = Array<number>(N).fill(0)
  const won = Array<number>(n).fill(0)
  let pot: number[] = []
  let lead = 0
  let round = 0
  let ties = 0
  let ledWon = 0
  let winner = -1
  let tied: number[] = []
  let knockout = false
  let over = !(per && k)
  while (!over) {
    const u = next()
    const e = cfg.edge[hands[lead]![0]!]!
    let best = 0
    for (let i = 1; i < k; i++) if (e[i]! > e[best]!) best = i
    const stat = u < cfg.skill ? best : Math.min(k - 1, Math.floor(((u - cfg.skill) / (1 - cfg.skill || 1)) * k))
    calls[stat]!++
    const low = cfg.stats[stat]!.low
    const played: { p: number; c: number; v: number | null }[] = []
    for (let p = 0; p < n; p++) {
      if (!hands[p]!.length) continue
      const c = hands[p]!.shift()!
      plays[c]!++
      played.push({ p, c, v: cfg.cards[c]![stat]! })
    }
    let top: typeof played = []
    for (const x of played) {
      const d = top.length ? compareStat(low, x.v, top[0]!.v) : 1
      if (d > 0) top = [x]
      else if (d === 0) top.push(x)
    }
    round++
    if (top.length === 1) {
      const w = top[0]!.p
      hands[w]!.push(top[0]!.c, ...played.filter((x) => x.p !== w).map((x) => x.c), ...pot)
      pot = []
      wins[top[0]!.c]!++
      won[w]!++
      if (w === lead) ledWon++
      lead = w
    } else {
      pot.push(...played.map((x) => x.c))
      ties++
    }
    const alive = hands.filter((h) => h.length).length
    if (alive <= 1 || round >= cap) {
      // most cards; level on cards, most rounds won
      let holders: number[] = []
      for (let p = 0; p < n; p++) {
        const d = holders.length ? hands[p]!.length - hands[holders[0]!]!.length || won[p]! - won[holders[0]!]! : 1
        if (d > 0) holders = [p]
        else if (d === 0) holders.push(p)
      }
      if (holders.length === 1) {
        winner = holders[0]!
        knockout = alive <= 1
      } else tied = holders
      over = true
    } else {
      for (let guard = 0; !hands[lead]!.length && guard < 8; guard++) lead = (lead + 1) % n
    }
  }
  return { rounds: round, winner, tied, counts: hands.map((h) => h.length), knockout, ties, ledWon, calls, plays, wins }
}

export interface DuelRun {
  games: number
  /** Rounds in a typical game. */
  medianRounds: number
  /** Share of games that ended level, and that ended before the last round. */
  draws: number
  knockouts: number
  /** Share of rounds that were level, and that went to whoever called. */
  tieRounds: number
  ledWon: number
  /** Share of all calls that named each stat. */
  calls: number[]
  /** Share of the rounds each card was played in that it won (null: never played). */
  cardWins: (number | null)[]
  plays: number[]
}

/** Play the deck `games` times with `players` players, from fixed seeds. */
export function simulateDuel(cfg: DuelConfig, { games = 300, players = 2 }: { games?: number; players?: number } = {}): DuelRun {
  const lengths: number[] = []
  const calls = cfg.stats.map(() => 0)
  const plays = cfg.cards.map(() => 0)
  const wins = cfg.cards.map(() => 0)
  let draws = 0
  let knockouts = 0
  let ties = 0
  let ledWon = 0
  let rounds = 0
  for (let g = 1; g <= games; g++) {
    const r = playOutDuel(cfg, players, g * 7919)
    lengths.push(r.rounds)
    rounds += r.rounds
    ties += r.ties
    ledWon += r.ledWon
    if (r.winner < 0) draws++
    if (r.knockout) knockouts++
    r.calls.forEach((c, i) => (calls[i]! += c))
    r.plays.forEach((c, i) => (plays[i]! += c))
    r.wins.forEach((c, i) => (wins[i]! += c))
  }
  lengths.sort((a, b) => a - b)
  const share = (a: number, b: number) => (b ? a / b : 0)
  return {
    games,
    medianRounds: lengths[Math.floor(games / 2)] ?? 0,
    draws: share(draws, games),
    knockouts: share(knockouts, games),
    tieRounds: share(ties, rounds),
    ledWon: share(ledWon, rounds),
    calls: calls.map((c) => share(c, rounds)),
    cardWins: wins.map((w, i) => (plays[i] ? w / plays[i]! : null)),
    plays,
  }
}

/**
 * How alike two stats rank the deck, -1 to 1 (Spearman, on each stat's own
 * "better" direction): near 1, choosing between them is no choice.
 */
export function statAgreement(cfg: DuelConfig, a: number, b: number): number {
  const N = cfg.cards.length
  if (N < 3) return 0
  // a card's rank on a stat: how many cards it beats, a tie counting half (`edge`, unscaled)
  const x = cfg.edge.map((e) => e[a]!)
  const y = cfg.edge.map((e) => e[b]!)
  const mean = (v: number[]) => v.reduce((s, n) => s + n, 0) / v.length
  const mx = mean(x)
  const my = mean(y)
  let sxy = 0
  let sxx = 0
  let syy = 0
  for (let i = 0; i < N; i++) {
    sxy += (x[i]! - mx) * (y[i]! - my)
    sxx += (x[i]! - mx) ** 2
    syy += (y[i]! - my) ** 2
  }
  return sxx && syy ? sxy / Math.sqrt(sxx * syy) : 0
}

/** The share of pairs of cards that are level on a stat. */
export function statTies(cfg: DuelConfig, stat: number): number {
  const N = cfg.cards.length
  let level = 0
  let pairs = 0
  for (let i = 0; i < N; i++) {
    for (let j = i + 1; j < N; j++) {
      pairs++
      if (compareStat(cfg.stats[stat]!.low, cfg.cards[i]![stat]!, cfg.cards[j]![stat]!) === 0) level++
    }
  }
  return pairs ? level / pairs : 0
}

/** A stat as the page's `.d-stats` names it. */
export interface ParsedDuelStat {
  key: string
  low: boolean
  label: string
}

/** A card of the page, with the markup the lint reads its content from. */
export interface ParsedDuelCard {
  /** Its heading (or data-name), else "Card N". */
  name: string
  named: boolean
  /** The card's opening tag. */
  tag: string
  /** From its opening tag to the next card's. */
  html: string
  /** The number it gives each stat it lists, by key (null: not a number). */
  values: Record<string, number | null>
}

export interface ParsedDuel {
  raw: DuelRaw
  stats: ParsedDuelStat[]
  /** The page names its stats in a `.d-stats` list (else they come from the first card). */
  legend: boolean
  cards: ParsedDuelCard[]
}

function attr(tag: string, name: string): string | null {
  const m = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i').exec(tag)
  return m ? (m[1] ?? m[2] ?? '') : null
}
function hasAttr(tag: string, name: string): boolean {
  return new RegExp(`\\s${name}(?=[\\s=>/])`, 'i').test(tag)
}
function numAttr(tag: string, name: string): number | null {
  const v = parseFloat(attr(tag, name) ?? '')
  return isFinite(v) ? v : null
}
function text(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;|&#xa0;/gi, ' ')
    .replace(/&minus;|&#8722;|&#x2212;/gi, '−')
    .replace(/&amp;/g, '&')
    .replace(/&rsquo;|&#8217;/g, '’')
    .replace(/\s+/g, ' ')
    .trim()
}

/** The number a stat compares: its data-value, else the first number in its text (as the runtime reads it). */
function statNumber(tag: string, inner: string): number | null {
  const a = attr(tag, 'data-value')
  if (a !== null) {
    const v = parseFloat(a)
    return isFinite(v) ? v : null
  }
  const m = /-?\d+(?:\.\d+)?/.exec(
    text(inner)
      .replace(/−/g, '-')
      .replace(/[,\s   ]/g, ''),
  )
  return m ? parseFloat(m[0]) : null
}

const CLASS = (name: string) => `\\sclass="(?:[^"]*\\s)?(?:${name})(?:\\s[^"]*)?"`

/**
 * The deck as the runtime reads it from the DOM, read from the markup
 * instead: the `.duel` element's settings, the `.d-stats` legend and every
 * `<li class="card">`. Null when the page has no `.duel` with cards.
 * `game` names the classes of another game dealt from the same deck markup
 * (the mystery: .mystery, .m-result, .d-stats or .m-stats).
 */
export function parseDuel(html: string, game: { root: string; result: string; legend: string } = { root: 'duel', result: 'd-result', legend: 'd-stats' }): ParsedDuel | null {
  const markup = html.replace(/<script\b[\s\S]*?<\/script>/gi, '').replace(/<style\b[\s\S]*?<\/style>/gi, '').replace(/<!--[\s\S]*?-->/g, '')
  const duel = new RegExp(`<[a-z]+\\b[^>]*${CLASS(game.root)}[^>]*>`, 'i').exec(markup)?.[0]
  if (!duel) return null
  // The cards end where the result screen starts.
  const end = markup.search(new RegExp(`<section\\b[^>]*${CLASS(game.result)}`, 'i'))
  const body = end >= 0 ? markup.slice(0, end) : markup
  const chunks = body.split(new RegExp(`(?=<li\\b[^>]*${CLASS('card')})`, 'i')).slice(1)
  if (!chunks.length) return null

  // The legend: every [data-stat] inside the .d-stats list, first one wins.
  const stats: ParsedDuelStat[] = []
  const seen = new Set<string>()
  const legendAt = markup.search(new RegExp(`<(?:ul|ol|dl|div)\\b[^>]*${CLASS(game.legend)}`, 'i'))
  if (legendAt >= 0) {
    const rest = markup.slice(legendAt)
    const close = rest.search(/<\/(?:ul|ol|dl)>/i)
    const block = close >= 0 ? rest.slice(0, close) : rest
    for (const m of block.matchAll(/<([a-z]+)\b[^>]*\sdata-stat\s*=[^>]*>([\s\S]*?)(?=<\/\1>)/gi)) {
      const tag = m[0].slice(0, m[0].indexOf('>') + 1)
      const key = (attr(tag, 'data-stat') ?? '').trim()
      if (!key || seen.has(key)) continue
      seen.add(key)
      const bold = /<(b|strong|dfn)\b[^>]*>([\s\S]*?)<\/\1>/i.exec(m[2] ?? '')
      stats.push({ key, low: hasAttr(tag, 'data-low'), label: attr(tag, 'data-label') || (bold ? text(bold[2] ?? '') : '') })
    }
  }
  const legend = stats.length > 0

  const dtLabel: Record<string, string> = {}
  const cards: ParsedDuelCard[] = chunks.map((chunk, i) => {
    const tag = /^<li\b[^>]*>/i.exec(chunk)?.[0] ?? ''
    const values: Record<string, number | null> = {}
    for (const m of chunk.slice(tag.length).matchAll(/(?:<dt\b[^>]*>([\s\S]*?)<\/dt>\s*)?(<([a-z]+)\b[^>]*\sdata-stat\s*=[^>]*>)([\s\S]*?)<\/\3>/gi)) {
      const key = (attr(m[2]!, 'data-stat') ?? '').trim()
      if (!key || key in values) continue
      values[key] = statNumber(m[2]!, m[4] ?? '')
      if (!dtLabel[key] && m[1]) dtLabel[key] = text(m[1])
    }
    const heading = /<h[1-4]\b[^>]*>([\s\S]*?)<\/h[1-4]>/i.exec(chunk)
    const name = attr(tag, 'data-name') || (heading ? text(heading[1] ?? '') : '')
    return { name: name || `Card ${i + 1}`, named: !!name, tag, html: chunk, values }
  })
  if (!legend) for (const key of Object.keys(cards[0]!.values)) stats.push({ key, low: false, label: '' })
  for (const s of stats) if (!s.label) s.label = dtLabel[s.key] || s.key

  return {
    raw: {
      stats: stats.map((s) => ({ key: s.key, low: s.low })),
      cards: cards.map((c) => stats.map((s) => c.values[s.key] ?? null)),
      rounds: numAttr(duel, 'data-rounds'),
      skill: numAttr(duel, 'data-bot'),
    },
    stats,
    legend,
    cards,
  }
}
