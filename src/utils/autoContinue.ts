/**
 * Auto-continue for multi-file projects (pure logic: no DOM, no network, no React, no clock unless it is passed in).
 *
 * The backend builds a project in time-sliced rounds; a round can end with planned files still missing. The client then sends a hidden
 * "continue" turn and merges the new blocks into the SAME message. This file holds every decision of that loop so it can be tested:
 *   · the optional `forked` SSE event (project_status)             · which files are missing (event and/or plan-vs-files diff)
 *   · continue / stop decisions, stall detection, round limit        · retry back-off and the 30-requests-per-minute window
 *   · merging round texts into one message, and fitting it into the database column
 */
import { fileStatuses, mergeProject, parseProjectSegments, projectSlug, sanitizePath, unwrapProjectFences, type Project, type ProjectFile } from './project'

export const BUILD_LIMITS = {
  /** Rounds per build, counting the user's own request as round 1. */
  maxRounds: 60,
  /** Minimum pause between two rounds. */
  minGapMs: 800,
  /** Consecutive rounds without a new complete file before the loop gives up. */
  maxStalls: 2,
  /** Tries per round (network / 429 / 5xx). */
  maxTries: 3,
  /** A `retryAfterMs` from the server is never trusted beyond this. */
  maxRetryAfterMs: 60_000,
  /** Backend limit: 600 chat requests per minute (see RATE_LIMIT_PER_MIN). The loop keeps `rateHeadroom` slots free for the user's own messages. */
  ratePerMin: 300,
  rateHeadroom: 2,
  backoffBaseMs: 1500,
  backoffRateBaseMs: 4000,
  backoffCapMs: 30_000,
} as const

/* ───────────── the `forked` SSE event ───────────── */
export type ProjectStatus = 'complete' | 'incomplete' | 'failed'
export type ProjectReason = 'time' | 'calls' | 'tokens' | 'providers' | 'size' | 'stall' | 'none' | 'unknown'
const STATUSES: readonly string[] = ['complete', 'incomplete', 'failed']
const REASONS: readonly string[] = ['time', 'calls', 'tokens', 'providers', 'size', 'stall', 'none']
export interface ProjectStatusEvent { status: ProjectStatus; missing: string[]; reason: ProjectReason; round: number; retryAfterMs: number }

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

/** The value of `{"forked": …}`. Anything that is not a well-formed project_status returns null (the caller then ignores it). */
export function parseForkedEvent(v: unknown): ProjectStatusEvent | null {
  if (!isObj(v) || v.type !== 'project_status' || typeof v.status !== 'string' || !STATUSES.includes(v.status)) return null
  const missing: string[] = []
  if (Array.isArray(v.missing)) {
    for (const raw of v.missing) {
      const p = sanitizePath(raw)
      if (p && !missing.includes(p)) missing.push(p)
      if (missing.length >= 100) break
    }
  }
  const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) && x >= 0 ? x : 0)
  return {
    status: v.status as ProjectStatus,
    missing,
    reason: typeof v.reason === 'string' && REASONS.includes(v.reason) ? (v.reason as ProjectReason) : 'unknown',
    round: Math.floor(num(v.round)),
    retryAfterMs: Math.min(num(v.retryAfterMs), BUILD_LIMITS.maxRetryAfterMs),
  }
}

/* ───────────── which files are missing ───────────── */
type ProjectLike = { plan?: readonly string[]; files: readonly ProjectFile[] }
export interface ProjectSummary {
  /** planned + generated files (+ files only the server named as missing) */ total: number
  done: number; writing: number; planned: number; cut: number
  /** planned or cut files, in plan order, then paths only the server named */ missing: string[]
}

/**
 * Counts per state. planned / cut = missing. Paths the server listed as missing that the parsed project knows nothing about are
 * missing too; a server-listed path that is already done is not.
 */
export function summarizeProject(project: ProjectLike, live: boolean, serverMissing: readonly string[] = []): ProjectSummary {
  const st = fileStatuses(project, live)
  const known = new Set(st.map((s) => s.path))
  const s: ProjectSummary = { total: st.length, done: 0, writing: 0, planned: 0, cut: 0, missing: [] }
  for (const e of st) {
    s[e.status] += 1
    if (e.status === 'planned' || e.status === 'cut') s.missing.push(e.path)
  }
  for (const p of serverMissing) if (!known.has(p)) { known.add(p); s.planned += 1; s.total += 1; s.missing.push(p) }
  return s
}

export const missingFiles = (project: ProjectLike, event?: ProjectStatusEvent | null, live = false): string[] => summarizeProject(project, live, event?.missing).missing

/** Paths of the complete files. */
export function doneFiles(project: ProjectLike | null | undefined, live = false): Set<string> {
  return new Set(project ? fileStatuses(project, live).filter((s) => s.status === 'done').map((s) => s.path) : [])
}

/** How many complete files this round added. */
export function newDoneCount(before: ReadonlySet<string>, after: ReadonlySet<string>): number {
  let n = 0
  for (const p of after) if (!before.has(p)) n++
  return n
}
/** Consecutive rounds without a new complete file. */
export const nextStalls = (prev: number, gained: number): number => (gained > 0 ? 0 : prev + 1)

/* ───────────── decisions ───────────── */
export type BuildOutcome = 'complete' | 'stopped' | 'stalled' | 'failed' | 'limit'
export interface DecideInput {
  /** rounds finished so far (the user's own request is round 1) */ round: number
  maxRounds?: number; maxStalls?: number
  /** consecutive finished rounds without a new complete file */ stalls: number
  /** the project_status of the round that just ended; null / undefined for an older backend */ event?: ProjectStatusEvent | null
  /** from missingFiles() */ missing: readonly string[]
}
export type Decision =
  | { kind: 'continue'; waitMs: number }
  | { kind: 'complete' }
  | { kind: 'failed'; reason: string }
  | { kind: 'stalled'; reason: string }
  | { kind: 'limit' }

export const waitBeforeRound = (event?: ProjectStatusEvent | null): number =>
  Math.max(Math.min(event?.retryAfterMs ?? 0, BUILD_LIMITS.maxRetryAfterMs), BUILD_LIMITS.minGapMs)

/**
 * What to do after a round. The server's word wins when it speaks: `failed` stops, `complete` stops (the card still offers "continue"
 * if the plan shows files missing), `incomplete` continues. Without an event (older backend) the plan / files diff decides.
 */
export function decideNext(i: DecideInput): Decision {
  const maxRounds = i.maxRounds ?? BUILD_LIMITS.maxRounds
  const maxStalls = i.maxStalls ?? BUILD_LIMITS.maxStalls
  const ev = i.event ?? null
  if (ev?.status === 'failed') return { kind: 'failed', reason: ev.reason }
  if (ev?.status === 'complete') return { kind: 'complete' }
  if (ev?.status !== 'incomplete' && i.missing.length === 0) return { kind: 'complete' }
  if (i.stalls >= maxStalls) return { kind: 'stalled', reason: ev && ev.reason !== 'none' && ev.reason !== 'unknown' ? ev.reason : 'stall' }
  if (i.round >= maxRounds) return { kind: 'limit' }
  return { kind: 'continue', waitMs: waitBeforeRound(ev) }
}

/** Does the first answer need a loop at all? Only tagged projects do; plain answers never start one. */
export function shouldStartBuild(text: string, event?: ProjectStatusEvent | null, opts: { maxRounds?: number } = {}): boolean {
  if (!/<forked-project\b/i.test(text)) return false
  const name = projectNameOf(text)
  const project = mergedProjectOf(text, name)
  const missing = project ? missingFiles(project, event, false) : (event?.missing ?? [])
  return decideNext({ round: 1, stalls: 0, event, missing, maxRounds: opts.maxRounds }).kind === 'continue'
}

/* ───────────── retries and the request window ───────────── */
/** Network problems, timeouts, 429 and 5xx are worth another try; auth / invalid / config / aborted are not. */
export const isRetryable = (code: string): boolean => code === 'network' || code === 'timeout' || code === 'server' || code === 'rate'

/** Exponential back-off for try number `attempt` (1-based) that just failed: 1.5 s, 3 s, 6 s … (429: 4 s, 8 s …), capped, ±20 % jitter from `rand`. */
export function backoffMs(attempt: number, code: string, rand: () => number = () => 0.5): number {
  const base = code === 'rate' ? BUILD_LIMITS.backoffRateBaseMs : BUILD_LIMITS.backoffBaseMs
  const raw = Math.min(BUILD_LIMITS.backoffCapMs, base * 2 ** (Math.max(1, Math.floor(attempt)) - 1))
  return Math.round(raw * (0.8 + 0.4 * rand()))
}

/** Sliding window over the last `windowMs`. `waitMs(reserve)` = how long until a request fits while `reserve` slots stay free. */
export function createRateLimiter(max: number = BUILD_LIMITS.ratePerMin, windowMs = 60_000, now: () => number = Date.now) {
  const stamps: number[] = []
  const prune = (t: number) => { while (stamps.length && stamps[0] <= t - windowMs) stamps.shift() }
  return {
    note() { const t = now(); prune(t); stamps.push(t) },
    count() { prune(now()); return stamps.length },
    waitMs(reserve = 0): number {
      const t = now(); prune(t)
      const cap = Math.max(1, max - reserve)
      if (stamps.length < cap) return 0
      return Math.max(0, stamps[stamps.length - cap] + windowMs - t)
    },
  }
}

/** One loop per key (conversation) at a time. acquire() returns a release function, or null while that key is already running. */
export function createLoopGuard() {
  const active = new Set<string>()
  return {
    acquire(key: string): (() => void) | null {
      if (active.has(key)) return null
      active.add(key)
      let released = false
      return () => { if (!released) { released = true; active.delete(key) } }
    },
    has: (key: string) => active.has(key),
    size: () => active.size,
  }
}

/* ───────────── the user-facing state of a build ───────────── */
export interface BuildView {
  /** running = a request is in flight · waiting = pause between rounds or before a retry · done = finished (see outcome) */
  phase: 'running' | 'waiting' | 'done'
  /** the round running / about to run; after the end, the number of rounds that ran */ round: number
  maxRounds: number
  outcome?: BuildOutcome
  reason?: string
  retry?: { attempt: number; of: number }
  /** files still missing at the last decision */ missing: string[]
}

/** One calm sentence for a reason code (the server's `reason`, or a client one such as network). Empty when there is nothing useful to say. English text = i18n key. */
export function reasonMessage(reason: string | undefined): string {
  switch (reason) {
    case 'time': return 'This round ran out of time.'
    case 'calls': return 'This round reached its work limit.'
    case 'tokens': return 'This round reached its length limit.'
    case 'providers': return 'The assistant is busy right now.'
    case 'size': return 'The project reached its size limit.'
    case 'stall': return 'The assistant stopped making progress.'
    case 'network': case 'timeout': return 'We couldn’t connect right now. Please check your internet connection and try again.'
    case 'rate': return 'Too many requests. Please wait a moment and try again.'
    case 'auth': return 'Your session expired or you are not allowed to do this. Please log in again.'
    case 'server': case 'invalid': case 'config': return 'The assistant is having a little trouble right now. Please try again in a moment.'
    default: return ''
  }
}

/** The hidden continue turn. The words keep working on a backend that does not know `continue: true`; the list of missing files is capped. */
export function continueMessage(name: string, missing: readonly string[]): string {
  const list = missing.slice(0, 40)
  const more = missing.length - list.length
  const tail = list.length ? ` Missing files: ${list.join(', ')}${more > 0 ? ` (+${more} more)` : ''}.` : ''
  return `Continue the project "${name}": finish any file that was cut off and write only the files that are still missing. Use the same project name.${tail}`
}

/* ───────────── merging rounds into one message ───────────── */
interface Span { start: number; end: number; closed: boolean; tag: string }
/** The project blocks of a text, found the same way parseProjectSegments finds them. A block with no closing tag runs to the end. */
function scanBlocks(src: string): Span[] {
  const out: Span[] = []
  const re = /<forked-project\b([^>]*)>/gi
  let m: RegExpExecArray | null
  while ((m = re.exec(src))) {
    const bodyStart = m.index + m[0].length
    const closeRe = /<\/forked-project\s*>/gi; closeRe.lastIndex = bodyStart
    const c = closeRe.exec(src)
    const end = c ? c.index + c[0].length : src.length
    out.push({ start: m.index, end, closed: !!c, tag: m[0] })
    re.lastIndex = end
  }
  return out
}

const encodeAttr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
/** The opening tag with its `name` attribute set to `name` (added when missing). Other attributes are untouched. */
function renameTag(tag: string, name: string): string {
  const val = encodeAttr(name)
  for (const m of tag.matchAll(/([\w:-]+)(\s*=\s*)(?:"[^"]*"|'[^']*')/g)) {
    if (m[1].toLowerCase() === 'name') return `${tag.slice(0, m.index)}${m[1]}${m[2]}"${val}"${tag.slice(m.index + m[0].length)}`
  }
  return tag.replace(/^<forked-project\b/i, `<forked-project name="${val}"`)
}

/** A stream that stopped inside a tag leaves `<forked-fil` at the end: drop that fragment. */
function cutTail(s: string): string {
  const lt = s.lastIndexOf('<')
  if (lt < 0 || s.indexOf('>', lt) >= 0) return s
  const frag = s.slice(lt).toLowerCase()
  const tags = ['<forked-project', '</forked-project', '<forked-file', '</forked-file']
  return frag.length < 400 && (tags.some((t) => t.startsWith(frag)) || /^<\/?forked-(?:project|file)\b/.test(frag)) ? s.slice(0, lt) : s
}

/** Closes a project block that ended without its closing tag (the file inside, if any, stays unfinished = cut). */
export function sealOpenProject(raw: string): string {
  const src = unwrapProjectFences(cutTail(raw))
  const last = scanBlocks(src).at(-1)
  return last && !last.closed ? `${src}\n</forked-project>` : src
}

/** The name of the first project in a text (null when there is none). It is the name every later round is forced to use. */
export function projectNameOf(text: string): string | null {
  for (const s of parseProjectSegments(text)) if (s.type === 'project') return s.project.name
  return null
}

/** Every project block of `name` in the text, merged (later files win). null when there is none. */
export function mergedProjectOf(text: string, name: string | null): Project | null {
  let key = name ? projectSlug(name) : undefined
  let acc: Project | undefined
  for (const s of parseProjectSegments(text)) {
    if (s.type !== 'project') continue
    if (key === undefined) key = s.project.key
    if (s.project.key !== key) continue
    acc = mergeProject(acc, s.project)
  }
  return acc ?? null
}

/**
 * The text of one message built from several rounds.
 *  - the first round keeps its introduction and its project blocks; its closing remarks are dropped when more rounds follow;
 *  - later rounds contribute only their project blocks, every opening tag renamed to the first project's name, so the
 *    cards merge into ONE project (same key) and the name never drifts;
 *  - `final`: the last round's closing text (the backend's report) is kept; for a live message (final: false) it is not;
 *  - open blocks are closed, so a cut file is a cut file and never swallows the next round's tags.
 * One round that is final comes back unchanged (exactly what the server sent), unless `seal` asks to close an open block.
 */
export function composeRounds(rounds: readonly string[], name: string | null, opts: { final: boolean; seal?: boolean }): string {
  if (!rounds.length) return ''
  if (rounds.length === 1 && opts.final) return opts.seal ? sealOpenProject(rounds[0]) : rounds[0]
  const parts: string[] = []
  rounds.forEach((raw, i) => {
    const src = unwrapProjectFences(cutTail(raw))
    const spans = scanBlocks(src)
    const last = i === rounds.length - 1
    if (i === 0) { const before = src.slice(0, spans[0]?.start ?? src.length).replace(/\s+$/, ''); if (before.trim()) parts.push(before) }
    for (const s of spans) {
      let block = src.slice(s.start, s.end)
      if (i > 0 && name) block = renameTag(s.tag, name) + block.slice(s.tag.length)
      parts.push(s.closed ? block : `${block}\n</forked-project>`)
    }
    if (last && opts.final) {
      const after = spans.length ? src.slice(spans[spans.length - 1].end) : i === 0 ? '' : src
      if (after.trim()) parts.push(after.replace(/^\s+/, ''))
    }
  })
  return parts.join('\n')
}

/** The text on screen while a later round is still arriving: everything committed so far + the blocks of the live round (renamed, not sealed). */
export function appendLiveRound(base: string, rawText: string, name: string | null): string {
  const liveRaw = cutTail(rawText) // a chunk that ends on "<f" would otherwise show a phantom second card for a moment
  const spans = scanBlocks(liveRaw)
  if (!spans.length) return base
  const blocks = spans.map((s) => { const b = liveRaw.slice(s.start, s.end); return name ? renameTag(s.tag, name) + b.slice(s.tag.length) : b })
  return base ? `${base}\n${blocks.join('\n')}` : blocks.join('\n')
}

/* ───────────── saving ───────────── */
/**
 * Fits a message into the database column (`max` characters). A plain slice would cut a file in half and drop the closing tags;
 * this cuts back to the last complete <forked-file> and closes the project, so what is kept is a clean subset of the files.
 * The files that no longer fit show as "planned", and "continue" can write them again.
 */
export function fitProjectBody(text: string, max: number): string {
  if (text.length <= max) return text
  if (!/<forked-project\b/i.test(text)) return text.slice(0, max)
  const room = Math.max(0, max - 24)
  const head = text.slice(0, room)
  const closeFile = /<\/forked-file\s*>/gi
  let cut = -1, m: RegExpExecArray | null
  while ((m = closeFile.exec(head))) cut = m.index + m[0].length
  if (cut < 0 || !/<forked-project\b/i.test(head)) return head
  const body = head.slice(0, cut)
  const opens = (body.match(/<forked-project\b/gi) ?? []).length
  const closes = (body.match(/<\/forked-project\s*>/gi) ?? []).length
  return opens > closes ? `${body}\n</forked-project>` : body
}
