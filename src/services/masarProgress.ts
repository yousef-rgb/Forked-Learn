import { supabase } from '../lib/supabaseClient'
import { TRACKS } from '../data/masar'

/**
 * Masar Neonz progress: one row per (user, track, lesson) in `public.masar_progress` (see supabase/schema.sql).
 * Quiz results are written through the `masar_save_result` function, which keeps the best score and never un-completes
 * a lesson on the server, so a stale device can never overwrite progress made elsewhere.
 */
export interface MasarRecord { best: number; total: number; done: boolean }
/** track id → lesson number (as a string) → record */
export type MasarProgress = Record<string, Record<string, MasarRecord>>
export interface PendingResult { track: string; lesson: number; score: number; total: number; passed: boolean }

const TRACK_IDS = new Set<string>(TRACKS.map((t) => t.id))
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const int = (v: unknown, min = 0) => (typeof v === 'number' && Number.isFinite(v) && v >= min ? Math.floor(v) : min)

export const emptyProgress = (): MasarProgress => ({})

/** Turns unknown JSON (storage / network) into well-formed progress, dropping anything malformed. */
export function sanitizeProgress(raw: unknown): MasarProgress {
  const out: MasarProgress = {}
  if (!isObj(raw)) return out
  for (const [track, lessons] of Object.entries(raw)) {
    if (!TRACK_IDS.has(track) || !isObj(lessons)) continue
    for (const [order, rec] of Object.entries(lessons)) {
      if (!isObj(rec) || !/^\d{1,3}$/.test(order)) continue
      const total = int(rec.total)
      const best = Math.min(int(rec.best), total || int(rec.best))
      ;(out[track] ??= {})[order] = { best, total, done: rec.done === true }
    }
  }
  return out
}

const sanitizePending = (raw: unknown): PendingResult[] =>
  Array.isArray(raw)
    ? raw.filter(isObj).filter((p) => typeof p.track === 'string' && TRACK_IDS.has(p.track) && typeof p.lesson === 'number' && p.lesson >= 1)
        .map((p) => ({ track: p.track as string, lesson: int(p.lesson, 1), score: int(p.score), total: int(p.total, 1), passed: p.passed === true })).slice(0, 200)
    : []

/** Applies one quiz result: best score only goes up, and a cleared lesson stays cleared. */
export function applyResult(p: MasarProgress, r: PendingResult): MasarProgress {
  const prev = p[r.track]?.[String(r.lesson)]
  const total = r.total > 0 ? r.total : prev?.total ?? 0
  return {
    ...p,
    [r.track]: {
      ...(p[r.track] ?? {}),
      [String(r.lesson)]: { best: Math.max(prev?.best ?? 0, Math.min(r.score, total)), total, done: (prev?.done ?? false) || r.passed },
    },
  }
}

/** Union of two snapshots of the same user: highest score, cleared if cleared on either side. */
export function mergeProgress(a: MasarProgress, b: MasarProgress): MasarProgress {
  const out: MasarProgress = {}
  for (const src of [a, b]) {
    for (const [track, lessons] of Object.entries(src)) {
      for (const [order, rec] of Object.entries(lessons)) {
        const prev = out[track]?.[order]
        ;(out[track] ??= {})[order] = prev ? { best: Math.max(prev.best, rec.best), total: rec.total || prev.total, done: prev.done || rec.done } : { ...rec }
      }
    }
  }
  return out
}

export const isEmptyProgress = (p: MasarProgress) => Object.values(p).every((l) => Object.keys(l).length === 0)
export const doneCount = (p: MasarProgress, track: string) => Object.values(p[track] ?? {}).filter((r) => r.done).length
export const lessonRecord = (p: MasarProgress, track: string, order: number): MasarRecord | null => p[track]?.[String(order)] ?? null
/** First lesson not cleared yet (1-based), or null when the whole track is done. */
export function nextOrder(p: MasarProgress, track: string, count: number): number | null {
  for (let i = 1; i <= count; i++) if (!lessonRecord(p, track, i)?.done) return i
  return null
}
/** 80 % correct clears a lesson. */
export const requiredCorrect = (questions: number) => Math.ceil(questions * 0.8)

/* ───────────── per-user local backup (also holds results the cloud has not confirmed yet) ───────────── */

const localKey = (userId: string) => `masar.progress.v1.${userId}`
export interface LocalEnvelope { progress: MasarProgress; pending: PendingResult[] }

export function readLocal(userId: string): LocalEnvelope | null {
  try {
    const raw = localStorage.getItem(localKey(userId))
    if (!raw) return null
    const parsed = JSON.parse(raw) as unknown
    if (!isObj(parsed)) return null
    return { progress: sanitizeProgress(parsed.progress), pending: sanitizePending(parsed.pending) }
  } catch { return null }
}
export function writeLocal(userId: string, env: LocalEnvelope) {
  try { localStorage.setItem(localKey(userId), JSON.stringify(env)) } catch { /* storage full or blocked; the cloud copy still exists */ }
}
export function clearLocal(userId: string) {
  try { localStorage.removeItem(localKey(userId)) } catch { /* ignore */ }
}

/* ───────────── cloud ───────────── */

export type CloudRead = { ok: true; progress: MasarProgress } | { ok: false; message: string }

export async function fetchCloud(userId: string): Promise<CloudRead> {
  const { data, error } = await supabase.from('masar_progress').select('track, lesson, best, total, done').eq('user_id', userId).limit(1000)
  if (error) return { ok: false, message: error.message }
  const raw: Record<string, Record<string, unknown>> = {}
  for (const row of data ?? []) (raw[row.track as string] ??= {})[String(row.lesson)] = { best: row.best, total: row.total, done: row.done }
  return { ok: true, progress: sanitizeProgress(raw) }
}

export async function pushResult(r: PendingResult): Promise<{ ok: true } | { ok: false; message: string }> {
  const { error } = await supabase.rpc('masar_save_result', { p_track: r.track, p_lesson: r.lesson, p_score: r.score, p_total: r.total, p_passed: r.passed })
  return error ? { ok: false, message: error.message } : { ok: true }
}

export async function resetCloud(): Promise<{ ok: true } | { ok: false; message: string }> {
  const { error } = await supabase.rpc('masar_reset')
  return error ? { ok: false, message: error.message } : { ok: true }
}
