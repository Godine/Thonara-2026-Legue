export type RulesetId = 'house-2026' | 'supreme'

export interface Ruleset {
  id: RulesetId
  name: string
  foulAward: 'two-shots' | 'ball-in-hand'
  foulSummary: string
}

export const RULESETS: Record<RulesetId, Ruleset> = {
  'house-2026': {
    id: 'house-2026',
    name: 'House rules',
    foulAward: 'two-shots',
    foulSummary: 'Turn switches — opponent gets 2 shots.',
  },
  supreme: {
    id: 'supreme',
    name: 'Supreme Pool rules',
    foulAward: 'ball-in-hand',
    foulSummary: 'Opponent gets ball in hand anywhere — one visit.',
  },
}

export interface SeasonConfig {
  year: number
  gameLimit: number
  rules: RulesetId
}

export const SEASONS: Record<number, SeasonConfig> = {
  2026: { year: 2026, gameLimit: 100, rules: 'house-2026' },
  2027: { year: 2027, gameLimit: 99,  rules: 'supreme' },
}

export const CURRENT_SEASON = 2027

export const SEASON_YEARS = Object.keys(SEASONS).map(Number).sort((a, b) => b - a)

export function getSeason(year?: number | null): SeasonConfig {
  return SEASONS[year ?? CURRENT_SEASON] ?? SEASONS[CURRENT_SEASON]
}

// Games with no season (e.g. data loaded before the season column existed) are 2026.
export function rulesForSeason(year?: number | null): Ruleset {
  return RULESETS[(year != null ? SEASONS[year] : SEASONS[2026])?.rules ?? 'house-2026']
}

export function seasonHref(path: string, season: number): string {
  return season === CURRENT_SEASON ? path : `${path}?season=${season}`
}

export function parseSeasonParam(value: string | string[] | undefined): number {
  const n = Number(Array.isArray(value) ? value[0] : value)
  return SEASONS[n] ? n : CURRENT_SEASON
}

export interface SeasonProgress {
  played: number
  limit: number
  remaining: number
  pct: number
  isComplete: boolean
}

export function computeSeasonProgress(played: number, season: number = CURRENT_SEASON): SeasonProgress {
  const limit = getSeason(season).gameLimit
  return {
    played,
    limit,
    remaining: Math.max(0, limit - played),
    pct: Math.min(100, (played / limit) * 100),
    isComplete: played >= limit,
  }
}
