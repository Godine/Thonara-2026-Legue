'use client'

import { useEffect, useState, useCallback, useRef } from 'react'
import { useParams, useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import {
  fetchGame, fetchShotsForGame, fetchHistoricalShots, fetchH2H,
  setGameResult, clearGameResult, resetGame, updateGameMeta,
  insertShot, insertShots, deleteShot,
  type GameWithPlayers,
} from '@/lib/queries'
import { getPlayerStats, formatTime, type PlayerStats } from '@/lib/stats'
import { computeOdds } from '@/lib/odds'
import { pickTrashTalk } from '@/lib/trash-talk'
import { GAME_SCHEDULE, PLAYER_STYLES, type PlayerUsername } from '@/lib/game-config'
import { rulesForSeason } from '@/lib/season'
import { getStoredPlayer } from '@/components/PlayerGate'
import PlayerBall from '@/components/PlayerBall'
import WinCelebration from '@/components/WinCelebration'
import type { Player, Shot } from '@/types/database'

type GameFull = GameWithPlayers

type ShotType = 'potted' | 'lucky' | 'miss' | 'error'

interface EndGameState {
  open: boolean
  winnerId: string
  blackBall: boolean
}

interface PotPopupState {
  playerId: string
  ownBalls: number
  oppBalls: number
}

interface MilestoneToast {
  id: string
  playerColor: string
  emoji: string
  headline: string
  message: string
}

export default function GamePage() {
  const { id: sessionId, gameId } = useParams<{ id: string; gameId: string }>()
  const router = useRouter()
  const db = createClient()

  const [game, setGame]                 = useState<GameFull | null>(null)
  const [shots, setShots]               = useState<Shot[]>([])
  const [loading, setLoading]           = useState(true)
  const [currentUsername, setCurrentUsername] = useState<PlayerUsername | null>(null)
  const [saving, setSaving]             = useState(false)
  const [endGame, setEndGame]           = useState<EndGameState>({ open: false, winnerId: '', blackBall: false })
  const [flash, setFlash]               = useState<{ playerId: string; type: ShotType } | null>(null)
  const [histStats, setHistStats]       = useState<Record<string, { shots: number; potted: number }>>({})
  const [h2hStats, setH2hStats]         = useState<{ p1Wins: number; p2Wins: number }>({ p1Wins: 0, p2Wins: 0 })
  const [showCelebration, setShowCelebration] = useState(false)
  const [showOddsInfo, setShowOddsInfo]   = useState(false)
  const [adminPanel, setAdminPanel]       = useState(false)
  const [adminWinnerId, setAdminWinnerId] = useState('')
  const [adminBlackBall, setAdminBlackBall] = useState(false)
  const [elapsed, setElapsed]           = useState(0)
  const [timerStarted, setTimerStarted] = useState(false)
  const [breaker, setBreaker]           = useState<string | null>(null)
  const [breakYellows, setBreakYellows] = useState(0)
  const [breakReds, setBreakReds]       = useState(0)
  const [breakBlack, setBreakBlack]     = useState(false)
  const [breakChosenColor, setBreakChosenColor] = useState<'yellow' | 'red' | null>(null)
  const [potPopup, setPotPopup]         = useState<PotPopupState | null>(null)
  const [colorAssignment, setColorAssignment] = useState<Record<string, 'yellow' | 'red'> | null>(null)
  const [pendingCount, setPendingCount] = useState(0)
  const [manualActivePlayer, setManualActivePlayer] = useState<string | null>(null)
  const [inoffPopup, setInoffPopup]     = useState<{ playerId: string; ownBalls: number; oppBalls: number; cueBallIn: boolean } | null>(null)
  const [milestoneToasts, setMilestoneToasts] = useState<MilestoneToast[]>([])
  const prevCompleteRef   = useRef<boolean | undefined>(undefined)
  const timerStartRef     = useRef<number | null>(null)
  const longPressTimer    = useRef<ReturnType<typeof setTimeout> | null>(null)
  const longPressTriggered = useRef(false)
  const longPressErrTimer    = useRef<ReturnType<typeof setTimeout> | null>(null)
  const longPressErrTriggered = useRef(false)
  const pendingQueue      = useRef<Array<Parameters<typeof insertShot>[1]>>([])
  const flushingRef       = useRef(false)

  const loadGame = useCallback(async () => {
    const [gameData, shotsData] = await Promise.all([
      fetchGame(db, gameId),
      fetchShotsForGame(db, gameId),
    ])
    if (gameData) setGame(gameData)
    setShots(shotsData)
    setLoading(false)
  }, [gameId]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setCurrentUsername(getStoredPlayer())
    loadGame()
    const channel = db
      .channel(`game-shots-${gameId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'shots', filter: `game_id=eq.${gameId}` }, loadGame)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'games', filter: `id=eq.${gameId}` }, loadGame)
      .subscribe()
    return () => { db.removeChannel(channel) }
  }, [gameId, loadGame]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!game) return
    const p1id = game.player1.id
    const p2id = game.player2.id
    Promise.all([
      fetchHistoricalShots(db, [p1id, p2id], gameId),
      fetchH2H(db, p1id, p2id, gameId),
    ]).then(([shotsData, h2h]) => {
      const acc: Record<string, { shots: number; potted: number }> = {}
      for (const s of shotsData) {
        if (!acc[s.player_id]) acc[s.player_id] = { shots: 0, potted: 0 }
        acc[s.player_id].shots++
        acc[s.player_id].potted += s.balls_potted ?? (s.potted ? 1 : 0)
      }
      setHistStats(acc)
      setH2hStats(h2h)
    })
  }, [game?.player1.id, game?.player2.id, gameId]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (game?.is_complete && prevCompleteRef.current === false) {
      setShowCelebration(true)
    }
    prevCompleteRef.current = game?.is_complete ?? false
  }, [game?.is_complete])

  useEffect(() => {
    if (shots.length > 0 && !timerStarted) {
      timerStartRef.current = new Date(shots[0].created_at).getTime()
      setTimerStarted(true)
    }
  }, [shots, timerStarted])

  useEffect(() => {
    if (!timerStarted || game?.is_complete) return
    const tick = () => setElapsed(Math.floor((Date.now() - timerStartRef.current!) / 1000))
    tick()
    const id = setInterval(tick, 1000)
    return () => clearInterval(id)
  }, [timerStarted, game?.is_complete])

  useEffect(() => {
    if (colorAssignment !== null || shots.length === 0 || !game) return
    const coloredShot = shots.find(s => s.ball_color === 'yellow' || s.ball_color === 'red')
    if (!coloredShot) return
    const pid = coloredShot.player_id
    const color = coloredShot.ball_color as 'yellow' | 'red'
    const otherId = pid === game.player1_id ? game.player2_id : game.player1_id
    setColorAssignment({ [pid]: color, [otherId]: color === 'yellow' ? 'red' : 'yellow' })
  }, [shots, game?.player1_id, game?.player2_id]) // eslint-disable-line react-hooks/exhaustive-deps

  // Milestone & streak toast detection — only fires for freshly recorded (optimistic) shots
  useEffect(() => {
    if (shots.length === 0 || !game) return
    const lastShot = shots[shots.length - 1]
    if (!lastShot.id.startsWith('temp-')) return

    const shooterId = lastShot.player_id
    const shooter = shooterId === game.player1_id ? game.player1 : game.player2
    const shooterStyle = PLAYER_STYLES[shooter.username as PlayerUsername]
    const shotBalls = lastShot.balls_potted ?? (lastShot.potted ? 1 : 0)
    const isPot = shotBalls > 0 && !lastShot.is_error

    const newToasts: MilestoneToast[] = []

    if (isPot) {
      // Career pot milestones (25 / 50 / 100 / 200 / 500)
      const careerBefore = histStats[shooterId]?.potted ?? 0
      const gamePots = shots
        .filter(s => s.player_id === shooterId)
        .reduce((sum, s) => sum + (s.balls_potted ?? (s.potted ? 1 : 0)), 0)
      const careerNow = careerBefore + gamePots
      const careerPrev = careerNow - shotBalls
      for (const threshold of [25, 50, 100, 150, 200, 250, 300, 350, 400, 450, 500, 550, 600, 650, 700, 750, 800, 850, 900, 950, 1000]) {
        if (careerPrev < threshold && careerNow >= threshold) {
          newToasts.push({
            id: `${Date.now()}-career-${threshold}`,
            playerColor: shooterStyle?.color ?? '#c9a227',
            emoji: threshold >= 500 ? '👑' : threshold >= 200 ? '🤩' : '💯',
            headline: shooter.display_name.toUpperCase(),
            message: `${threshold} career pots!`,
          })
          break
        }
      }

      // Hot streak milestones (fires exactly at 3 / 5 / 7 consecutive pots)
      let streakNow = 0
      for (let i = shots.length - 1; i >= 0; i--) {
        const s = shots[i]
        if (s.player_id !== shooterId) break
        const b = s.balls_potted ?? (s.potted ? 1 : 0)
        if (b === 0 || s.is_error) break
        streakNow++
      }
      if (streakNow === 3 || streakNow === 5 || streakNow === 7) {
        newToasts.push({
          id: `${Date.now()}-streak-${streakNow}`,
          playerColor: shooterStyle?.color ?? '#c9a227',
          emoji: streakNow >= 5 ? '🔥🔥' : '🔥',
          headline: shooter.display_name.toUpperCase(),
          message: `${streakNow} in a row!`,
        })
      }
    }

    if (newToasts.length > 0) {
      setMilestoneToasts(prev => [...prev, ...newToasts])
      const ids = newToasts.map(t => t.id)
      setTimeout(() => {
        setMilestoneToasts(prev => prev.filter(t => !ids.includes(t.id)))
      }, 4000)
    }
  }, [shots.length]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    async function flushPending() {
      if (flushingRef.current || pendingQueue.current.length === 0) return
      flushingRef.current = true
      const queue = [...pendingQueue.current]
      pendingQueue.current = []
      setPendingCount(0)
      const failed: typeof queue = []
      for (const shot of queue) {
        try {
          await insertShot(db, shot) // eslint-disable-line react-hooks/exhaustive-deps
        } catch {
          failed.push(shot)
        }
      }
      if (failed.length > 0) {
        pendingQueue.current = [...failed, ...pendingQueue.current]
        setPendingCount(pendingQueue.current.length)
      }
      flushingRef.current = false
    }
    window.addEventListener('online', flushPending)
    return () => window.removeEventListener('online', flushPending)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const haptic = (pattern: number | number[]) => {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate(pattern)
  }

  const canEdit = !!currentUsername && !game?.is_complete

  const recordShot = async (playerId: string, type: ShotType) => {
    if (!canEdit || saving) return
    setSaving(true)
    setFlash({ playerId, type })
    setTimeout(() => setFlash(null), 350)
    const hapticPatterns: Record<ShotType, number | number[]> = {
      potted: 40,
      lucky:  [10, 5, 10, 5, 10],
      miss:   15,
      error:  [20, 10, 20],
    }
    haptic(hapticPatterns[type])
    const isPotted = type === 'potted' || type === 'lucky'
    const isError = type === 'error'
    const newShotNumber = shots.length + 1
    const optimistic: Shot = {
      id: `temp-${Date.now()}`,
      game_id: gameId,
      player_id: playerId,
      potted: isPotted,
      balls_potted: isPotted ? 1 : 0,
      opponent_balls_potted: 0,
      ball_color: (isPotted && colorAssignment) ? (colorAssignment[playerId] ?? null) : null,
      is_lucky: type === 'lucky',
      is_error: isError,
      shot_number: newShotNumber,
      created_at: new Date().toISOString(),
    }
    setShots(prev => [...prev, optimistic])
    setManualActivePlayer(null)
    const shotData: Parameters<typeof insertShot>[1] = {
      game_id: gameId,
      player_id: playerId,
      potted: isPotted,
      balls_potted: isPotted ? 1 : 0,
      opponent_balls_potted: 0,
      ball_color: (isPotted && colorAssignment) ? (colorAssignment[playerId] ?? null) : null,
      is_lucky: optimistic.is_lucky,
      is_error: optimistic.is_error,
      shot_number: newShotNumber,
    }
    try {
      await insertShot(db, shotData)
    } catch {
      pendingQueue.current.push(shotData)
      setPendingCount(pendingQueue.current.length)
    }
    setSaving(false)
  }

  const recordMultiPot = async (playerId: string, ownBalls: number, oppBalls: number) => {
    if (!canEdit || saving) return
    setPotPopup(null)
    setSaving(true)
    const isFoul = oppBalls > 0
    setFlash({ playerId, type: isFoul ? 'error' : 'potted' })
    setTimeout(() => setFlash(null), 350)
    haptic(isFoul ? [20, 10, 20] : ownBalls > 1 ? [40, 15, 40] : 40)
    const newShotNumber = shots.length + 1
    const optimistic: Shot = {
      id: `temp-${Date.now()}`,
      game_id: gameId,
      player_id: playerId,
      potted: ownBalls > 0,
      balls_potted: ownBalls,
      opponent_balls_potted: oppBalls,
      ball_color: (ownBalls > 0 && !isFoul && colorAssignment) ? (colorAssignment[playerId] ?? null) : null,
      is_lucky: false,
      is_error: isFoul,
      shot_number: newShotNumber,
      created_at: new Date().toISOString(),
    }
    setShots(prev => [...prev, optimistic])
    setManualActivePlayer(null)
    await insertShot(db, {
      game_id: gameId,
      player_id: playerId,
      potted: ownBalls > 0,
      balls_potted: ownBalls,
      opponent_balls_potted: oppBalls,
      ball_color: (ownBalls > 0 && !isFoul && colorAssignment) ? (colorAssignment[playerId] ?? null) : null,
      is_lucky: false,
      is_error: isFoul,
      shot_number: newShotNumber,
    })
    setSaving(false)
  }

  const recordFoul = async (playerId: string, ownBalls: number, oppBalls: number, cueBallIn: boolean) => {
    if (!canEdit || saving) return
    setInoffPopup(null)
    setSaving(true)
    setFlash({ playerId, type: 'error' })
    setTimeout(() => setFlash(null), 350)
    haptic([40, 10, 20])
    const newShotNumber = shots.length + 1
    const optimistic: Shot = {
      id: `temp-${Date.now()}`,
      game_id: gameId,
      player_id: playerId,
      potted: ownBalls > 0,
      balls_potted: ownBalls,
      opponent_balls_potted: oppBalls,
      ball_color: (ownBalls > 0 && colorAssignment) ? (colorAssignment[playerId] ?? null) : null,
      is_lucky: false,
      is_error: true,
      cue_ball_potted: cueBallIn,
      shot_number: newShotNumber,
      created_at: new Date().toISOString(),
    }
    setShots(prev => [...prev, optimistic])
    setManualActivePlayer(null)
    const shotData: Parameters<typeof insertShot>[1] = {
      game_id: gameId,
      player_id: playerId,
      potted: ownBalls > 0,
      balls_potted: ownBalls,
      opponent_balls_potted: oppBalls,
      ball_color: (ownBalls > 0 && colorAssignment) ? (colorAssignment[playerId] ?? null) : null,
      is_lucky: false,
      is_error: true,
      cue_ball_potted: cueBallIn,
      shot_number: newShotNumber,
    }
    try {
      await insertShot(db, shotData)
    } catch {
      pendingQueue.current.push(shotData)
      setPendingCount(pendingQueue.current.length)
    }
    setSaving(false)
  }

  const handlePotPressStart = (playerId: string) => {
    if (!canEdit || saving) return
    longPressTriggered.current = false
    longPressTimer.current = setTimeout(() => {
      longPressTriggered.current = true
      haptic([10, 5, 20])
      setPotPopup({ playerId, ownBalls: 1, oppBalls: 0 })
    }, 400)
  }

  const handlePotPressEnd = (playerId: string) => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current)
      longPressTimer.current = null
    }
    if (!longPressTriggered.current) {
      recordShot(playerId, 'potted')
    }
  }

  const handlePotPressCancel = () => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current)
      longPressTimer.current = null
    }
  }

  const handleErrPressStart = (playerId: string) => {
    if (!canEdit || saving) return
    longPressErrTriggered.current = false
    longPressErrTimer.current = setTimeout(() => {
      longPressErrTriggered.current = true
      haptic([10, 5, 20])
      setInoffPopup({ playerId, ownBalls: 0, oppBalls: 0, cueBallIn: false })
    }, 400)
  }

  const handleErrPressEnd = (playerId: string) => {
    if (longPressErrTimer.current) {
      clearTimeout(longPressErrTimer.current)
      longPressErrTimer.current = null
    }
    if (!longPressErrTriggered.current) {
      recordShot(playerId, 'error')
    }
  }

  const handleErrPressCancel = () => {
    if (longPressErrTimer.current) {
      clearTimeout(longPressErrTimer.current)
      longPressErrTimer.current = null
    }
  }

  const recordBreak = async () => {
    const totalColored = breakYellows + breakReds
    if (!breaker || saving) return
    if (totalColored > 0 && !breakChosenColor) return
    setSaving(true)
    const rows: Parameters<typeof insertShots>[1] = []
    let shotNum = 1
    if (totalColored === 0 && !breakBlack) {
      // Miss
      rows.push({ game_id: gameId, player_id: breaker, potted: false, balls_potted: 0, opponent_balls_potted: 0, ball_color: null, is_lucky: false, is_error: false, shot_number: shotNum++ })
    } else {
      if (totalColored > 0 && breakChosenColor) {
        const chosenBalls = breakChosenColor === 'yellow' ? breakYellows : breakReds
        const otherBalls  = breakChosenColor === 'yellow' ? breakReds    : breakYellows
        rows.push({ game_id: gameId, player_id: breaker, potted: chosenBalls > 0, balls_potted: chosenBalls, opponent_balls_potted: otherBalls, ball_color: breakChosenColor, is_lucky: false, is_error: false, shot_number: shotNum++ })
      }
      if (breakBlack) {
        rows.push({ game_id: gameId, player_id: breaker, potted: true, balls_potted: 1, opponent_balls_potted: 0, ball_color: 'black', is_lucky: false, is_error: false, shot_number: shotNum++ })
      }
    }
    const now = Date.now()
    setShots(rows.map((r, i) => ({ id: `temp-${now}-${i}`, created_at: new Date().toISOString(), ...r })))
    try {
      await insertShots(db, rows)
    } catch {
      rows.forEach(r => {
        pendingQueue.current.push(r)
      })
      setPendingCount(pendingQueue.current.length)
    }
    haptic((totalColored + (breakBlack ? 1 : 0)) > 0 ? [30, 15, 30] : 20)
    setSaving(false)
    if (game && breaker) {
      const p1Color: 'yellow' | 'red' | undefined = breakChosenColor
        ? (breaker === game.player1_id ? breakChosenColor : breakChosenColor === 'yellow' ? 'red' : 'yellow')
        : undefined
      updateGameMeta(db, gameId, { breakerId: breaker, ...(p1Color ? { player1Color: p1Color } : {}) })
    }
    if (breakChosenColor && game) {
      const otherId = game.player1_id === breaker ? game.player2_id : game.player1_id
      setColorAssignment({ [breaker]: breakChosenColor, [otherId]: breakChosenColor === 'yellow' ? 'red' : 'yellow' })
    }
    setBreaker(null)
    setBreakYellows(0)
    setBreakReds(0)
    setBreakBlack(false)
    setBreakChosenColor(null)
  }

  const undoLastShot = async () => {
    if (!canEdit || saving || shots.length === 0) return
    const lastShot = shots[shots.length - 1]
    setShots(prev => prev.filter(s => s.id !== lastShot.id))
    // Also remove from pending queue if it was never saved
    if (lastShot.id.startsWith('temp-')) {
      pendingQueue.current = pendingQueue.current.slice(0, -1)
      setPendingCount(pendingQueue.current.length)
      return
    }
    setSaving(true)
    try {
      await deleteShot(db, lastShot.id)
    } catch {
      // Re-add the shot if delete failed
      setShots(prev => [...prev, lastShot])
    }
    setSaving(false)
  }

  const adminChangeWinner = async () => {
    if (!adminWinnerId || saving) return
    setSaving(true)
    await setGameResult(db, gameId, adminWinnerId, adminBlackBall)
    setSaving(false)
    setAdminPanel(false)
    await loadGame()
  }

  const adminReopenGame = async () => {
    setSaving(true)
    await clearGameResult(db, gameId)
    setSaving(false)
    setAdminPanel(false)
    await loadGame()
  }

  const adminDeleteShot = async (shotId: string) => {
    setShots(prev => prev.filter(s => s.id !== shotId))
    await deleteShot(db, shotId)
  }

  const adminResetGame = async () => {
    setSaving(true)
    await resetGame(db, gameId)
    setShots([])
    setSaving(false)
    setAdminPanel(false)
    await loadGame()
  }

  const confirmEndGame = async () => {
    if (!endGame.winnerId || saving) return
    setSaving(true)
    const loserId = endGame.winnerId === p1.id ? p2.id : p1.id
    const loserPotted = shots
      .filter(s => s.player_id === loserId && !s.is_error)
      .reduce((sum, s) => sum + (s.balls_potted ?? (s.potted ? 1 : 0)), 0)
    const loserBallsRemaining = Math.max(0, 7 - loserPotted)
    await setGameResult(db, gameId, endGame.winnerId, endGame.blackBall, loserBallsRemaining)
    haptic([80, 40, 80, 40, 150])
    setSaving(false)
    setEndGame(e => ({ ...e, open: false }))
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <p className="text-pool-chalk-dim font-body animate-pulse">Loading…</p>
      </div>
    )
  }

  if (!game) {
    return (
      <div className="max-w-lg mx-auto px-4 py-12 text-center">
        <p className="text-pool-chalk-dim font-body">Game not found.</p>
        <Link href={`/session/${sessionId}`} className="text-pool-gold text-sm mt-4 block">← Back</Link>
      </div>
    )
  }

  const p1 = game.player1
  const p2 = game.player2
  const p1Style = PLAYER_STYLES[p1.username as PlayerUsername]
  const p2Style = PLAYER_STYLES[p2.username as PlayerUsername]
  const p1Stats = getPlayerStats(shots, p1.id)
  const p2Stats = getPlayerStats(shots, p2.id)

  const rules = rulesForSeason(game.session?.season)

  // Whose turn: a pot (no foul) keeps the shooter's turn, a miss switches it.
  // A foul switches the turn. Under the 2026 house rules the new player also gets
  // an extra "free" shot (their first miss doesn't switch it back); under Supreme
  // rules they get ball in hand for a single normal visit instead.
  const { isP1Turn, foulAdvantage } = (() => {
    if (shots.length === 0) return { isP1Turn: true, foulAdvantage: false }
    const sorted = [...shots].sort((a, b) => a.shot_number - b.shot_number)
    let currentPlayerId = sorted[0].player_id
    let extraTurn = false
    for (const s of sorted) {
      const potted = ((s.balls_potted ?? (s.potted ? 1 : 0)) > 0) && !s.is_error
      if (s.is_error) {
        currentPlayerId = currentPlayerId === p1.id ? p2.id : p1.id
        extraTurn = rules.foulAward === 'two-shots'
      } else if (!potted) {
        if (extraTurn) extraTurn = false
        else currentPlayerId = currentPlayerId === p1.id ? p2.id : p1.id
      }
    }
    const lastIsFoul = sorted[sorted.length - 1].is_error
    return {
      isP1Turn: currentPlayerId === p1.id,
      foulAdvantage: rules.foulAward === 'ball-in-hand' ? lastIsFoul : extraTurn,
    }
  })()

  const odds = computeOdds(
    shots, p1.id, p2.id,
    Math.max(1, 8 - p1Stats.potted),
    Math.max(1, 8 - p2Stats.potted),
    histStats[p1.id] ?? { shots: 0, potted: 0 },
    histStats[p2.id] ?? { shots: 0, potted: 0 },
    h2hStats,
    isP1Turn,
  )
  const schedule = GAME_SCHEDULE.find(g => g.gameNumber === game.game_number)

  // Break: first consecutive potted shots by whoever shot first
  const breakInfo = (() => {
    if (shots.length === 0) return null
    const sorted = [...shots].sort((a, b) => a.shot_number - b.shot_number)
    const breakerId = sorted[0].player_id
    let pots = 0, yellows = 0, reds = 0, black = false
    for (const s of sorted) {
      if (s.player_id !== breakerId) break
      const sp  = s.balls_potted ?? (s.potted ? 1 : 0)
      const opp = s.opponent_balls_potted ?? 0
      if (sp === 0 && opp === 0) break
      pots += sp + opp
      if (s.ball_color === 'yellow')      { yellows += sp; reds    += opp }
      else if (s.ball_color === 'red')    { reds    += sp; yellows += opp }
      else if (s.ball_color === 'black')  { black = true }
    }
    return { pots, yellows, reds, black, breakPlayer: breakerId === p1.id ? p1 : p2 }
  })()

  const gameDuration = shots.length >= 2
    ? Math.floor(
        (new Date(shots[shots.length - 1].created_at).getTime() - new Date(shots[0].created_at).getTime()) / 1000
      )
    : null

  const effectiveActivePlayerId = manualActivePlayer ?? (isP1Turn ? p1.id : p2.id)

  // Consecutive pots by the current active player (streak display)
  const activePlayerStreak = (() => {
    const pid = effectiveActivePlayerId
    let streak = 0
    for (let i = shots.length - 1; i >= 0; i--) {
      const s = shots[i]
      if (s.player_id !== pid) break
      const b = s.balls_potted ?? (s.potted ? 1 : 0)
      if (b === 0 || s.is_error) break
      streak++
    }
    return streak
  })()

  const trashTalkLine = game.winner ? (() => {
    const wStats = game.winner_id === p1.id ? p1Stats : p2Stats
    const lStats = game.winner_id === p1.id ? p2Stats : p1Stats
    const loser  = game.winner_id === p1.id ? p2 : p1
    return pickTrashTalk(game.winner, loser, wStats, lStats, shots, game.loser_potted_black)
  })() : null

  return (
    <div className="max-w-lg mx-auto flex flex-col min-h-dvh">

      {/* Header */}
      <div className="flex items-center gap-2 px-4 pt-3 pb-2">
        <Link href={`/session/${sessionId}`} className="font-body text-sm text-pool-chalk-dim hover:text-pool-gold transition-colors shrink-0">
          ← G{game.game_number}
        </Link>
        <h1 className="font-heading text-sm tracking-wider leading-none flex-1 text-center">
          <span style={{ color: p1Style?.color }}>{p1.display_name.toUpperCase()}</span>
          <span className="text-pool-chalk-dim"> vs </span>
          <span style={{ color: p2Style?.color }}>{p2.display_name.toUpperCase()}</span>
        </h1>
        <div className="shrink-0 text-right min-w-[56px]">
          {game.is_complete ? (
            <span className="font-body text-xs text-pool-green-bright">✓ Done</span>
          ) : timerStarted ? (
            <span className="font-heading text-sm text-pool-chalk tabular-nums">{formatTime(elapsed)}</span>
          ) : currentUsername ? (
            <span className="font-body text-[10px] text-pool-chalk-dim">📝 {PLAYER_STYLES[currentUsername]?.label}</span>
          ) : null}
        </div>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-2 gap-2 px-4 mb-3">
        {([
          { player: p1, stats: p1Stats, style: p1Style, oddsVal: odds.p1 },
          { player: p2, stats: p2Stats, style: p2Style, oddsVal: odds.p2 },
        ] as const).map(({ player, stats, style, oddsVal }) => {
          const isWinner = game.winner_id === player.id
          const isActiveTurn = !game.is_complete && shots.length > 0 && player.id === effectiveActivePlayerId
          const isFlashing = flash?.playerId === player.id
          const canToggle = canEdit && !game.is_complete && shots.length > 0
          const acc = stats.shots > 0 ? Math.round((stats.ownPotted / stats.shots) * 100) : 0
          const showOdds = !game.is_complete && (p1Stats.shots + p2Stats.shots > 0 || Object.keys(histStats).length > 0)
          return (
            <div
              key={player.id}
              onClick={() => {
                if (!canToggle) return
                setManualActivePlayer(player.id === effectiveActivePlayerId && manualActivePlayer !== null ? null : player.id)
              }}
              className={`rounded-2xl p-3 border-2 transition-all duration-200 ${isFlashing ? 'brightness-125' : ''} ${
                isWinner
                  ? 'bg-pool-gold/10'
                  : isActiveTurn
                  ? ''
                  : !game.is_complete && shots.length > 0
                  ? 'bg-pool-surface opacity-50'
                  : 'bg-pool-surface'
              } ${canToggle ? 'cursor-pointer active:scale-[0.98]' : ''}`}
              style={
                isWinner
                  ? { borderColor: '#c9a22780' }
                  : isActiveTurn
                  ? {
                      borderColor: style?.color,
                      background: (style?.color ?? '#fff') + '18',
                      boxShadow: `0 0 0 1px ${style?.color}60, 0 0 22px ${style?.color}50`,
                    }
                  : { borderColor: 'rgb(var(--pool-border))' }
              }
            >
              {/* Name + potted */}
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  {style && <PlayerBall number={style.number} color={isActiveTurn ? style.color : (style?.color + '60')} size={22} />}
                  <div className="min-w-0">
                    <p className="font-heading text-sm tracking-wide leading-none truncate" style={{ color: isActiveTurn ? style?.color : (style?.color + '70') }}>
                      {player.display_name.toUpperCase()}
                      {isActiveTurn && <span className="ml-1 text-[10px]">▶</span>}
                      {isWinner && <span className="ml-1">🏆</span>}
                    </p>
                    {isActiveTurn && foulAdvantage && !manualActivePlayer && (
                      <span
                        className="inline-block mt-1 font-heading text-[9px] tracking-widest px-1.5 py-0.5 rounded-full border leading-none"
                        style={{ color: style?.color, borderColor: `${style?.color}60`, background: `${style?.color}18` }}
                      >
                        {rules.foulAward === 'ball-in-hand' ? '✋ BALL IN HAND' : '2 SHOTS'}
                      </span>
                    )}
                    <p className="font-body text-[10px] text-pool-chalk-dim mt-0.5 leading-none">
                      {stats.shots} shots
                      {stats.errors > 0 && <span className="text-pool-red"> · {stats.errors} err</span>}
                      {stats.lucky > 0 && <span className="text-pool-gold"> · {stats.lucky}★</span>}
                    </p>
                  </div>
                </div>
                <span className="font-heading text-3xl text-pool-chalk tabular-nums leading-none shrink-0 ml-1">{stats.potted}</span>
              </div>
              {/* Accuracy bar */}
              <div className="h-1 rounded-full overflow-hidden mb-1.5" style={{ background: 'rgb(var(--pool-border))' }}>
                <div className="h-full rounded-full transition-all duration-300" style={{ width: `${acc}%`, backgroundColor: style?.color }} />
              </div>
              {/* Accuracy + win odds */}
              <div className="flex items-center justify-between">
                <span className="font-body text-[10px] text-pool-chalk-dim">{stats.shots > 0 ? `${acc}% acc` : '—'}</span>
                {showOdds && (
                  <div className="flex items-center gap-1">
                    <button onClick={e => { e.stopPropagation(); setShowOddsInfo(true) }} className="font-body text-[10px] text-pool-chalk-dim/40 hover:text-pool-chalk-dim transition-colors leading-none">ⓘ</button>
                    <span className="font-heading text-xs leading-none" style={{ color: style?.color }}>{oddsVal}% win</span>
                  </div>
                )}
              </div>
            </div>
          )
        })}
      </div>

      {/* Hot streak banner — visible to all watchers */}
      {!game.is_complete && shots.length > 0 && activePlayerStreak >= 2 && (() => {
        const sid = effectiveActivePlayerId
        const streakStyle = sid === p1.id ? p1Style : p2Style
        const streakPlayer = sid === p1.id ? p1 : p2
        const flames = activePlayerStreak >= 7 ? '🔥🔥🔥' : activePlayerStreak >= 5 ? '🔥🔥' : '🔥'
        return (
          <div
            className="mx-4 mb-2 flex items-center justify-center gap-2 px-4 py-2 rounded-xl border animate-slide-down"
            style={{ borderColor: `${streakStyle?.color}40`, background: `${streakStyle?.color}12` }}
          >
            <span className="text-sm leading-none">{flames}</span>
            <span className="font-heading text-sm tracking-widest" style={{ color: streakStyle?.color }}>
              {streakPlayer.display_name.toUpperCase()} — {activePlayerStreak} IN A ROW
            </span>
          </div>
        )
      })()}

      {/* ── Main content: recap | break entry | shot entry | watching ── */}
      {game.is_complete ? (

        /* ── RECAP ── */
        <div className="px-4 flex-1 flex flex-col gap-4 pb-6">
          <div className="bg-pool-gold/10 border border-pool-gold/40 rounded-2xl p-5 text-center">
            <div className="text-4xl mb-2">🏆</div>
            <p className="font-heading text-3xl tracking-widest text-pool-gold">
              {game.winner?.display_name.toUpperCase()} WINS!
            </p>
            {game.loser_potted_black && (
              <p className="font-body text-xs text-pool-chalk-dim mt-2">Opponent potted the black ball</p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="bg-pool-surface border border-pool-border rounded-2xl p-4 text-center">
              <p className="font-body text-xs text-pool-chalk-dim mb-1">Duration</p>
              <p className="font-heading text-2xl text-pool-chalk">
                {gameDuration != null ? formatTime(gameDuration) : '—'}
              </p>
            </div>
            <div className="bg-pool-surface border border-pool-border rounded-2xl p-4 text-center">
              <p className="font-body text-xs text-pool-chalk-dim mb-1">Total shots</p>
              <p className="font-heading text-2xl text-pool-chalk">{shots.length}</p>
            </div>
          </div>

          {breakInfo && (
            <div className="bg-pool-surface border border-pool-border rounded-2xl px-4 py-3 flex items-center justify-between">
              <div>
                <p className="font-heading text-xs tracking-widest text-pool-chalk-dim">BREAK</p>
                <p className="font-body text-sm text-pool-chalk mt-0.5">{breakInfo.breakPlayer.display_name} broke</p>
              </div>
              <div className="flex items-center gap-3">
                {breakInfo.pots === 0 ? (
                  <p className="font-heading text-xl text-pool-chalk-dim">No pots</p>
                ) : (
                  <>
                    {breakInfo.yellows > 0 && (
                      <div className="flex items-center gap-1.5">
                        <div className="w-3.5 h-3.5 rounded-full bg-yellow-400 shrink-0" />
                        <span className="font-heading text-2xl text-pool-chalk">{breakInfo.yellows}</span>
                      </div>
                    )}
                    {breakInfo.reds > 0 && (
                      <div className="flex items-center gap-1.5">
                        <div className="w-3.5 h-3.5 rounded-full bg-pool-red shrink-0" />
                        <span className="font-heading text-2xl text-pool-chalk">{breakInfo.reds}</span>
                      </div>
                    )}
                    {breakInfo.black && (
                      <div className="flex items-center gap-1.5">
                        <div className="w-3.5 h-3.5 rounded-full bg-pool-chalk shrink-0" />
                        <span className="font-heading text-2xl text-pool-chalk">1</span>
                      </div>
                    )}
                    {(breakInfo.yellows === 0 && breakInfo.reds === 0 && !breakInfo.black) && (
                      <p className="font-heading text-2xl text-pool-chalk">{breakInfo.pots} {breakInfo.pots === 1 ? 'pot' : 'pots'}</p>
                    )}
                  </>
                )}
              </div>
            </div>
          )}

          {trashTalkLine && (
            <div className="rounded-2xl border border-pool-border bg-pool-surface px-4 py-4">
              <p className="font-body text-xs tracking-widest uppercase text-pool-chalk-dim mb-2">📢 Verdict</p>
              <p className="font-body text-sm text-pool-chalk leading-relaxed">{trashTalkLine}</p>
            </div>
          )}

          {currentUsername === 'godine' && (
            <button
              onClick={() => {
                setAdminWinnerId(game.winner_id ?? '')
                setAdminBlackBall(game.loser_potted_black)
                setAdminPanel(true)
              }}
              className="flex items-center justify-center gap-2 w-full py-3 rounded-2xl border border-pool-border font-heading text-base tracking-widest text-pool-chalk-dim hover:text-pool-chalk hover:border-pool-chalk/30 transition-all active:scale-[0.98]"
            >
              ✏️ EDIT GAME
            </button>
          )}

          <Link
            href={`/session/${sessionId}`}
            className="flex items-center justify-center gap-2 w-full py-4 rounded-2xl border border-pool-border font-heading text-lg tracking-widest text-pool-chalk-dim hover:text-pool-chalk hover:border-pool-chalk/30 transition-all active:scale-[0.98]"
          >
            ← BACK TO SESSION
          </Link>
        </div>

      ) : canEdit ? (

        /* ── SHOT ENTRY (or BREAK entry on first shot) ── */
        <div className="px-4 flex flex-col">
          {shots.length === 0 ? (

            /* Break recording */
            <div className="flex-1 flex flex-col">
              <p className="font-heading text-xs tracking-widest text-pool-chalk-dim mb-3 text-center">WHO BROKE?</p>

              <Link
                href={`/coin?p1=${p1.username}&p2=${p2.username}&back=/session/${game.session_id}/game/${game.id}`}
                className="flex items-center justify-center gap-2 mb-4 py-2.5 rounded-xl border border-pool-border text-pool-chalk-dim font-body text-sm hover:text-pool-chalk hover:border-pool-chalk/30 transition-all"
              >
                🪙 <span>Can't decide? Flip a coin</span>
              </Link>

              <div className="grid grid-cols-2 gap-3 mb-4">
                {[p1, p2].map(player => {
                  const style = PLAYER_STYLES[player.username as PlayerUsername]
                  const selected = breaker === player.id
                  return (
                    <button
                      key={player.id}
                      onClick={() => setBreaker(selected ? null : player.id)}
                      className={`py-4 rounded-2xl border-2 font-heading text-xl tracking-wider flex flex-col items-center gap-2 transition-all active:scale-95 ${
                        selected
                          ? 'border-pool-gold bg-pool-gold/15 text-pool-gold'
                          : 'border-pool-border bg-pool-bg text-pool-chalk-dim hover:border-pool-chalk/30'
                      }`}
                    >
                      {style && <PlayerBall number={style.number} color={style.color} size={36} />}
                      {player.display_name.toUpperCase()}
                    </button>
                  )
                })}
              </div>

              {breaker && (
                <div className="bg-pool-surface border border-pool-border rounded-2xl p-4 mb-4 space-y-3">
                  <p className="font-body text-xs text-pool-chalk-dim text-center">Balls potted on break</p>

                  {/* Yellows */}
                  {([
                    { label: 'Yellows', color: '#facc15', count: breakYellows, setCount: setBreakYellows },
                    { label: 'Reds',    color: '#ef4444', count: breakReds,    setCount: setBreakReds    },
                  ] as const).map(({ label, color, count, setCount }) => (
                    <div key={label} className="flex items-center justify-between">
                      <div className="flex items-center gap-2.5">
                        <div className="w-4 h-4 rounded-full shrink-0" style={{ backgroundColor: color }} />
                        <span className="font-body text-sm text-pool-chalk">{label}</span>
                      </div>
                      <div className="flex items-center gap-4">
                        <button
                          onClick={() => setCount(p => Math.max(0, p - 1))}
                          className="w-9 h-9 rounded-lg border border-pool-border font-heading text-xl text-pool-chalk-dim hover:border-pool-chalk/40 hover:text-pool-chalk transition-all active:scale-90"
                        >−</button>
                        <span className="font-heading text-2xl text-pool-chalk w-5 text-center tabular-nums">{count}</span>
                        <button
                          onClick={() => setCount(p => Math.min(7, p + 1))}
                          className="w-9 h-9 rounded-lg border border-pool-border font-heading text-xl text-pool-chalk-dim hover:border-pool-chalk/40 hover:text-pool-chalk transition-all active:scale-90"
                        >+</button>
                      </div>
                    </div>
                  ))}

                  {/* Black */}
                  <button
                    onClick={() => setBreakBlack(b => !b)}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl border transition-all ${breakBlack ? 'border-pool-chalk/50 bg-pool-chalk/10 text-pool-chalk' : 'border-pool-border text-pool-chalk-dim'}`}
                  >
                    <div className={`w-4 h-4 rounded-full border-2 shrink-0 transition-all ${breakBlack ? 'bg-pool-chalk border-pool-chalk' : 'border-pool-chalk-dim'}`} />
                    <span className="font-body text-sm">Black ball potted</span>
                  </button>

                  {/* Breaker's chosen color — only when colored balls were potted */}
                  {(breakYellows + breakReds) > 0 && (
                    <div className="pt-1">
                      <p className="font-body text-xs text-pool-chalk-dim text-center mb-2">Breaker's colour</p>
                      <div className="grid grid-cols-2 gap-2">
                        {(['yellow', 'red'] as const).map(color => (
                          <button
                            key={color}
                            onClick={() => setBreakChosenColor(color)}
                            className={`flex items-center justify-center gap-2 py-2.5 rounded-xl border-2 font-body text-sm transition-all active:scale-95 ${
                              breakChosenColor === color
                                ? color === 'yellow'
                                  ? 'border-yellow-400 bg-yellow-400/20 text-yellow-300'
                                  : 'border-red-500 bg-red-500/20 text-red-400'
                                : 'border-pool-border text-pool-chalk-dim hover:border-pool-chalk/30'
                            }`}
                          >
                            <div className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: color === 'yellow' ? '#facc15' : '#ef4444' }} />
                            {color === 'yellow' ? 'Yellow' : 'Red'}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <button
                onClick={recordBreak}
                disabled={!breaker || saving || ((breakYellows + breakReds) > 0 && !breakChosenColor)}
                className="w-full py-4 rounded-2xl bg-pool-gold text-pool-bg font-heading text-xl tracking-widest hover:bg-pool-gold-light disabled:opacity-40 transition-all active:scale-[0.98] glow-gold"
              >
                {saving ? 'SAVING…' : 'RECORD BREAK'}
              </button>
            </div>

          ) : (

            /* Regular shot buttons */
            <>
              {/* Color assignment */}
              {colorAssignment ? (
                <div className="flex items-center gap-2 bg-pool-surface rounded-xl border border-pool-border px-3 py-2 mb-2">
                  <div className="flex items-center gap-1.5 flex-1">
                    <div className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: colorAssignment[p1.id] === 'yellow' ? '#facc15' : '#ef4444' }} />
                    <span className="font-body text-xs text-pool-chalk">{p1.display_name}</span>
                  </div>
                  <button
                    onClick={() => {
                      const newP1Color: 'yellow' | 'red' = colorAssignment[p1.id] === 'yellow' ? 'red' : 'yellow'
                      setColorAssignment({ [p1.id]: newP1Color, [p2.id]: newP1Color === 'yellow' ? 'red' : 'yellow' })
                      updateGameMeta(db, gameId, { player1Color: newP1Color })
                    }}
                    className="font-body text-sm text-pool-chalk-dim/50 hover:text-pool-chalk-dim transition-colors px-2"
                  >⇄</button>
                  <div className="flex items-center gap-1.5 flex-1 justify-end">
                    <span className="font-body text-xs text-pool-chalk">{p2.display_name}</span>
                    <div className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: colorAssignment[p2.id] === 'yellow' ? '#facc15' : '#ef4444' }} />
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2 mb-2">
                  <span className="font-body text-xs text-pool-chalk-dim shrink-0">On yellow:</span>
                  {[p1, p2].map(player => (
                    <button
                      key={player.id}
                      onClick={() => {
                        const otherId = player.id === p1.id ? p2.id : p1.id
                        setColorAssignment({ [player.id]: 'yellow', [otherId]: 'red' })
                        const newP1Color: 'yellow' | 'red' = player.id === p1.id ? 'yellow' : 'red'
                        updateGameMeta(db, gameId, { player1Color: newP1Color })
                      }}
                      className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-pool-border font-body text-xs text-pool-chalk-dim hover:border-yellow-400/50 hover:text-pool-chalk transition-all active:scale-95"
                    >
                      <div className="w-2.5 h-2.5 rounded-full bg-yellow-400 shrink-0" />
                      {player.display_name}
                    </button>
                  ))}
                </div>
              )}

              {/* 2×2 shot grid: POT | MISS / LUCKY | ERR */}
              <div className="grid grid-cols-2 gap-2 mb-2">
                {/* POT — top left */}
                <button
                  onPointerDown={() => handlePotPressStart(effectiveActivePlayerId)}
                  onPointerUp={() => handlePotPressEnd(effectiveActivePlayerId)}
                  onPointerLeave={handlePotPressCancel}
                  onPointerCancel={handlePotPressCancel}
                  disabled={saving}
                  className="shot-btn py-5 rounded-xl border font-heading text-xl tracking-wider flex flex-col items-center justify-center gap-0.5 transition-all disabled:opacity-50 select-none bg-pool-green-bright/20 border-pool-green-bright/50 text-pool-green-bright hover:bg-pool-green-bright/30 active:bg-pool-green-bright/40"
                >
                  <span className="text-2xl leading-none">●</span>
                  <span>POT</span>
                  <span className="text-[9px] text-pool-chalk-dim/50 font-body normal-case tracking-normal leading-none mt-0.5">hold: multi</span>
                </button>

                {/* MISS — top right */}
                <button
                  onClick={() => recordShot(effectiveActivePlayerId, 'miss')}
                  disabled={saving}
                  className="shot-btn py-5 rounded-xl border font-heading text-xl tracking-wider flex flex-col items-center justify-center gap-0.5 transition-all disabled:opacity-50 bg-pool-surface border-pool-border text-pool-chalk-dim hover:bg-pool-border active:bg-pool-border"
                >
                  <span className="text-2xl leading-none">✕</span>
                  <span>MISS</span>
                </button>

                {/* LUCKY — bottom left */}
                <button
                  onClick={() => recordShot(effectiveActivePlayerId, 'lucky')}
                  disabled={saving}
                  className="shot-btn py-5 rounded-xl border font-heading text-xl tracking-wider flex flex-col items-center justify-center gap-0.5 transition-all disabled:opacity-50 bg-pool-gold/15 border-pool-gold/50 text-pool-gold hover:bg-pool-gold/25 active:bg-pool-gold/35"
                >
                  <span className="text-2xl leading-none">★</span>
                  <span>LUCKY</span>
                </button>

                {/* ERR — bottom right, hold for in-off */}
                <button
                  onPointerDown={() => handleErrPressStart(effectiveActivePlayerId)}
                  onPointerUp={() => handleErrPressEnd(effectiveActivePlayerId)}
                  onPointerLeave={handleErrPressCancel}
                  onPointerCancel={handleErrPressCancel}
                  disabled={saving}
                  className="shot-btn py-5 rounded-xl border font-heading text-xl tracking-wider flex flex-col items-center justify-center gap-0.5 transition-all disabled:opacity-50 select-none bg-pool-red/15 border-pool-red/40 text-pool-red hover:bg-pool-red/25 active:bg-pool-red/35"
                >
                  <span className="text-2xl leading-none">⚠</span>
                  <span>ERR</span>
                  <span className="text-[9px] text-pool-chalk-dim/50 font-body normal-case tracking-normal leading-none mt-0.5">hold: foul +</span>
                </button>
              </div>

              <div className="flex gap-3 pt-1 pb-2">
                <button
                  onClick={undoLastShot}
                  disabled={saving || shots.length === 0}
                  className="flex-1 py-3 rounded-xl border border-pool-border font-heading text-base tracking-widest text-pool-chalk-dim hover:text-pool-chalk hover:border-pool-chalk/30 transition-all disabled:opacity-30 active:scale-95"
                >
                  ↩ UNDO
                </button>
                {currentUsername === 'godine' && shots.length > 0 && (
                  <button
                    onClick={() => setAdminPanel(true)}
                    className="px-4 py-3 rounded-xl border border-pool-border font-heading text-sm tracking-widest text-pool-chalk-dim hover:text-pool-chalk hover:border-pool-chalk/30 transition-all active:scale-95"
                  >
                    ✏️
                  </button>
                )}
                <button
                  onClick={() => setEndGame({ open: true, winnerId: p1.id, blackBall: false })}
                  className="flex-1 py-3 rounded-xl bg-pool-gold text-pool-bg font-heading text-base tracking-widest hover:bg-pool-gold-light transition-all active:scale-95 glow-gold"
                >
                  END GAME ▶
                </button>
              </div>
            </>
          )}
        </div>

      ) : (

        /* ── WATCHING ── */
        <div className="px-4 flex-1 flex flex-col gap-4 pb-6">
          <div className="rounded-2xl border border-pool-green-bright/20 px-4 py-5 text-center"
            style={{ background: 'linear-gradient(135deg, #22c55e0a 0%, transparent 100%)' }}>
            <div className="flex items-center justify-center gap-2 mb-2">
              <span className="w-2 h-2 rounded-full bg-pool-green-bright animate-pulse" />
              <span className="font-heading text-xs tracking-widest text-pool-green-bright">LIVE</span>
            </div>
            <p className="font-body text-sm text-pool-chalk-dim">
              Updates stream automatically — no refresh needed.
            </p>
            <p className="font-body text-xs text-pool-chalk-dim/60 mt-2">
              Tap your name in the menu above to start scoring.
            </p>
          </div>
        </div>
      )}

      {/* Pending sync indicator (live only) */}
      {pendingCount > 0 && (
        <div className="mx-4 mb-1 flex items-center gap-2 px-3 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/30">
          <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse shrink-0" />
          <span className="font-body text-xs text-amber-400">
            {pendingCount} shot{pendingCount !== 1 ? 's' : ''} pending sync
          </span>
        </div>
      )}

      {/* Last 5 shots */}
      {shots.length > 0 && (
        <div className="mx-4 mb-4 rounded-2xl overflow-hidden border border-pool-border bg-pool-surface">
          <div className="flex items-center justify-between px-4 py-2 border-b border-pool-border/60">
            <span className="font-heading text-xs tracking-widest text-pool-chalk-dim">LAST SHOTS</span>
            <span className="font-body text-xs text-pool-chalk-dim/50">{shots.length} total</span>
          </div>
          <div className="divide-y divide-pool-border/40">
            {shots.slice(-5).reverse().map((shot, i) => {
              const shooter = shot.player_id === p1.id ? p1 : p2
              const shooterStyle = shot.player_id === p1.id ? p1Style : p2Style
              const shotBalls = shot.balls_potted ?? (shot.potted ? 1 : 0)
              const oppBalls = shot.opponent_balls_potted ?? 0
              const cueBallIn = shot.cue_ball_potted ?? false
              const label = shot.is_error
                ? cueBallIn
                  ? oppBalls > 0
                    ? `⚪ Scratch +${oppBalls} opp`
                    : shotBalls > 0 ? `⚪ Scratch +${shotBalls}` : '⚪ Scratch'
                  : oppBalls > 0 ? `⚠ Opp ×${oppBalls}`
                  : shotBalls > 0 ? `⚠ In-off ×${shotBalls}`
                  : '⚠ Error'
                : shot.is_lucky ? '★ Lucky'
                : shotBalls > 1 ? `● ×${shotBalls}`
                : shotBalls === 1 ? '● Potted'
                : '✕ Miss'
              const color = shot.is_error
                ? cueBallIn ? '#a78bfa' : oppBalls > 0 ? '#f97316' : '#ef4444'
                : shot.is_lucky ? '#c9a227' : shotBalls > 0 ? '#22c55e' : '#7a786f'
              return (
                <div key={shot.id} className={`flex items-center gap-3 px-4 py-2.5 ${i === 0 ? 'bg-pool-border/20' : ''}`}>
                  <span className="font-body text-xs text-pool-chalk-dim/50 w-5 shrink-0 tabular-nums">#{shot.shot_number}</span>
                  <div className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: shooterStyle?.color }} />
                  <span className="font-body text-xs text-pool-chalk flex-1">{shooter.display_name}</span>
                  <span className="font-body text-xs font-medium" style={{ color }}>{label}</span>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Foul popup */}
      {inoffPopup && (
        <div
          className="fixed inset-0 bg-black/80 flex items-end justify-center z-50 animate-fade-in"
          onClick={() => setInoffPopup(null)}
        >
          <div
            className="w-full max-w-lg bg-pool-surface rounded-t-3xl border-t border-pool-border p-6 animate-slide-up"
            onClick={e => e.stopPropagation()}
          >
            <h2 className="font-heading text-2xl tracking-wider text-pool-chalk text-center mb-1">FOUL</h2>
            <p className="font-body text-xs text-pool-chalk-dim text-center mb-5">
              {rules.foulSummary} Mark what happened.
            </p>

            {/* Cue ball toggle */}
            <button
              onClick={() => setInoffPopup(p => p ? { ...p, cueBallIn: !p.cueBallIn } : p)}
              className={`w-full flex items-center gap-3 px-4 py-3.5 rounded-xl border-2 mb-4 transition-all active:scale-[0.98] ${
                inoffPopup.cueBallIn
                  ? 'border-violet-400 bg-violet-400/15 text-violet-300'
                  : 'border-pool-border text-pool-chalk-dim hover:border-violet-400/40'
              }`}
            >
              <span className="text-xl leading-none">⚪</span>
              <span className="font-heading text-base tracking-wider flex-1 text-left">CUE BALL POTTED</span>
              <span className={`w-5 h-5 rounded-full border-2 shrink-0 flex items-center justify-center transition-all ${
                inoffPopup.cueBallIn ? 'bg-violet-400 border-violet-400' : 'border-pool-chalk-dim'
              }`}>
                {inoffPopup.cueBallIn && <span className="text-pool-bg text-xs font-bold">✓</span>}
              </span>
            </button>

            {/* Opponent balls */}
            <p className="font-body text-xs tracking-widest uppercase text-pool-chalk-dim mb-2">Opponent balls potted</p>
            <div className="flex gap-3 mb-4">
              {[0, 1, 2, 3].map(n => (
                <button
                  key={n}
                  onClick={() => setInoffPopup(p => p ? { ...p, oppBalls: n } : p)}
                  className={`flex-1 py-3.5 rounded-xl border-2 font-heading text-2xl transition-all active:scale-95 ${
                    inoffPopup.oppBalls === n
                      ? 'border-orange-500 bg-orange-500/20 text-orange-400'
                      : 'border-pool-border text-pool-chalk-dim hover:border-orange-500/40'
                  }`}
                >
                  {n}
                </button>
              ))}
            </div>

            {/* Own balls potted */}
            <p className="font-body text-xs tracking-widest uppercase text-pool-chalk-dim mb-2">Your balls potted</p>
            <div className="flex gap-3 mb-4">
              {[0, 1, 2, 3].map(n => (
                <button
                  key={n}
                  onClick={() => setInoffPopup(p => p ? { ...p, ownBalls: n } : p)}
                  className={`flex-1 py-3.5 rounded-xl border-2 font-heading text-2xl transition-all active:scale-95 ${
                    inoffPopup.ownBalls === n
                      ? 'border-violet-400 bg-violet-400/20 text-violet-300'
                      : 'border-pool-border text-pool-chalk-dim hover:border-violet-400/40'
                  }`}
                >
                  {n}
                </button>
              ))}
            </div>

            <div className="flex gap-3 mt-2">
              <button
                onClick={() => setInoffPopup(null)}
                className="flex-1 py-4 rounded-xl border border-pool-border font-heading text-lg tracking-wider text-pool-chalk-dim hover:text-pool-chalk transition-all"
              >
                CANCEL
              </button>
              <button
                onClick={() => recordFoul(inoffPopup.playerId, inoffPopup.ownBalls, inoffPopup.oppBalls, inoffPopup.cueBallIn)}
                className="flex-1 py-4 rounded-xl bg-pool-red text-pool-chalk font-heading text-lg tracking-widest hover:brightness-110 transition-all active:scale-[0.98]"
              >
                CONFIRM
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Multi-ball pot popup */}
      {potPopup && (
        <div
          className="fixed inset-0 bg-black/80 flex items-end justify-center z-50 animate-fade-in"
          onClick={() => setPotPopup(null)}
        >
          <div
            className="w-full max-w-lg bg-pool-surface rounded-t-3xl border-t border-pool-border p-6 animate-slide-up"
            onClick={e => e.stopPropagation()}
          >
            <h2 className="font-heading text-2xl tracking-wider text-pool-chalk text-center mb-6">HOW MANY BALLS?</h2>

            <p className="font-body text-xs tracking-widest uppercase text-pool-chalk-dim mb-2">Your balls</p>
            <div className="flex gap-3 mb-5">
              {[1, 2, 3].map(n => (
                <button
                  key={n}
                  onClick={() => setPotPopup(p => p ? { ...p, ownBalls: n } : p)}
                  className={`flex-1 py-4 rounded-xl border-2 font-heading text-2xl transition-all active:scale-95 ${
                    potPopup.ownBalls === n
                      ? 'border-green-500 bg-green-500/20 text-green-400'
                      : 'border-pool-border text-pool-chalk-dim hover:border-green-500/40'
                  }`}
                >
                  {n}
                </button>
              ))}
            </div>

            <p className="font-body text-xs tracking-widest uppercase text-pool-chalk-dim mb-2">Opponent's balls (foul pot)</p>
            <div className="flex gap-3 mb-5">
              {[0, 1, 2].map(n => (
                <button
                  key={n}
                  onClick={() => setPotPopup(p => p ? { ...p, oppBalls: n } : p)}
                  className={`flex-1 py-4 rounded-xl border-2 font-heading text-2xl transition-all active:scale-95 ${
                    potPopup.oppBalls === n
                      ? 'border-red-500 bg-red-500/20 text-red-400'
                      : 'border-pool-border text-pool-chalk-dim hover:border-red-500/40'
                  }`}
                >
                  {n}
                </button>
              ))}
            </div>

            {potPopup.oppBalls > 0 && (
              <p className="text-xs font-body text-pool-red text-center mb-4">⚠ Foul — marked as an error, ball credited to opponent</p>
            )}

            <div className="flex gap-3">
              <button
                onClick={() => setPotPopup(null)}
                className="flex-1 py-4 rounded-xl border border-pool-border font-heading text-lg tracking-wider text-pool-chalk-dim hover:text-pool-chalk transition-all"
              >
                CANCEL
              </button>
              <button
                onClick={() => recordMultiPot(potPopup.playerId, potPopup.ownBalls, potPopup.oppBalls)}
                className="flex-1 py-4 rounded-xl bg-pool-green-bright text-pool-bg font-heading text-lg tracking-widest hover:brightness-110 transition-all active:scale-[0.98]"
              >
                CONFIRM
              </button>
            </div>
          </div>
        </div>
      )}

      {/* End game modal */}
      {endGame.open && (
        <div className="fixed inset-0 bg-black/80 flex items-end justify-center z-50 animate-fade-in">
          <div className="w-full max-w-lg bg-pool-surface rounded-t-3xl border-t border-pool-border p-6 animate-slide-up">
            <h2 className="font-heading text-3xl tracking-wider text-pool-chalk text-center mb-6">END GAME</h2>
            <p className="font-body text-xs tracking-widest uppercase text-pool-chalk-dim mb-3">Who won?</p>
            <div className="grid grid-cols-2 gap-3 mb-5">
              {[p1, p2].map(player => {
                const style = PLAYER_STYLES[player.username as PlayerUsername]
                const selected = endGame.winnerId === player.id
                return (
                  <button key={player.id} onClick={() => setEndGame(e => ({ ...e, winnerId: player.id }))}
                    className={`py-4 rounded-2xl border-2 font-heading text-xl tracking-wider flex flex-col items-center gap-2 transition-all active:scale-95 ${selected ? 'border-pool-gold bg-pool-gold/15 text-pool-gold' : 'border-pool-border bg-pool-bg text-pool-chalk-dim hover:border-pool-chalk/30'}`}>
                    {style && <PlayerBall number={style.number} color={style.color} size={40} />}
                    {player.display_name.toUpperCase()}
                    {selected && <span className="text-sm">🏆</span>}
                  </button>
                )
              })}
            </div>
            <button onClick={() => setEndGame(e => ({ ...e, blackBall: !e.blackBall }))}
              className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl border mb-5 transition-all ${endGame.blackBall ? 'border-pool-red/50 bg-pool-red/10 text-pool-chalk' : 'border-pool-border bg-pool-bg text-pool-chalk-dim'}`}>
              <div className={`w-5 h-5 rounded border-2 flex items-center justify-center flex-shrink-0 transition-all ${endGame.blackBall ? 'bg-pool-red border-pool-red' : 'border-pool-chalk-dim'}`}>
                {endGame.blackBall && <span className="text-xs text-white">✓</span>}
              </div>
              <span className="font-body text-sm">Loser potted the black ball</span>
            </button>
            <div className="flex gap-3">
              <button onClick={() => setEndGame(e => ({ ...e, open: false }))}
                className="flex-1 py-4 rounded-xl border border-pool-border font-heading text-lg tracking-wider text-pool-chalk-dim hover:text-pool-chalk transition-all">
                CANCEL
              </button>
              <button onClick={confirmEndGame} disabled={!endGame.winnerId || saving}
                className="flex-1 py-4 rounded-xl bg-pool-gold text-pool-bg font-heading text-lg tracking-widest hover:bg-pool-gold-light disabled:opacity-40 transition-all active:scale-95 glow-gold">
                {saving ? 'SAVING…' : 'CONFIRM'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Odds info modal */}
      {showOddsInfo && (
        <div className="fixed inset-0 bg-black/80 flex items-end justify-center z-50 animate-fade-in"
          onClick={() => setShowOddsInfo(false)}>
          <div className="w-full max-w-lg bg-pool-surface rounded-t-3xl border-t border-pool-border p-6 animate-slide-up"
            onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-5">
              <h2 className="font-heading text-2xl tracking-wider text-pool-chalk">HOW ODDS WORK</h2>
              <button onClick={() => setShowOddsInfo(false)}
                className="text-pool-chalk-dim hover:text-pool-chalk transition-colors text-2xl leading-none px-1">×</button>
            </div>

            <div className="space-y-4">
              <div className="bg-pool-bg rounded-xl p-4 border border-pool-border">
                <p className="font-heading text-sm tracking-widest text-pool-gold mb-1">TURN SIMULATION</p>
                <p className="font-body text-sm text-pool-chalk-dim leading-relaxed">
                  The model simulates the game turn by turn — pot a ball and you keep shooting,
                  miss and the table flips. From the current position (balls left, whose shot it is)
                  it calculates the <span className="text-pool-chalk">exact mathematical probability</span> of winning.
                </p>
              </div>

              <div className="bg-pool-bg rounded-xl p-4 border border-pool-border">
                <p className="font-heading text-sm tracking-widest text-pool-gold mb-1">ACCURACY SCORE</p>
                <p className="font-body text-sm text-pool-chalk-dim leading-relaxed">
                  Your pot rate blends two signals:
                </p>
                <ul className="mt-2 space-y-1">
                  <li className="font-body text-sm text-pool-chalk-dim flex gap-2">
                    <span className="text-pool-gold shrink-0">→</span>
                    <span><span className="text-pool-chalk">This game</span> — recent shots count more than early ones (momentum)</span>
                  </li>
                  <li className="font-body text-sm text-pool-chalk-dim flex gap-2">
                    <span className="text-pool-gold shrink-0">→</span>
                    <span><span className="text-pool-chalk">Career history</span> — your all-time pot rate, so odds make sense from shot one</span>
                  </li>
                </ul>
              </div>

              <div className="bg-pool-bg rounded-xl p-4 border border-pool-border">
                <p className="font-heading text-sm tracking-widest text-pool-gold mb-1">HEAD-TO-HEAD NUDGE</p>
                <p className="font-body text-sm text-pool-chalk-dim leading-relaxed">
                  Your historical win rate against <span className="text-pool-chalk">this specific opponent</span> adds
                  a small adjustment (up to 25%, tapering off as more shots are taken in this game).
                </p>
                {(h2hStats.p1Wins + h2hStats.p2Wins) > 0 && (
                  <p className="font-body text-xs text-pool-chalk-dim mt-2 pt-2 border-t border-pool-border/50">
                    This matchup: <span style={{ color: p1Style?.color }}>{p1.display_name}</span> {h2hStats.p1Wins}
                    {' – '}
                    {h2hStats.p2Wins} <span style={{ color: p2Style?.color }}>{p2.display_name}</span>
                  </p>
                )}
              </div>
            </div>

            <button onClick={() => setShowOddsInfo(false)}
              className="w-full mt-5 py-4 rounded-xl border border-pool-border font-heading text-lg tracking-widest text-pool-chalk-dim hover:text-pool-chalk transition-all">
              GOT IT
            </button>
          </div>
        </div>
      )}

      {/* Milestone toasts */}
      {milestoneToasts.length > 0 && (
        <div className="fixed inset-x-0 bottom-4 z-[60] flex flex-col items-center gap-2 pointer-events-none px-4">
          {milestoneToasts.map(toast => (
            <div key={toast.id} className="animate-slide-up max-w-sm w-full">
              <div
                className="flex items-center gap-3 px-4 py-3.5 rounded-2xl border"
                style={{
                  borderColor: `${toast.playerColor}50`,
                  background: `linear-gradient(135deg, ${toast.playerColor}22 0%, rgb(var(--pool-bg)) 100%)`,
                  boxShadow: `0 0 40px ${toast.playerColor}40, 0 8px 32px rgba(0,0,0,0.6)`,
                }}
              >
                <span className="text-3xl leading-none">{toast.emoji}</span>
                <div>
                  <p className="font-heading text-[11px] tracking-[0.2em] leading-none mb-1" style={{ color: toast.playerColor }}>
                    {toast.headline}
                  </p>
                  <p className="font-body text-base text-pool-chalk leading-none">{toast.message}</p>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Win celebration overlay */}
      {showCelebration && game.winner && (
        <WinCelebration
          winner={game.winner}
          loser={game.winner.id === p1.id ? p2 : p1}
          onDismiss={() => setShowCelebration(false)}
        />
      )}

      {/* Admin panel (Amine only) */}
      {adminPanel && (
        <div className="fixed inset-0 bg-black/80 flex items-end justify-center z-50 animate-fade-in"
          onClick={() => setAdminPanel(false)}>
          <div className="w-full max-w-lg bg-pool-surface rounded-t-3xl border-t border-pool-border animate-slide-up max-h-[85vh] overflow-y-auto"
            onClick={e => e.stopPropagation()}>
            <div className="sticky top-0 bg-pool-surface px-6 pt-6 pb-3 border-b border-pool-border">
              <div className="flex items-center justify-between">
                <h2 className="font-heading text-2xl tracking-wider text-pool-chalk">EDIT GAME</h2>
                <button onClick={() => setAdminPanel(false)}
                  className="text-pool-chalk-dim hover:text-pool-chalk text-2xl leading-none px-1">×</button>
              </div>
            </div>

            <div className="px-6 py-4 space-y-6">
              <div>
                <p className="font-heading text-xs tracking-widest text-pool-chalk-dim mb-3">CHANGE WINNER</p>
                <div className="grid grid-cols-2 gap-2 mb-3">
                  {[p1, p2].map(player => {
                    const style = PLAYER_STYLES[player.username as PlayerUsername]
                    const sel = adminWinnerId === player.id
                    return (
                      <button key={player.id}
                        onClick={() => setAdminWinnerId(player.id)}
                        className={`py-3 rounded-xl border-2 font-heading text-base tracking-wider flex items-center justify-center gap-2 transition-all active:scale-95 ${sel ? 'border-pool-gold bg-pool-gold/15 text-pool-gold' : 'border-pool-border text-pool-chalk-dim hover:border-pool-chalk/30'}`}>
                        {style && <PlayerBall number={style.number} color={style.color} size={28} />}
                        {player.display_name.toUpperCase()}
                        {sel && ' 🏆'}
                      </button>
                    )
                  })}
                </div>
                <button onClick={() => setAdminBlackBall(b => !b)}
                  className={`w-full flex items-center gap-2 px-3 py-2.5 rounded-xl border mb-3 text-sm font-body transition-all ${adminBlackBall ? 'border-pool-red/50 bg-pool-red/10 text-pool-chalk' : 'border-pool-border text-pool-chalk-dim'}`}>
                  <div className={`w-4 h-4 rounded border-2 flex items-center justify-center shrink-0 ${adminBlackBall ? 'bg-pool-red border-pool-red' : 'border-pool-chalk-dim'}`}>
                    {adminBlackBall && <span className="text-[10px] text-white">✓</span>}
                  </div>
                  Loser potted the black ball
                </button>
                <button onClick={adminChangeWinner} disabled={!adminWinnerId || saving}
                  className="w-full py-3 rounded-xl bg-pool-gold text-pool-bg font-heading text-base tracking-widest hover:bg-pool-gold-light disabled:opacity-40 transition-all active:scale-95">
                  {saving ? 'SAVING…' : 'SAVE WINNER'}
                </button>
              </div>

              {shots.length > 0 && (
                <div>
                  <p className="font-heading text-xs tracking-widest text-pool-chalk-dim mb-3">
                    SHOTS ({shots.length})
                  </p>
                  <div className="bg-pool-bg rounded-xl border border-pool-border divide-y divide-pool-border overflow-hidden">
                    {[...shots].sort((a, b) => a.shot_number - b.shot_number).map(s => {
                      const shooter = s.player_id === p1.id ? p1 : p2
                      const shooterStyle = PLAYER_STYLES[shooter.username as PlayerUsername]
                      const shotBalls = s.balls_potted ?? (s.potted ? 1 : 0)
                      const oppBalls = s.opponent_balls_potted ?? 0
                      const label = s.is_error
                        ? oppBalls > 0 ? `Foul (+${oppBalls} opp)` : 'Error'
                        : s.is_lucky ? 'Lucky'
                        : shotBalls > 1 ? `×${shotBalls} Pots`
                        : shotBalls === 1 ? 'Potted'
                        : 'Miss'
                      const labelColor = s.is_error ? '#ef4444' : s.is_lucky ? '#c9a227' : shotBalls > 0 ? '#22c55e' : '#7a786f'
                      return (
                        <div key={s.id} className="flex items-center gap-3 px-3 py-2">
                          <span className="font-body text-xs text-pool-chalk-dim w-6 text-right shrink-0">#{s.shot_number}</span>
                          <span className="font-body text-sm shrink-0" style={{ color: shooterStyle?.color }}>{shooter.display_name}</span>
                          <span className="font-body text-xs flex-1" style={{ color: labelColor }}>{label}</span>
                          <button onClick={() => adminDeleteShot(s.id)}
                            className="text-pool-red hover:text-red-400 text-lg leading-none px-1 transition-colors">
                            ×
                          </button>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}

              <div className="border border-pool-red/30 rounded-xl p-4 space-y-2">
                <p className="font-heading text-xs tracking-widest text-pool-red mb-3">DANGER ZONE</p>
                {game.is_complete && (
                  <button onClick={adminReopenGame} disabled={saving}
                    className="w-full py-3 rounded-xl border border-pool-border font-heading text-sm tracking-widest text-pool-chalk-dim hover:text-pool-chalk hover:border-pool-chalk/30 transition-all active:scale-95 disabled:opacity-40">
                    {saving ? 'SAVING…' : '🔓 RE-OPEN GAME (keep shots)'}
                  </button>
                )}
                <button onClick={adminResetGame} disabled={saving}
                  className="w-full py-3 rounded-xl border border-pool-red/40 bg-pool-red/10 font-heading text-sm tracking-widest text-pool-red hover:bg-pool-red/20 transition-all active:scale-95 disabled:opacity-40">
                  {saving ? 'SAVING…' : '🗑️ RESET ALL SHOTS & RESULT'}
                </button>
              </div>
            </div>
            <div className="h-6" />
          </div>
        </div>
      )}

    </div>
  )
}
