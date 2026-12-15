import type { SupabaseClient } from '@supabase/supabase-js'
import type { LeagueStanding } from '@/types/database'

// Without a season this reads the all-time league_standings view; with one it
// computes the same shape from that season's completed games.
export async function fetchStandings(db: SupabaseClient, season?: number): Promise<LeagueStanding[]> {
  if (season == null) {
    const { data } = await db.from('league_standings').select('*')
    return (data as LeagueStanding[]) ?? []
  }

  const [{ data: players }, { data: games }] = await Promise.all([
    db.from('players').select('id, username, display_name, ball_number, color'),
    db.from('games')
      .select('player1_id, player2_id, winner_id, session:sessions!inner (season)')
      .eq('is_complete', true)
      .eq('session.season', season),
  ])

  return ((players ?? []) as Omit<LeagueStanding, 'wins' | 'losses' | 'games_played'>[]).map(p => {
    let wins = 0, losses = 0, played = 0
    for (const g of (games ?? []) as { player1_id: string; player2_id: string; winner_id: string | null }[]) {
      if (g.player1_id !== p.id && g.player2_id !== p.id) continue
      played++
      if (g.winner_id === p.id) wins++
      else if (g.winner_id) losses++
    }
    return { ...p, wins, losses, games_played: played }
  })
}

export interface StandingBasic {
  username: string
  display_name: string
  wins: number
  losses: number
  games_played: number
}

export async function fetchStandingsBasic(db: SupabaseClient, season?: number): Promise<StandingBasic[]> {
  if (season != null) return fetchStandings(db, season)
  const { data } = await db
    .from('league_standings')
    .select('username, display_name, wins, losses, games_played')
  return (data as StandingBasic[]) ?? []
}
