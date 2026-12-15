import { DAILY, GAME_ORDER, LEVELS_PER_GAME, type GameId } from '../config'

/** UTC day key, e.g. 2026-11-21. The server uses the same UTC day, so client and database always agree on "today". */
export const utcDay = (d: Date = new Date()) => d.toISOString().slice(0, 10)

const dayNumber = (key: string) => Math.floor(Date.UTC(+key.slice(0, 4), +key.slice(5, 7) - 1, +key.slice(8, 10)) / 86_400_000)
const EPOCH = dayNumber(DAILY.epoch)

export const dailySlot = (key: string) => ((((dayNumber(key) - EPOCH) * DAILY.step) % DAILY.slots) + DAILY.slots) % DAILY.slots

/** The predefined challenge for a day. slot -> (game = order[slot mod 4], level = slot div 4 + 1); the same table is seeded in SQL. */
export function dailyChallenge(key: string = utcDay()): { slot: number; game: GameId; level: number } {
  const slot = dailySlot(key)
  return { slot, game: GAME_ORDER[slot % GAME_ORDER.length], level: (Math.floor(slot / GAME_ORDER.length) % LEVELS_PER_GAME) + 1 }
}
