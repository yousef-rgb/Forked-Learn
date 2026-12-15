import { useCallback, useEffect, useRef, useState } from 'react'
import { useAuth } from '../../../store/auth'
import { usePlay, type SubmitOutcome } from '../store/PlayProvider'
import { startAttempt } from '../services/playApi'
import type { GameId } from '../config'

const ATTEMPT_TTL_MS = 6 * 3600_000
interface Stored { id: string | null; at: number; mistakes: number; hints: number }
const key = (uid: string, game: GameId, level: number) => `forked.play.attempt.${uid}.${game}.${level}`
const read = (k: string): Stored | null => { try { const v = JSON.parse(localStorage.getItem(k) ?? 'null') as Stored | null; return v && Date.now() - v.at < ATTEMPT_TTL_MS ? v : null } catch { return null } }
const write = (k: string, v: Stored | null) => { try { if (v) localStorage.setItem(k, JSON.stringify(v)); else localStorage.removeItem(k) } catch { /* ignore */ } }

/**
 * One play session of one level: opens a server attempt (reused after a reload, so "first try" survives a refresh), counts failed runs
 * and hints, and reports the win. The server decides every reward; this hook only reports what happened.
 */
export function useLevelSession(game: GameId, level: number) {
  const { userId } = useAuth()
  const { submit } = usePlay()
  const [mistakes, setMistakes] = useState(0)
  const [hints, setHints] = useState(0)
  const [outcome, setOutcome] = useState<SubmitOutcome | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const attempt = useRef<string | null>(null)
  const k = userId ? key(userId, game, level) : null
  const counts = useRef({ mistakes: 0, hints: 0 })

  // Level (or account) changed: restore or open an attempt.
  useEffect(() => {
    if (!k) return
    const saved = read(k)
    counts.current = { mistakes: saved?.mistakes ?? 0, hints: saved?.hints ?? 0 }
    setMistakes(counts.current.mistakes); setHints(counts.current.hints); setOutcome(null)
    attempt.current = saved?.id ?? null
    let alive = true
    if (!saved || !saved.id) {
      startAttempt(game, level).then((id) => { if (alive) { attempt.current = id; write(k, { id, at: Date.now(), ...counts.current }) } }).catch(() => { /* offline: the attempt is opened when the result is sent */ })
    }
    return () => { alive = false }
  }, [k, game, level])

  const persist = useCallback(() => { if (k) write(k, { id: attempt.current, at: Date.now(), ...counts.current }) }, [k])
  const addMistake = useCallback(() => { counts.current.mistakes++; setMistakes(counts.current.mistakes); persist() }, [persist])
  const addHint = useCallback(() => { counts.current.hints++; setHints(counts.current.hints); persist() }, [persist])

  const report = useCallback(async (proof: string, stars: number | null) => {
    if (submitting || outcome?.kind === 'done') return outcome
    setSubmitting(true)
    const o = await submit({ attemptId: attempt.current, game, level, mistakes: counts.current.mistakes, hints: counts.current.hints, stars, proof })
    setSubmitting(false); setOutcome(o)
    if (o.kind !== 'error' && k) write(k, null) // done or safely queued: the next play of this level is a new attempt
    return o
  }, [submit, game, level, k, submitting, outcome])

  /** Replay after a win: a fresh attempt with fresh counters (rewards for an already-cleared level are not paid twice by the server). */
  const restart = useCallback(() => {
    counts.current = { mistakes: 0, hints: 0 }
    setMistakes(0); setHints(0); setOutcome(null); attempt.current = null
    startAttempt(game, level).then((id) => { attempt.current = id; persist() }).catch(() => { /* opened when the result is sent */ })
  }, [game, level, persist])
  return { mistakes, hints, addMistake, addHint, report, outcome, submitting, restart }
}
