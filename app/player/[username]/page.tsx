export const revalidate = 60

import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { fetchCompletedGames, fetchAllShots } from '@/lib/queries'
import { PLAYERS, type PlayerUsername } from '@/lib/game-config'
import { parseSeasonParam } from '@/lib/season'
import SeasonSwitcher from '@/components/SeasonSwitcher'
import PlayerProfileClient from './PlayerProfileClient'

export default async function PlayerProfilePage({
  params,
  searchParams,
}: {
  params: { username: string }
  searchParams: { season?: string }
}) {
  const { username } = params
  if (!PLAYERS.includes(username as PlayerUsername)) notFound()

  const season = parseSeasonParam(searchParams.season)
  const db = createClient()
  const [games, shots] = await Promise.all([
    fetchCompletedGames(db, season),
    fetchAllShots(db, season),
  ])

  return (
    <>
      <SeasonSwitcher season={season} basePath={`/player/${username}`} />
      <PlayerProfileClient
        username={username as PlayerUsername}
        games={games as any}
        shots={shots as any}
      />
    </>
  )
}
