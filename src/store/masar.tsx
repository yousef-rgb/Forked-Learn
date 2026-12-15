import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  applyResult, clearLocal, emptyProgress, fetchCloud, isEmptyProgress, mergeProgress, pushResult, readLocal, resetCloud, writeLocal,
  type MasarProgress, type PendingResult,
} from '../services/masarProgress'
import { friendlyError } from '../services/friendly'
import { useAuth } from './auth'
import { useToast } from './toast'
import type { SyncStatus } from './game'

const MAX_RETRY_MS = 60_000

interface Ctx {
  progress: MasarProgress
  /** false until this user's Masar progress has loaded; pages must not render progress before that */
  ready: boolean
  loadError: string | null
  retryLoad: () => void
  sync: SyncStatus
  /** Records a finished quiz. The best score is kept and a cleared lesson stays cleared. */
  saveResult: (track: string, lesson: number, score: number, total: number, passed: boolean) => void
  /** Sends anything still pending, then removes the local copy. Resolves false if the cloud save failed. */
  flushAndClear: () => Promise<boolean>
  /** Wipes Masar progress here and on the account (used by Settings → Reset progress). */
  reset: () => Promise<boolean>
}

const MasarCtx = createContext<Ctx>(null as unknown as Ctx)
export const useMasar = () => useContext(MasarCtx)

export function MasarProvider({ children }: { children: ReactNode }) {
  const { userId } = useAuth()
  const { toast } = useToast()
  const [progress, setProgress] = useState<MasarProgress>(emptyProgress)
  const [ready, setReady] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [sync, setSync] = useState<SyncStatus>('loading')
  const [nonce, setNonce] = useState(0)

  // Switching accounts: drop the previous user's progress during render, before any child can paint it.
  const [owner, setOwner] = useState<string | null>(null)
  if (owner !== userId) {
    setOwner(userId)
    setProgress(emptyProgress())
    setReady(false)
    setLoadError(null)
    setSync('loading')
  }

  const userRef = useRef<string | null>(null)
  const readyRef = useRef(false)
  const progressRef = useRef(progress)
  const pendingRef = useRef<PendingResult[]>([])
  const inflight = useRef<Promise<boolean> | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const retryMs = useRef(0)
  const errorShown = useRef(false)
  const toastRef = useRef(toast)
  const flushRef = useRef<() => Promise<boolean>>(async () => true)
  useEffect(() => { toastRef.current = toast })

  const persist = useCallback(() => {
    const uid = userRef.current
    if (uid) writeLocal(uid, { progress: progressRef.current, pending: pendingRef.current })
  }, [])

  /** Sends pending results one by one. A failure keeps them (also on disk) and retries with backoff. */
  const flush = useCallback(async (): Promise<boolean> => {
    const uid = userRef.current
    if (!uid || !readyRef.current) return true
    while (inflight.current) await inflight.current
    if (userRef.current !== uid) return true
    if (pendingRef.current.length === 0) { setSync('saved'); return true }

    const run = (async (): Promise<boolean> => {
      setSync('saving')
      while (pendingRef.current.length > 0) {
        const next = pendingRef.current[0]
        const res = await pushResult(next)
        if (userRef.current !== uid) return true
        if (!res.ok) {
          console.error('Failed to save Masar progress:', res.message)
          setSync('error')
          if (!errorShown.current) {
            errorShown.current = true
            toastRef.current({ kind: 'error', title: 'Could not save your progress', body: 'It is kept on this device and we will keep retrying.' })
          }
          retryMs.current = Math.min(MAX_RETRY_MS, retryMs.current ? retryMs.current * 2 : 5000)
          window.clearTimeout(timer.current)
          timer.current = window.setTimeout(() => void flushRef.current(), retryMs.current)
          return false
        }
        pendingRef.current = pendingRef.current.slice(1)
        persist()
      }
      errorShown.current = false
      retryMs.current = 0
      setSync('saved')
      return true
    })()
    inflight.current = run
    try { return await run } finally { if (inflight.current === run) inflight.current = null }
  }, [persist])
  useEffect(() => { flushRef.current = flush }, [flush])

  /* ───────── load (runs whenever the signed-in user changes) ───────── */
  useEffect(() => {
    userRef.current = userId
    readyRef.current = false
    window.clearTimeout(timer.current)
    retryMs.current = 0
    errorShown.current = false
    pendingRef.current = []
    progressRef.current = emptyProgress()
    if (!userId) return

    let cancelled = false
    void (async () => {
      const local = readLocal(userId)
      const cloud = await fetchCloud(userId)
      if (cancelled) return
      let next: MasarProgress
      if (cloud.ok) {
        next = local ? mergeProgress(cloud.progress, local.progress) : cloud.progress
      } else if (local) {
        console.error('Could not load Masar progress from the cloud:', cloud.message)
        next = local.progress
      } else {
        setLoadError(friendlyError(cloud.message, 'We couldn’t load your progress right now.'))
        setSync('error')
        return
      }
      // Results the cloud has not confirmed yet, plus (offline start) everything that exists only here.
      pendingRef.current = local?.pending ?? []
      if (!cloud.ok && local && pendingRef.current.length === 0 && !isEmptyProgress(local.progress)) {
        pendingRef.current = Object.entries(local.progress).flatMap(([track, lessons]) => Object.entries(lessons).map(([order, r]) => ({ track, lesson: Number(order), score: r.best, total: r.total || 1, passed: r.done })))
      }
      for (const p of pendingRef.current) next = applyResult(next, p)
      progressRef.current = next
      writeLocal(userId, { progress: next, pending: pendingRef.current })
      setProgress(next)
      readyRef.current = true
      setReady(true)
      if (pendingRef.current.length > 0) void flushRef.current()
      else setSync('saved')
    })()
    return () => { cancelled = true }
  }, [userId, nonce])

  // Retry as soon as the network is back, and push when the tab is hidden/closed.
  useEffect(() => {
    const online = () => void flushRef.current()
    const hidden = () => { if (document.visibilityState === 'hidden') void flushRef.current() }
    window.addEventListener('online', online)
    document.addEventListener('visibilitychange', hidden)
    window.addEventListener('pagehide', hidden)
    return () => { window.removeEventListener('online', online); document.removeEventListener('visibilitychange', hidden); window.removeEventListener('pagehide', hidden) }
  }, [])

  const saveResult = useCallback((track: string, lesson: number, score: number, total: number, passed: boolean) => {
    if (!readyRef.current || !Number.isInteger(lesson) || lesson < 1 || total < 1) return
    const r: PendingResult = { track, lesson, score: Math.max(0, Math.min(score, total)), total, passed }
    progressRef.current = applyResult(progressRef.current, r)
    pendingRef.current = [...pendingRef.current, r]
    setProgress(progressRef.current)
    persist()
    void flushRef.current()
  }, [persist])

  const flushAndClear = useCallback(async () => {
    const uid = userRef.current
    if (!uid) return true
    window.clearTimeout(timer.current)
    const ok = await flushRef.current()
    if (ok) clearLocal(uid)
    return ok
  }, [])

  const reset = useCallback(async () => {
    const uid = userRef.current
    if (!uid) return true
    const res = await resetCloud()
    if (!res.ok) { console.error('Could not reset Masar progress:', res.message); return false }
    pendingRef.current = []
    progressRef.current = emptyProgress()
    setProgress(progressRef.current)
    persist()
    setSync('saved')
    return true
  }, [persist])

  const retryLoad = useCallback(() => { setLoadError(null); setSync('loading'); setNonce((n) => n + 1) }, [])

  const value = useMemo<Ctx>(() => ({ progress, ready, loadError, retryLoad, sync, saveResult, flushAndClear, reset }), [progress, ready, loadError, retryLoad, sync, saveResult, flushAndClear, reset])
  return <MasarCtx.Provider value={value}>{children}</MasarCtx.Provider>
}
