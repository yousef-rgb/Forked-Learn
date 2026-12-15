import { EMPTY_LOCAL, parseLocal, type WorldLocal } from '../world/regions'

/**
 * Device-local state of the world: collected shards, the chosen beacon, finished practice missions and where the camera was.
 * It lives in this browser only (per account) and is NEVER sent anywhere or counted as XP/mastery; clearing site data removes it.
 * Verified progress (levels, XP, achievements) always comes from the server summary instead.
 */
const key = (uid: string) => `forked.play.world.${uid}`
export function loadWorld(uid: string): WorldLocal {
  try { return parseLocal(JSON.parse(localStorage.getItem(key(uid)) ?? 'null')) } catch { return EMPTY_LOCAL }
}
export function saveWorld(uid: string, w: WorldLocal) {
  try { localStorage.setItem(key(uid), JSON.stringify(w)) } catch { /* storage full or blocked: the world still works this session */ }
}

/** Station Ops drafts: one per mission and language, on this device only. */
const dkey = (uid: string, mission: string, lang: string) => `forked.play.station.${uid}.${mission}.${lang}`
export function loadStationDraft(uid: string, mission: string, lang: string): string | null {
  try { const v = localStorage.getItem(dkey(uid, mission, lang)); return typeof v === 'string' && v.length <= 20_000 ? v : null } catch { return null }
}
export function saveStationDraft(uid: string, mission: string, lang: string, code: string) {
  try { localStorage.setItem(dkey(uid, mission, lang), code) } catch { /* the draft is simply not kept */ }
}
export function clearStationDraft(uid: string, mission: string, lang: string) { try { localStorage.removeItem(dkey(uid, mission, lang)) } catch { /* nothing to clear */ } }
