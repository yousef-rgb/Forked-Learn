import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useAuth } from '../../../store/auth'
import { useToast } from '../../../store/toast'
import { useI18n } from '../../../i18n'
import { playerLevel, type PlayStats } from '../config'
import { deriveStats } from '../engine/progress'
import { EMPTY_SUMMARY, type PlaySummary, type SubmitResult } from '../types'
import { PlayApiError, deliver, fetchSummary, flushPending, queueResult, readPending, type PendingResult, type PlayErrorKind } from '../services/playApi'

type Status = 'loading' | 'ready' | 'error'
export type SubmitOutcome = { kind: 'done'; result: SubmitResult } | { kind: 'queued' } | { kind: 'error'; error: PlayApiError }

interface Ctx {
  status: Status
  error: PlayErrorKind | null
  summary: PlaySummary
  stats: PlayStats
  xp: number
  level: ReturnType<typeof playerLevel>
  /** results waiting for a connection */
  pending: number
  refresh: () => Promise<void>
  /** Sends a cleared level to the server, which decides the rewards. Never throws. */
  submit: (r: Omit<PendingResult, 'at'>) => Promise<SubmitOutcome>
}
const PlayCtx = createContext<Ctx>(null as unknown as Ctx)
export const usePlay = () => useContext(PlayCtx)

export function PlayProvider({ children }: { children: ReactNode }) {
  const { userId } = useAuth()
  const { toast } = useToast()
  const { t } = useI18n()
  const [summary, setSummary] = useState<PlaySummary>(EMPTY_SUMMARY)
  const [status, setStatus] = useState<Status>('loading')
  const [error, setError] = useState<PlayErrorKind | null>(null)
  const [pending, setPending] = useState(0)
  const token = useRef(0)
  const toastRef = useRef(toast)
  const tRef = useRef(t)
  useEffect(() => { toastRef.current = toast; tRef.current = t })

  const load = useCallback(async (uid: string, quiet: boolean) => {
    const mine = ++token.current
    if (!quiet) setStatus('loading')
    try {
      const delivered = await flushPending(uid).catch(() => 0)
      if (delivered > 0) toastRef.current({ kind: 'success', title: tRef.current('Saved results uploaded'), body: tRef.current('Your offline progress reached your account.') })
      const s = await fetchSummary()
      if (mine !== token.current) return // a newer load (or another account) took over
      setSummary(s); setStatus('ready'); setError(null); setPending(readPending(uid).length)
    } catch (e) {
      if (mine !== token.current) return
      setError(e instanceof PlayApiError ? e.kind : 'other')
      if (!quiet) setStatus('error')
    }
  }, [])

  // Switching accounts: drop the previous user's numbers during render so they can never flash on screen.
  const [owner, setOwner] = useState<string | null>(null)
  if (owner !== userId) { setOwner(userId); setSummary(EMPTY_SUMMARY); setStatus('loading'); setError(null); setPending(0) }

  useEffect(() => { if (userId) void load(userId, false) }, [userId, load])
  useEffect(() => {
    if (!userId) return
    const on = () => { void load(userId, true) }
    window.addEventListener('online', on)
    return () => window.removeEventListener('online', on)
  }, [userId, load])

  const refresh = useCallback(async () => { if (userId) await load(userId, true) }, [userId, load])

  const submit = useCallback(async (r: Omit<PendingResult, 'at'>): Promise<SubmitOutcome> => {
    if (!userId) return { kind: 'error', error: new PlayApiError('auth', 'Not signed in') }
    try {
      const result = await deliver(r)
      void load(userId, true)
      return { kind: 'done', result }
    } catch (e) {
      const err = e instanceof PlayApiError ? e : new PlayApiError('other', 'Request failed')
      if (err.kind === 'network') { queueResult(userId, { ...r, at: Date.now() }); setPending(readPending(userId).length); return { kind: 'queued' } }
      return { kind: 'error', error: err }
    }
  }, [userId, load])

  const stats = useMemo(() => deriveStats(summary), [summary])
  const level = useMemo(() => playerLevel(summary.totalXp), [summary.totalXp])
  const value = useMemo<Ctx>(() => ({ status, error, summary, stats, xp: summary.totalXp, level, pending, refresh, submit }), [status, error, summary, stats, level, pending, refresh, submit])
  return <PlayCtx.Provider value={value}>{children}</PlayCtx.Provider>
}
