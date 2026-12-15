import Link from 'next/link'
import { SEASON_YEARS, CURRENT_SEASON } from '@/lib/season'

export default function SeasonSwitcher({ season, basePath }: { season: number; basePath: string }) {
  return (
    <div className="max-w-lg mx-auto px-4 pt-4 flex items-center justify-end gap-2">
      <span className="font-body text-[10px] tracking-[0.3em] uppercase text-pool-chalk-dim mr-1">Season</span>
      {SEASON_YEARS.map(year => {
        const active = year === season
        return (
          <Link
            key={year}
            href={year === CURRENT_SEASON ? basePath : `${basePath}?season=${year}`}
            scroll={false}
            aria-current={active ? 'page' : undefined}
            className={`font-heading text-sm tracking-widest px-3 py-1 rounded-full border transition-colors ${
              active
                ? 'border-pool-gold/60 bg-pool-gold/10 text-pool-gold-light'
                : 'border-pool-border text-pool-chalk-dim hover:text-pool-chalk hover:border-pool-chalk/30'
            }`}
          >
            {year}
          </Link>
        )
      })}
    </div>
  )
}
