/**
 * Short names and codes for a preview's tight layouts (table rows, race
 * legends, calendar notes). `entities.name` is football-data.org's full
 * registered name ("FC Internazionale Milano", "Club Atlético de Madrid"),
 * which neither fits nor reads the way a fan says it.
 */

/** Clubs whose everyday name isn't their registered name with the affixes dropped. */
const SHORT_NAME: Record<string, [name: string, code: string]> = {
  'manchester-city': ['Man City', 'MCI'],
  'manchester-united': ['Man Utd', 'MUN'],
  'tottenham-hotspur': ['Tottenham', 'TOT'],
  'newcastle-united': ['Newcastle', 'NEW'],
  'west-ham-united': ['West Ham', 'WHU'],
  'nottingham-forest': ['Nott’m Forest', 'NFO'],
  'wolverhampton-wanderers': ['Wolves', 'WOL'],
  'brighton-hove-albion': ['Brighton', 'BHA'],
  'crystal-palace': ['Crystal Palace', 'CRY'],
  'aston-villa': ['Aston Villa', 'AVL'],
  'leeds-united': ['Leeds', 'LEE'],
  'real-madrid': ['Real Madrid', 'RMA'],
  barcelona: ['Barcelona', 'BAR'],
  'club-atletico-de-madrid': ['Atlético', 'ATM'],
  'real-betis-balompie': ['Real Betis', 'BET'],
  'athletic-club': ['Athletic Club', 'ATH'],
  'real-sociedad-de-futbol': ['Real Sociedad', 'RSO'],
  'rayo-vallecano-de-madrid': ['Rayo', 'RAY'],
  'rc-celta-de-vigo': ['Celta', 'CEL'],
  'rcd-espanyol-de-barcelona': ['Espanyol', 'ESP'],
  'bayern-munchen': ['Bayern', 'FCB'],
  'borussia-dortmund': ['Dortmund', 'BVB'],
  'bayer-04-leverkusen': ['Leverkusen', 'B04'],
  'borussia-monchengladbach': ['Gladbach', 'BMG'],
  'eintracht-frankfurt': ['Frankfurt', 'SGE'],
  leipzig: ['RB Leipzig', 'RBL'],
  'internazionale-milano': ['Inter', 'INT'],
  milan: ['Milan', 'MIL'],
  juventus: ['Juventus', 'JUV'],
  napoli: ['Napoli', 'NAP'],
  roma: ['Roma', 'ROM'],
  'paris-saint-germain': ['PSG', 'PSG'],
  'olympique-de-marseille': ['Marseille', 'OM'],
  'olympique-lyonnais': ['Lyon', 'OL'],
  'racing-club-de-lens': ['Lens', 'RCL'],
  'lille-osc': ['Lille', 'LIL'],
  'sporting-clube-de-portugal': ['Sporting', 'SCP'],
  'sport-lisboa-e-benfica': ['Benfica', 'SLB'],
  'feyenoord-rotterdam': ['Feyenoord', 'FEY'],
  psv: ['PSV', 'PSV'],
  'bod-glimt': ['Bodø/Glimt', 'BOD'],
  'club-brugge-kv': ['Club Brugge', 'BRU'],
  'pae-aek': ['AEK Athens', 'AEK'],
};

/** Legal forms and prefixes that are not part of what a club is called. */
const AFFIX = new Set([
  'fc', 'cf', 'afc', 'ac', 'as', 'ss', 'ssc', 'sc', 'bc', 'sk', 'fk', 'kv', 'sv', 'cd', 'ud', 'rc', 'rcd', 'ca', 'us', 'aj', 'es',
  'ogc', 'osc', 'vfb', 'vfl', 'tsg', 'fsv', 'bsc', 'calcio', 'pae', 'if', 'bk', 'nk', 'gnk', 'hnk', 'sl', '1.', 'cfc', 'acf', 'ssd', 'aa',
]);

function strip(name: string): string {
  const words = name.split(/\s+/).filter(Boolean);
  const plain = (w: string) => w.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const kept = words.filter((w) => !AFFIX.has(plain(w)) && !/^\d{2,4}$/.test(w));
  return (kept.length ? kept : words).join(' ');
}

/** What a fan calls the club: "Arsenal FC" → "Arsenal", "FC Internazionale Milano" → "Inter". */
export function shortName(name: string, slug?: string | null): string {
  const known = slug ? SHORT_NAME[slug] : undefined;
  return known ? known[0] : strip(name);
}

/** Three capitals for the tightest spots: ARS, MCI, RMA. */
export function clubCode(name: string, slug?: string | null): string {
  const known = slug ? SHORT_NAME[slug] : undefined;
  if (known) return known[1];
  const letters = strip(name)
    .normalize('NFD')
    .replace(/[^A-Za-z ]/g, '');
  const words = letters.split(' ').filter(Boolean);
  // Two or three words read better as initials (West Bromwich Albion → WBA).
  if (words.length >= 3) return words.slice(0, 3).map((w) => w[0]).join('').toUpperCase();
  return letters.replace(/ /g, '').slice(0, 3).toUpperCase();
}

/** Competition names and codes as the app shows them (mirrors footshorts-viz competitionMeta). */
const COMPETITION: Record<string, [name: string, code: string, kind: 'league' | 'europe' | 'cup']> = {
  'premier-league': ['Premier League', 'PL', 'league'],
  'primera-division': ['La Liga', 'LAL', 'league'],
  bundesliga: ['Bundesliga', 'BL', 'league'],
  'serie-a': ['Serie A', 'SA', 'league'],
  'ligue-1': ['Ligue 1', 'L1', 'league'],
  eredivisie: ['Eredivisie', 'ERE', 'league'],
  'primeira-liga': ['Primeira Liga', 'LP', 'league'],
  championship: ['Championship', 'EFL', 'league'],
  'campeonato-brasileiro-serie-a': ['Brasileirão', 'BRA', 'league'],
  'champions-league': ['Champions League', 'UCL', 'europe'],
  'europa-league': ['Europa League', 'UEL', 'europe'],
  'conference-league': ['Conference League', 'UECL', 'europe'],
  'world-cup': ['World Cup', 'WC', 'cup'],
  'european-championship': ['Euros', 'EURO', 'cup'],
};

export function competitionName(slug: string, fallback?: string): string {
  return COMPETITION[slug]?.[0] ?? fallback ?? slug;
}

export function competitionCode(slug: string): string {
  const known = COMPETITION[slug]?.[1];
  if (known) return known;
  return slug.split('-').map((w) => w[0] ?? '').join('').slice(0, 4).toUpperCase();
}

/** How a team's game in this competition is drawn on its calendar. */
export function competitionKind(slug: string): 'league' | 'europe' | 'cup' {
  return COMPETITION[slug]?.[2] ?? (/cup|copa|pokal|coppa|coupe|trophy|shield/.test(slug) ? 'cup' : 'league');
}

/** Whether a competition's page gets the competition spread (table phase plus knockouts) rather than the league one. */
export function isCupCompetition(slug: string): boolean {
  return competitionKind(slug) !== 'league';
}

export function ordinal(n: number): string {
  const tail = n % 100;
  if (tail >= 11 && tail <= 13) return `${n}th`;
  return `${n}${['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
}

/** "26-27" → "2026/27"; "2026" stays. */
export function seasonLabel(season: string): string {
  const m = /^(\d{2})-(\d{2})$/.exec(season.trim());
  return m ? `20${m[1]}/${m[2]}` : season;
}
