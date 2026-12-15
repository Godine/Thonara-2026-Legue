import { createClient } from '@/lib/supabase/server'
import { fetchCompletedGames } from '@/lib/queries/games'
import { fetchAllShots } from '@/lib/queries/shots'
import { parseSeasonParam } from '@/lib/season'
import SeasonSwitcher from '@/components/SeasonSwitcher'
import PredictionsClient from './PredictionsClient'

export const revalidate = 60

export default async function PredictionsPage({ searchParams }: { searchParams: { season?: string } }) {
  const season = parseSeasonParam(searchParams.season)
  const db = createClient()
  const [games, shots] = await Promise.all([
    fetchCompletedGames(db, season),
    fetchAllShots(db, season),
  ])
  return (
    <>
      <SeasonSwitcher season={season} basePath="/predictions" />
      <PredictionsClient games={games} shots={shots} season={season} />
    </>
  )
}
