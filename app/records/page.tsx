export const revalidate = 60

import { createClient } from '@/lib/supabase/server'
import { fetchCompletedGames } from '@/lib/queries/games'
import { fetchAllShots } from '@/lib/queries/shots'
import { parseSeasonParam } from '@/lib/season'
import SeasonSwitcher from '@/components/SeasonSwitcher'
import RecordsClient from './RecordsClient'

export default async function RecordsPage({ searchParams }: { searchParams: { season?: string } }) {
  const season = parseSeasonParam(searchParams.season)
  const db = createClient()
  const [games, shots] = await Promise.all([
    fetchCompletedGames(db, season),
    fetchAllShots(db, season),
  ])

  return (
    <>
      <SeasonSwitcher season={season} basePath="/records" />
      <RecordsClient games={games as any} shots={shots as any} season={season} />
    </>
  )
}
