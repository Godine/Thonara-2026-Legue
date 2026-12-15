export const revalidate = 60

import { createClient } from '@/lib/supabase/server'
import { fetchCompletedGames, fetchAllShots } from '@/lib/queries'
import { parseSeasonParam } from '@/lib/season'
import SeasonSwitcher from '@/components/SeasonSwitcher'
import AchievementsClient from './AchievementsClient'

export default async function AchievementsPage({ searchParams }: { searchParams: { season?: string } }) {
  const season = parseSeasonParam(searchParams.season)
  const db = createClient()
  const [games, shots] = await Promise.all([
    fetchCompletedGames(db, season),
    fetchAllShots(db, season),
  ])

  return (
    <>
      <SeasonSwitcher season={season} basePath="/achievements" />
      <AchievementsClient games={games as any} shots={shots as any} season={season} />
    </>
  )
}
