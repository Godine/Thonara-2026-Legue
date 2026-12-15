'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { PLAYER_STYLES, type PlayerUsername } from '@/lib/game-config'
import { getStoredPlayer, PLAYER_CHANGED_EVENT } from '@/components/PlayerGate'
import type { LeagueStanding } from '@/types/database'

export default function HomeHero({ standings, season }: { standings: LeagueStanding[]; season: number }) {
  const [me, setMe] = useState<PlayerUsername | null>(null)

  useEffect(() => {
    const read = () => setMe(getStoredPlayer())
    read()
    window.addEventListener(PLAYER_CHANGED_EVENT, read)
    return () => window.removeEventListener(PLAYER_CHANGED_EVENT, read)
  }, [])

  const sorted = [...standings].sort((a, b) => b.wins - a.wins)
  const anyPlayed = sorted.some(s => s.games_played > 0)
  const focus = sorted.find(s => s.username === me) ?? sorted[0]
  const rank = focus ? sorted.findIndex(s => s.username === focus.username) : -1
  const leaderWins = sorted[0]?.wins ?? 0
  const runnerUpWins = sorted[1]?.wins ?? 0

  let chip = `Season ${season}`
  if (focus && anyPlayed) {
    if (rank === 0 && focus.wins > runnerUpWins) chip = `Leading by ${focus.wins - runnerUpWins}`
    else if (focus.wins === leaderWins) chip = 'Tied for first'
    else chip = `#${rank + 1} · ${leaderWins - focus.wins} behind`
  } else if (!anyPlayed) {
    chip = `Season ${season} · day one`
  }

  const winRate = focus && focus.games_played > 0 ? Math.round((focus.wins / focus.games_played) * 100) : 0
  const name = me ? PLAYER_STYLES[me].label : null

  return (
    <section className="px-4 pt-6 pb-4 space-y-3">
      <p className="font-body text-[15px] font-light leading-snug text-pool-chalk-dim">
        {name ? <span className="font-medium text-pool-chalk">Hi {name}! </span> : null}
        {name ? 'Welcome back to' : 'Welcome to'}
        <br />Thonara League · Season {season}
      </p>

      {focus && (
        <Link
          href={`/player/${focus.username}`}
          className="block bg-pool-surface border border-pool-border rounded-3xl px-5 pt-5 pb-4 text-center transition-transform active:scale-[0.99]"
        >
          <span className="chip-gold inline-block rounded-[10px] px-3 py-1 text-[13px] font-semibold">{chip}</span>
          <p className="mt-1 flex items-baseline justify-center gap-2">
            <span className="text-[84px] font-medium leading-none tracking-[-3px] tabular-nums">{focus.wins}</span>
            <span className="text-xl text-pool-chalk-dim">{focus.wins === 1 ? 'win' : 'wins'}</span>
          </p>
          <span className="mt-2 inline-block rounded-full bg-pool-bg/60 px-4 py-2 text-[13px] text-pool-chalk-dim">
            {me ? '' : `${focus.display_name} · `}
            <span className="font-medium text-pool-chalk">
              {focus.wins}W · {focus.losses}L · {winRate}% win rate
            </span>
          </span>
        </Link>
      )}

      <div className="grid grid-cols-[minmax(0,1fr)_76px_minmax(0,1fr)] items-center gap-2.5">
        <Link
          href="/history"
          className="bg-pool-surface border border-pool-border rounded-[26px] h-[72px] flex flex-col items-center justify-center gap-1 text-base text-pool-chalk active:scale-[0.97] transition-transform"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5" /><path d="M12 7v5l3 2" /></svg>
          History
        </Link>
        <Link
          href="/session/new"
          aria-label="Rack 'em up — start a new session"
          className="w-[76px] h-[76px] rounded-full flex items-center justify-center active:scale-[0.95] transition-transform"
          style={{ background: 'var(--ink)', color: 'var(--ink-text)', boxShadow: '0 10px 24px rgba(17,20,24,0.25)' }}
        >
          <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.4-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z" /></svg>
        </Link>
        <Link
          href="/rules"
          className="bg-pool-surface border border-pool-border rounded-[26px] h-[72px] flex flex-col items-center justify-center gap-1 text-base text-pool-chalk active:scale-[0.97] transition-transform"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 19.5V5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2" /><path d="M9 7h6" /><path d="M9 11h6" /></svg>
          Rules
        </Link>
      </div>
    </section>
  )
}
