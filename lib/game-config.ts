export const GAME_SCHEDULE = [
  { gameNumber: 1, player1: 'godine', player2: 'ahmed',  scorer: 'adib'   },
  { gameNumber: 2, player1: 'adib',   player2: 'ahmed',  scorer: 'godine' },
  { gameNumber: 3, player1: 'adib',   player2: 'godine', scorer: 'ahmed'  },
  { gameNumber: 4, player1: 'ahmed',  player2: 'godine', scorer: 'adib'   },
  { gameNumber: 5, player1: 'ahmed',  player2: 'adib',   scorer: 'godine' },
  { gameNumber: 6, player1: 'godine', player2: 'adib',   scorer: 'ahmed'  },
] as const

export type PlayerUsername = 'adib' | 'ahmed' | 'godine'

export const PLAYER_STYLES: Record<PlayerUsername, {
  color: string
  /** Theme-aware text colour: bright on dark, deeper on light so it stays readable. */
  text: string
  dimColor: string
  number: number
  label: string
  photo: string
}> = {
  adib:   { color: '#f5c518', text: 'rgb(var(--player-adib))',   dimColor: '#7a6209', number: 1, label: 'Adib',   photo: '/photos/adib.jpg'   },
  ahmed:  { color: '#60a5fa', text: 'rgb(var(--player-ahmed))',  dimColor: '#1e3a5f', number: 2, label: 'Ahmed',  photo: '/photos/ahmed.jpg'  },
  godine: { color: '#f87171', text: 'rgb(var(--player-godine))', dimColor: '#7a2020', number: 3, label: 'Amine', photo: '/photos/amine.jpg' },
}

export const PLAYERS: PlayerUsername[] = ['adib', 'ahmed', 'godine']
