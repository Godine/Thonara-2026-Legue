import type { Shot } from '@/types/database'

export interface PlayerStats {
  shots: number
  potted: number     // total balls credited (own shots + opponent's foul-credited balls)
  ownPotted: number  // balls potted from own shots only (for accuracy calculations)
  lucky: number
  errors: number
}

export function getPlayerStats(shots: Shot[], playerId: string): PlayerStats {
  const mine = shots.filter(s => s.player_id === playerId)
  const theirs = shots.filter(s => s.player_id !== playerId)
  const ownPotted = mine.reduce((sum, s) => sum + (s.balls_potted ?? (s.potted ? 1 : 0)), 0)
  const credited = theirs.reduce((sum, s) => sum + (s.opponent_balls_potted ?? 0), 0)
  return {
    shots: mine.length,
    potted: ownPotted + credited,
    ownPotted,
    lucky: mine.filter(s => s.is_lucky).length,
    errors: mine.filter(s => s.is_error).length,
  }
}

export function pct(n: number, d: number): number {
  return d === 0 ? 0 : Math.round((n / d) * 100)
}

// Works on any array of games that has a winner_id field
export function longestStreak(games: { winner_id: string | null }[], playerId: string): number {
  let best = 0, cur = 0
  for (const g of games) {
    if (g.winner_id === playerId) { cur++; best = Math.max(best, cur) }
    else cur = 0
  }
  return best
}

export function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${m}:${s.toString().padStart(2, '0')}`
}

/** Returns a map of game_id → earliest shot created_at.
 *  Used to sort games by actual play order within a session, since all 6 games
 *  are inserted at the same moment when the session is created. */
export function buildFirstShotMap(shots: { game_id: string; created_at?: string }[]): Record<string, string> {
  const map: Record<string, string> = {}
  for (const s of shots) {
    if (!s.created_at) continue
    if (!map[s.game_id] || s.created_at < map[s.game_id]) {
      map[s.game_id] = s.created_at
    }
  }
  return map
}

type Orderable = {
  id: string
  game_number: number
  started_at?: string | null
  session?: { date?: string; season?: number } | null
}

/** When a game actually started: games.started_at (set by the database when the
 *  break is chosen or the first shot lands), else the first shot's time.
 *  Games are played in any order, so game_number is only the schedule slot. */
export function gameStartTime(g: Orderable, firstShotAt: Record<string, string>): string | undefined {
  return g.started_at ?? firstShotAt[g.id]
}

/** Sorts games chronologically: by session date, then by when each game started.
 *  Falls back to game_number only for games with no start time (results-only). */
export function sortGamesByPlayOrder<T extends Orderable>(games: T[], firstShotAt: Record<string, string> = {}): T[] {
  return [...games].sort((a, b) => {
    const da = a.session?.date ?? ''
    const db = b.session?.date ?? ''
    if (da !== db) return da.localeCompare(db)
    const ta = gameStartTime(a, firstShotAt)
    const tb = gameStartTime(b, firstShotAt)
    if (ta && tb) return new Date(ta).getTime() - new Date(tb).getTime()
    return a.game_number - b.game_number
  })
}

/** Position of each started game within its session's night (1 = first played). */
export function playPositionInSession<T extends Orderable & { session_id: string }>(
  games: T[],
  firstShotAt: Record<string, string>,
): Map<string, number> {
  const pos = new Map<string, number>()
  const seen: Record<string, number> = {}
  for (const g of sortGamesByPlayOrder(games, firstShotAt)) {
    if (!gameStartTime(g, firstShotAt)) continue
    seen[g.session_id] = (seen[g.session_id] ?? 0) + 1
    pos.set(g.id, seen[g.session_id])
  }
  return pos
}

