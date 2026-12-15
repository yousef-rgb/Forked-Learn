import { supabase } from '../../../lib/supabaseClient'
import { GAME_ORDER, LEVELS_PER_GAME, type GameId } from '../config'
import { EMPTY_SUMMARY, type ActivityEntry, type PlaySummary, type SubmitResult } from '../types'

export type PlayErrorKind = 'not-installed' | 'auth' | 'too-fast' | 'network' | 'other'
export class PlayApiError extends Error {
  constructor(public kind: PlayErrorKind, message: string) { super(message) }
}

const classify = (e: { code?: string; message?: string } | null | undefined): PlayErrorKind => {
  const msg = (e?.message ?? '').toLowerCase()
  if (e?.code === 'PGRST202' || e?.code === '42883' || msg.includes('could not find the function')) return 'not-installed'
  if (msg.includes('not_authenticated') || e?.code === 'PGRST301' || msg.includes('jwt')) return 'auth'
  if (msg.includes('too_fast')) return 'too-fast'
  if (msg.includes('failed to fetch') || msg.includes('networkerror') || msg.includes('network request failed') || msg.includes('load failed')) return 'network'
  return 'other'
}
const fail = (e: { code?: string; message?: string }): never => { throw new PlayApiError(classify(e), e.message ?? 'Request failed') }

type Raw = Record<string, unknown>
const rows = (v: unknown): Raw[] => (Array.isArray(v) ? v.filter((x): x is Raw => !!x && typeof x === 'object') : [])
const isGame = (g: unknown): g is GameId => GAME_ORDER.includes(g as GameId)
const lvl = (n: unknown) => (Number.isInteger(n) && (n as number) >= 1 && (n as number) <= LEVELS_PER_GAME ? (n as number) : 0)
const str = (v: unknown) => (typeof v === 'string' ? v : '')

/** The server summary, validated: a malformed field becomes an empty one instead of breaking the page. */
export function parseSummary(raw: unknown): PlaySummary {
  if (!raw || typeof raw !== 'object') return EMPTY_SUMMARY
  const r = raw as Raw
  return {
    progress: rows(r.progress).flatMap((p) => (isGame(p.game) && lvl(p.level) ? [{ game: p.game, level: lvl(p.level), firstClearedAt: str(p.at), bestStars: typeof p.stars === 'number' ? p.stars : null, attempts: Number(p.attempts) || 1, perfect: p.perfect === true }] : [])),
    achievements: rows(r.achievements).map((a) => ({ id: str(a.id), at: str(a.at) })).filter((a) => a.id),
    totalXp: Math.max(0, Number(r.total_xp) || 0),
    activity: rows(r.activity).flatMap((a): ActivityEntry[] => (isGame(a.game) && lvl(a.level) ? [{ game: a.game, level: lvl(a.level), at: str(a.at), xp: Number(a.xp) || 0, stars: typeof a.stars === 'number' ? a.stars : null }] : [])),
    days: Array.isArray(r.days) ? r.days.filter((d): d is string => typeof d === 'string') : [],
    dailiesDone: Number(r.dailies_done) || 0,
    dailyClaimedToday: r.daily_claimed_today === true,
  }
}

export async function fetchSummary(): Promise<PlaySummary> {
  const { data, error } = await supabase.rpc('play_summary')
  if (error) fail(error)
  return parseSummary(data)
}

export async function startAttempt(game: GameId, level: number): Promise<string> {
  const { data, error } = await supabase.rpc('play_start', { p_game: game, p_level: level })
  if (error) fail(error)
  if (typeof data !== 'string') throw new PlayApiError('other', 'Unexpected response')
  return data
}

export interface SubmitArgs { attemptId: string; mistakes: number; hints: number; stars: number | null; proof: string }
export async function submitAttempt(a: SubmitArgs): Promise<SubmitResult> {
  const { data, error } = await supabase.rpc('play_submit', { p_attempt: a.attemptId, p_mistakes: a.mistakes, p_hints: a.hints, p_stars: a.stars, p_proof: a.proof.slice(0, 4000) })
  if (error) fail(error)
  const r = (data ?? {}) as Raw
  return {
    ok: r.ok === true,
    xpGained: Number(r.xp_gained) || 0,
    lines: rows(r.lines).map((l) => ({ key: str(l.key), label: str(l.label), xp: Number(l.xp) || 0 })),
    newAchievements: Array.isArray(r.new_achievements) ? r.new_achievements.filter((x): x is string => typeof x === 'string') : [],
    firstClear: r.first_clear === true,
    dailyDone: r.daily_done === true,
    totalXp: Number(r.total_xp) || 0,
  }
}

/* ───────────── offline queue: a cleared level is never lost to a bad connection ───────────── */
export interface PendingResult { attemptId: string | null; game: GameId; level: number; mistakes: number; hints: number; stars: number | null; proof: string; at: number }
const qKey = (uid: string) => `forked.play.pending.${uid}`
export function readPending(uid: string): PendingResult[] {
  try {
    const v = JSON.parse(localStorage.getItem(qKey(uid)) ?? '[]') as unknown
    return rows(v).flatMap((p) => (isGame(p.game) && lvl(p.level) ? [{ attemptId: typeof p.attemptId === 'string' ? p.attemptId : null, game: p.game, level: lvl(p.level), mistakes: Number(p.mistakes) || 0, hints: Number(p.hints) || 0, stars: typeof p.stars === 'number' ? p.stars : null, proof: str(p.proof), at: Number(p.at) || 0 }] : [])).slice(0, 40)
  } catch { return [] }
}
const writePendingRaw = (uid: string, list: PendingResult[]) => { try { if (list.length) localStorage.setItem(qKey(uid), JSON.stringify(list)); else localStorage.removeItem(qKey(uid)) } catch { /* storage blocked */ } }
export const queueResult = (uid: string, p: PendingResult) => writePendingRaw(uid, [...readPending(uid), p].slice(-40))

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
export const MIN_WAIT_MS = 3300

/** Sends one result. Without an attempt id (the level was opened offline) the attempt is opened now and the server's minimum play time is waited out. */
export async function deliver(p: Pick<PendingResult, 'attemptId' | 'game' | 'level' | 'mistakes' | 'hints' | 'stars' | 'proof'>): Promise<SubmitResult> {
  let id = p.attemptId
  if (!id) { id = await startAttempt(p.game, p.level); await sleep(MIN_WAIT_MS) }
  try { return await submitAttempt({ attemptId: id, mistakes: p.mistakes, hints: p.hints, stars: p.stars, proof: p.proof }) }
  catch (e) {
    if (e instanceof PlayApiError && e.kind === 'too-fast') { await sleep(MIN_WAIT_MS); return submitAttempt({ attemptId: id, mistakes: p.mistakes, hints: p.hints, stars: p.stars, proof: p.proof }) }
    throw e
  }
}

/** Retries queued results. Stops at the first network failure; drops results the server rejects for good. Returns how many were delivered. */
export async function flushPending(uid: string): Promise<number> {
  let list = readPending(uid)
  let delivered = 0
  for (const p of [...list]) {
    try { await deliver(p); delivered++; list = list.filter((x) => x !== p && !(x.at === p.at && x.game === p.game && x.level === p.level)); writePendingRaw(uid, list) }
    catch (e) {
      if (e instanceof PlayApiError && (e.kind === 'network' || e.kind === 'auth' || e.kind === 'not-installed')) break
      list = list.filter((x) => !(x.at === p.at && x.game === p.game && x.level === p.level)); writePendingRaw(uid, list) // rejected for good (e.g. attempt not found)
    }
  }
  return delivered
}
