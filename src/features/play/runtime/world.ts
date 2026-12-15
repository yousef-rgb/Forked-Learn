import { WORLD_MAX_BYTES, WORLD_MAX_EVENTS, WORLD_MAX_TEXT } from './limits'

/**
 * Code-to-World protocol. A student's program (Python or JavaScript, inside its Web Worker) never touches the game. It can only
 * RECORD requests from a fixed list of approved commands; when the run ends the worker hands back that list as plain JSON text.
 * The host treats that text as UNTRUSTED input: it is parsed here, every command is checked against the table below (exact keys,
 * types and ranges), anything else is dropped and counted, and only then does the pure simulation (gameplay/station.ts) decide
 * what the commands DO. The program cannot name a function, a DOM node, a URL or any application state, so there is nothing to
 * escape into: a forged or tampered list can at worst contain approved commands, which a legitimate program could also send.
 */
export type WorldEvent =
  | { k: 'activateCell'; id: number }
  | { k: 'openDoor'; id: number }
  | { k: 'sendMessage'; text: string }
  | { k: 'restock'; item: string; qty: number }

export type WorldCommand = WorldEvent['k']
/** The complete list of approved commands. Adding one means adding it here, in the simulation, and in both sandbox preludes. */
export const WORLD_COMMANDS: readonly WorldCommand[] = ['activateCell', 'openDoor', 'sendMessage', 'restock']

export interface ParsedEvents { events: WorldEvent[]; rejected: number; truncated: boolean }

const isInt = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= lo && v <= hi
/** True when the text contains a control character (newlines, tabs, escape codes...). */
const hasControl = (s: string) => { for (const ch of s) { const c = ch.codePointAt(0) ?? 0; if (c < 32 || c === 127) return true } return false }
const ITEM = /^[a-z0-9][a-z0-9 _-]{0,23}$/i
const exactKeys = (o: Record<string, unknown>, keys: string[]) => { const k = Object.keys(o); return k.length === keys.length && keys.every((x) => k.includes(x)) }

/** Checks one command. Returns the clean command or null. Never throws. */
export function parseWorldEvent(v: unknown): WorldEvent | null {
  try { return check(v) } catch { return null } // hostile objects (throwing getters, proxies) are simply refused
}
function check(v: unknown): WorldEvent | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null
  const o = v as Record<string, unknown>
  switch (o.k) {
    case 'activateCell': return exactKeys(o, ['k', 'id']) && isInt(o.id, 0, 999) ? { k: 'activateCell', id: o.id } : null
    case 'openDoor': return exactKeys(o, ['k', 'id']) && isInt(o.id, 0, 999) ? { k: 'openDoor', id: o.id } : null
    case 'sendMessage': return exactKeys(o, ['k', 'text']) && typeof o.text === 'string' && o.text.length <= WORLD_MAX_TEXT && !hasControl(o.text) ? { k: 'sendMessage', text: o.text } : null
    case 'restock': return exactKeys(o, ['k', 'item', 'qty']) && typeof o.item === 'string' && ITEM.test(o.item) && isInt(o.qty, 1, 99) ? { k: 'restock', item: o.item, qty: o.qty } : null
    default: return null
  }
}

/** Parses what a worker sent back (JSON text or an already-parsed array). Never throws; bad input becomes `rejected`. */
export function parseWorldEvents(raw: unknown): ParsedEvents {
  let list: unknown = raw
  if (typeof raw === 'string') {
    if (raw.length > WORLD_MAX_BYTES) return { events: [], rejected: 1, truncated: true }
    try { list = JSON.parse(raw) } catch { return { events: [], rejected: 1, truncated: false } }
  }
  if (list === undefined || list === null) return { events: [], rejected: 0, truncated: false }
  if (!Array.isArray(list)) return { events: [], rejected: 1, truncated: false }
  const events: WorldEvent[] = []
  let rejected = 0
  for (const item of list.slice(0, WORLD_MAX_EVENTS)) { const e = parseWorldEvent(item); if (e) events.push(e); else rejected++ }
  return { events, rejected, truncated: list.length > WORLD_MAX_EVENTS }
}
