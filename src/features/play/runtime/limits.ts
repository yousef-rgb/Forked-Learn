/** Limits and lockdown list shared by the Python and JavaScript sandboxes (and by the tests). */
export const RUN_LIMIT_MS = 4000
export const OUTPUT_CAP = 20_000
export const TEST_MARKER = '@@FORKED-TESTS@@'
/**
 * Capabilities removed from the worker's global scope (own properties AND the prototype chain) right before student code runs.
 * The worker has no DOM, no cookies, no localStorage and no Supabase session; CSP also limits where it may connect. This list is
 * defence in depth, not a complete security boundary: see the "Security considerations" section of the README.
 */
export const BLOCKED_GLOBALS = ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'importScripts', 'indexedDB', 'caches', 'Worker', 'SharedWorker', 'BroadcastChannel', 'WebTransport'] as const

/** Code-to-World channel: the only things a program may ask the game to do (see world.ts). */
export const WORLD_MAX_EVENTS = 200
export const WORLD_MAX_TEXT = 80
/** Hard cap on the serialized event list the host will even try to parse. */
export const WORLD_MAX_BYTES = 40_000
