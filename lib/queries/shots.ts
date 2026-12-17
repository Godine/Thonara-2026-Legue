import type { SupabaseClient } from '@supabase/supabase-js'
import type { Shot } from '@/types/database'

export type ShotInsert = Omit<Shot, 'id' | 'created_at'>

export async function fetchShotsForGame(db: SupabaseClient, gameId: string): Promise<Shot[]> {
  const { data } = await db
    .from('shots')
    .select('*')
    .eq('game_id', gameId)
    .order('shot_number', { ascending: true })
  return (data as Shot[]) ?? []
}

const SHOT_COLUMNS = 'id, game_id, player_id, potted, balls_potted, opponent_balls_potted, ball_color, is_lucky, is_error, shot_number, created_at'

// Supabase returns at most 1000 rows per request whatever .limit() asks for,
// so every multi-game shot query pages through with .range() until a short page.
const PAGE = 1000

async function fetchAllPages<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null }>): Promise<T[]> {
  const out: T[] = []
  for (let from = 0; ; from += PAGE) {
    const { data } = await page(from, from + PAGE - 1)
    const rows = data ?? []
    out.push(...rows)
    if (rows.length < PAGE) return out
  }
}

// Pass a season to limit results to shots from that season's sessions.
export async function fetchAllShots(db: SupabaseClient, season?: number): Promise<Shot[]> {
  if (season == null) {
    return fetchAllPages<Shot>((from, to) => db
      .from('shots')
      .select(SHOT_COLUMNS)
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .range(from, to) as any)
  }
  const rows = await fetchAllPages<any>((from, to) => db
    .from('shots')
    .select(`${SHOT_COLUMNS}, game:games!inner (session:sessions!inner (season))`)
    .eq('game.session.season', season)
    .order('created_at', { ascending: true })
    .order('id', { ascending: true })
    .range(from, to) as any)
  return rows.map(({ game: _game, ...shot }) => shot as Shot)
}

export async function fetchHistoricalShots(
  db: SupabaseClient,
  playerIds: string[],
  excludeGameId: string,
): Promise<{ player_id: string; potted: boolean; balls_potted: number }[]> {
  return fetchAllPages<{ player_id: string; potted: boolean; balls_potted: number }>((from, to) => db
    .from('shots')
    .select('player_id, potted, balls_potted')
    .in('player_id', playerIds)
    .neq('game_id', excludeGameId)
    .order('id', { ascending: true })
    .range(from, to) as any)
}

export async function insertShot(db: SupabaseClient, shot: ShotInsert) {
  await db.from('shots').insert(shot)
}

export async function insertShots(db: SupabaseClient, shots: ShotInsert[]) {
  await db.from('shots').insert(shots)
}

export async function deleteShot(db: SupabaseClient, shotId: string) {
  await db.from('shots').delete().eq('id', shotId)
}

export async function deleteShotsForGame(db: SupabaseClient, gameId: string) {
  await db.from('shots').delete().eq('game_id', gameId)
}

export async function deleteShotsForGames(db: SupabaseClient, gameIds: string[]) {
  await db.from('shots').delete().in('game_id', gameIds)
}
