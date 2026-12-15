import { getSeason, parseSeasonParam, RULESETS, type RulesetId } from '@/lib/season'
import SeasonSwitcher from '@/components/SeasonSwitcher'

export default function RulesPage({ searchParams }: { searchParams: { season?: string } }) {
  const season = parseSeasonParam(searchParams.season)
  const config = getSeason(season)
  const book = RULEBOOKS[config.rules]

  return (
    <>
      <SeasonSwitcher season={season} basePath="/rules" />
      <div className="max-w-lg mx-auto px-4 py-6 animate-fade-in">
        <div className="mb-6">
          <p className="font-body text-xs tracking-widest uppercase text-pool-chalk-dim mb-1">Season {season} · Reference</p>
          <h1 className="font-heading text-4xl tracking-wider text-pool-chalk">{book.title}</h1>
          <p className="font-body text-sm text-pool-chalk-dim mt-1">{book.subtitle}</p>
          <div className="mt-2 h-px bg-gradient-to-r from-pool-gold/40 to-transparent" />
        </div>

        <div className="mb-4 bg-pool-surface border border-pool-gold/30 rounded-2xl p-4">
          <p className="font-heading text-sm tracking-widest text-pool-gold mb-1">{book.headline.title}</p>
          <p className="font-body text-sm text-pool-chalk leading-relaxed">{book.headline.body}</p>
          <p className="font-body text-xs text-pool-chalk-dim mt-2">
            League: {config.gameLimit} games to crown the Season {season} champion · {RULESETS[config.rules].name}
          </p>
        </div>

        <div className="space-y-4">
          {book.sections.map(section => (
            <div key={section.title} className="bg-pool-surface rounded-2xl border border-pool-border overflow-hidden">
              <div className="px-4 py-3 border-b border-pool-border flex items-center gap-3">
                <span className="text-xl">{section.icon}</span>
                <p className="font-heading text-base tracking-widest text-pool-chalk">{section.title}</p>
              </div>
              <ul className="divide-y divide-pool-border/50">
                {section.rules.map((rule, i) => (
                  <li key={i} className="px-4 py-3 flex gap-3">
                    <span className="text-pool-gold font-heading text-sm shrink-0 mt-0.5">·</span>
                    <p className="font-body text-sm text-pool-chalk leading-relaxed">{rule}</p>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="mt-4 bg-pool-gold/10 border border-pool-gold/30 rounded-2xl p-4">
          <p className="font-heading text-sm tracking-widest text-pool-gold mb-3">⚡ QUICK REFERENCE</p>
          <div className="grid grid-cols-2 gap-2 text-xs font-body">
            {book.quickRef.map(item => (
              <div key={item.label} className="flex items-start gap-2">
                <span className="text-pool-gold shrink-0">{item.icon}</span>
                <div>
                  <p className="text-pool-chalk font-semibold">{item.label}</p>
                  <p className="text-pool-chalk-dim">{item.value}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {book.footnote && (
          <p className="mt-4 font-body text-[11px] text-pool-chalk-dim leading-relaxed text-center">{book.footnote}</p>
        )}
      </div>
    </>
  )
}

interface Rulebook {
  title: string
  subtitle: string
  headline: { title: string; body: string }
  sections: { icon: string; title: string; rules: string[] }[]
  quickRef: { icon: string; label: string; value: string }[]
  footnote?: string
}

const RULEBOOKS: Record<RulesetId, Rulebook> = {
  supreme: {
    title: 'SUPREME RULES',
    subtitle: 'English 8-ball — reds & yellows, Supreme Pool rules',
    headline: {
      title: '✋ WHAT CHANGED FROM 2026',
      body: 'No more two shots. Every foul gives your opponent ball in hand anywhere on the table for one normal visit. The app flags it on their card as “BALL IN HAND”.',
    },
    sections: [
      {
        icon: '🎱',
        title: 'THE BREAK',
        rules: [
          'Breaks alternate between frames. The cue ball may be placed anywhere behind the baulk line.',
          'A legal break pots at least one ball, or drives at least four object balls to a cushion. Failing to make a legal break is a foul: the balls are re-racked and the opponent breaks.',
          'Potting the cue ball on the break is a foul — the opponent gets ball in hand.',
          'Potting the black on the break is not a win or a loss: the balls are re-racked and the same player breaks again.',
          'The table is always open after the break, even if balls were potted.',
        ],
      },
      {
        icon: '🔴',
        title: 'OPEN TABLE & GROUPS',
        rules: [
          'On an open table you may hit any red or yellow first, but never the black.',
          'The first ball potted legally after the break decides your group (reds or yellows) for the rest of the frame.',
          'Once groups are decided, you must hit one of your own balls first on every shot.',
        ],
      },
      {
        icon: '⚠️',
        title: 'FOULS',
        rules: [
          'Potting the cue ball (in-off), or the cue ball leaving the table.',
          'Failing to hit one of your own balls first (or the black, when you are on the black).',
          'Hitting the black first while you still have group balls on the table.',
          'Potting any of your opponent’s balls.',
          'No ball potted and no ball reaching a cushion after the cue ball makes contact.',
          'Any ball leaving the table.',
          'Touching any ball with your hand, clothing or cue — other than the cue tip striking the cue ball once.',
          'Jump shots, push shots and double hits.',
          'Playing with both feet off the floor, out of turn, or before all balls have stopped.',
        ],
      },
      {
        icon: '✋',
        title: 'BALL IN HAND',
        rules: [
          'After any foul the incoming player places the cue ball anywhere on the table.',
          'They get one visit only: keep shooting while you pot legally, and the turn passes on your first miss. There is no two-shot rule and no free shot.',
          'With ball in hand you may play in any direction and at any of your own balls (or the black, if you are on it).',
          'Deliberately placing the cue ball to force a stalemate or re-rack is itself a foul.',
        ],
      },
      {
        icon: '🖤',
        title: 'THE BLACK',
        rules: [
          'You may only play the black once all seven of your group balls are off the table.',
          'Call the pocket before playing the black. Potting it in any other pocket loses the frame.',
          'A foul while on the black that does not pot it is a normal foul — your opponent gets ball in hand.',
        ],
      },
      {
        icon: '❌',
        title: 'LOSS OF FRAME',
        rules: [
          'Potting the black before your group is cleared.',
          'Potting the black on a foul shot — including going in-off on the same shot.',
          'Potting the black in a pocket you did not call.',
          'Knocking the black off the table.',
        ],
      },
      {
        icon: '🏆',
        title: 'WINNING',
        rules: [
          'Clear your seven, then pot the black legally in the called pocket.',
          'In our league each frame won is 1 point. First to the most wins after 99 games is the Season 2027 champion.',
          'ELO, records and badges all start fresh for the new season. Season 2026 stats stay one tap away under the 2026 switch.',
        ],
      },
    ],
    quickRef: [
      { icon: '✋', label: 'Any foul',        value: 'Ball in hand anywhere — 1 visit' },
      { icon: '⚪', label: 'In-off',          value: 'Foul — ball in hand' },
      { icon: '❌', label: 'Wrong first hit', value: 'Foul — ball in hand' },
      { icon: '🦘', label: 'Jump shot',       value: 'Foul — ball in hand' },
      { icon: '🔁', label: 'Black on break',  value: 'Re-rack, same breaker' },
      { icon: '🖤', label: 'Black early',     value: 'Loss of frame' },
    ],
    footnote: 'Based on the Supreme Pool rules (Players Pool Events). Where published versions differ, Thonara League plays the stricter one.',
  },

  'house-2026': {
    title: 'RULES OF POOL',
    subtitle: 'English 8-ball — reds & yellows, Season 2026 house rules',
    headline: {
      title: '🎯 TWO-SHOT RULE',
      body: 'Season 2026 was played with the two-shot rule: after a foul, the opponent got two shots.',
    },
    sections: [
      {
        icon: '🎱',
        title: 'THE BREAK',
        rules: [
          'The first player breaks from behind the baulk line (the line across the bottom quarter of the table).',
          'If the breaking player pots a ball on the break, they choose which group they want (reds or yellows). If they pot both colours, the table remains open.',
          'If no ball is potted on the break, the other player takes their shot. The table is still open — no groups assigned yet.',
          'Potting the black ball on the break is an automatic loss.',
        ],
      },
      {
        icon: '🔴',
        title: 'BALL GROUPS',
        rules: [
          'There are 7 red balls and 7 yellow balls. Once assigned, you must only pot your own colour.',
          'Groups are assigned to a player after they pot their first ball of a colour on a legal shot.',
          'Until groups are assigned (open table), either player may pot any coloured ball. The potting player then takes that colour.',
          'You must always hit one of your own balls first once groups are assigned.',
        ],
      },
      {
        icon: '⚠️',
        title: 'FOULS',
        rules: [
          'Potting the white ball (in-off) — the opponent receives 2 shots.',
          'Failing to hit any ball with the cue ball.',
          'Hitting an opponent\'s ball first (when groups are assigned).',
          'No ball reaching a cushion after contact (unless a ball is potted).',
          'Jumping the cue ball off the table.',
          'Any ball leaving the table counts as a foul.',
          'Playing out of turn.',
        ],
      },
      {
        icon: '🎯',
        title: 'TWO-SHOT RULE',
        rules: [
          'When a foul is committed, the incoming player is awarded two consecutive shots.',
          'The two shots carry — if the first shot results in a pot, the player still has two shots remaining (they do not get an extra shot for the pot).',
          'During a two-shot visit, the player may pot the black ball on the first shot without losing, as long as all their group balls are already cleared.',
          'The two-shot rule resets if the fouling player commits another foul before the incoming player plays.',
        ],
      },
      {
        icon: '🖤',
        title: 'THE BLACK BALL',
        rules: [
          'You may only attempt to pot the black ball once all 7 of your group balls have been cleared from the table.',
          'If you pot the black ball before clearing your group, you lose the frame immediately.',
          'When playing for the black, you must nominally indicate a pocket (pocket call) — hitting the black into a wrong pocket or potting it off a cushion not in the nominated pocket is a loss.',
          'Potting the black ball legally wins the frame.',
          'Potting the white ball on the same shot as the black ball (or at any time during the black ball shot) is an immediate loss.',
        ],
      },
      {
        icon: '🏆',
        title: 'WINNING',
        rules: [
          'Legally pot the black ball after clearing all 7 of your group balls.',
          'If your opponent fouls on the black ball shot (including potting the white), you win.',
          'In our league: each game won counts as 1 point toward the season standings.',
        ],
      },
    ],
    quickRef: [
      { icon: '⚪', label: 'White ball foul', value: '2 shots to opponent' },
      { icon: '🔴', label: 'Reds', value: '7 balls to clear' },
      { icon: '🟡', label: 'Yellows', value: '7 balls to clear' },
      { icon: '🖤', label: 'Black', value: 'Last ball — must call pocket' },
      { icon: '❌', label: 'Wrong first hit', value: 'Foul — 2 shots' },
      { icon: '✅', label: 'Win', value: 'Pot black after clearance' },
    ],
  },
}
