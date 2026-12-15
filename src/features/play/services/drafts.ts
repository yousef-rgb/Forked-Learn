import type { GameId } from '../config'

/** The student's in-progress program / code for a level, kept on this device per account so a reload or a retry never loses work. */
const key = (uid: string, game: GameId, level: number) => `forked.play.draft.${uid}.${game}.${level}`
export function loadDraft(uid: string, game: GameId, level: number): unknown {
  try { const raw = localStorage.getItem(key(uid, game, level)); return raw ? (JSON.parse(raw) as { v: unknown }).v : null } catch { return null }
}
export function saveDraft(uid: string, game: GameId, level: number, v: unknown) {
  try { localStorage.setItem(key(uid, game, level), JSON.stringify({ v, at: Date.now() })) } catch { /* storage full or blocked: the game still works */ }
}
export function clearDraft(uid: string, game: GameId, level: number) { try { localStorage.removeItem(key(uid, game, level)) } catch { /* ignore */ } }

/** Per-game tutorial flag: the "how to play" tips can be hidden for good once a game has been cleared. */
export const tipsHidden = (uid: string, game: GameId) => { try { return localStorage.getItem(`forked.play.tips.${uid}.${game}`) === '1' } catch { return false } }
export const hideTips = (uid: string, game: GameId, hide: boolean) => { try { localStorage.setItem(`forked.play.tips.${uid}.${game}`, hide ? '1' : '0') } catch { /* ignore */ } }
