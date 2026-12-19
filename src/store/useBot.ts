import { useCallback, useEffect, useRef, useState } from 'react'
import { BotError, MAX_CHAT_FILES, chatLimiter, askOnce, clearChat, enhanceImagePrompt, streamChat, type FileRef } from '../services/botApi'
import { buildMessage, planUploads, type PreparedFile } from '../services/fileReader'
import { LIMITS, fileToDataUrl, generateImage, snapDimension, urlToDataUrl, validateDimensions, validateImageFile, type Quality } from '../services/imageGen'
import { isImageConfigured } from '../lib/env'
import { detectIntent, mentionsUpload, parseRepeat, type Intent } from '../services/intent'
import { RECREATE, directPrompt, withKeepClause } from '../services/promptDirector'
import { newOverlay, readOverlay, splitArabicText, styleDirective, type Overlay, type StyleId } from '../services/studio'
import { finalBlob } from '../services/composeImage'
import { FRIENDLY, friendlyError, isLeakedProviderDump } from '../services/friendly'
import {
  deleteConversation, deleteFiles, deleteMessages, downloadBlob, ensureConversation, filePath, importLocalHistory, listConversations, loadConversation, newId, saveFile, saveMessage, shareLink, signedUrl, touchConversation,
  type ChatFile, type Conv, type StoredMsg,
} from '../services/chatStore'
import { extractFences, guessFileName, lineCount } from '../utils/codeFiles'
import { stripProjects } from '../utils/project'
import { BUILD_LIMITS, appendLiveRound, createLoopGuard, isRetryable, projectNameOf, shouldStartBuild, type BuildView, type ProjectStatusEvent } from '../utils/autoContinue'
import { runBuildLoop, type LoopDeps, type LoopResult } from '../utils/buildLoop'
import { downloadUrl } from '../utils/download'

export type Mode = 'auto' | 'chat' | 'image'
export interface Gen {
  status: 'loading' | 'done' | 'error' | 'cancelled'
  kind: 'generate' | 'edit'
  prompt: string; enhanced?: string
  width: number; height: number; quality: Quality
  url?: string; temporary?: boolean; mime?: string; error?: string
  /** Reference images (data URLs), kept in memory only. After a reload they are read again from `sources`. */
  refs: string[]
  /** Storage ids of the reference images, saved with the message so an edit can be repeated any time. */
  sources?: string[]
  /** Words the site draws over the picture (Arabic comes out right that way). */
  overlay?: Overlay
  style?: StyleId
  /** The engineered prompt actually sent to the model. Saved, never shown. */
  final?: string; finalEnhance?: 'off' | 'auto' | 'on'
  /** The image is kept in Supabase Storage under this file id (so it survives reloads and other devices). */
  fileId?: string
  /** Copying the image into storage failed. */
  saveFailed?: boolean
}
export interface Attachment { id: string; name: string; url: string; image: boolean }
export interface FileChip { id: string; name: string; size: number; kind: 'image' | 'code'; language?: string; lines?: number }
export interface Msg {
  id: string; role: 'user' | 'ai'; at: number; text?: string; error?: boolean
  /** A calm notice from the app itself (no copy / retry buttons). */
  info?: boolean
  /** In-memory image previews (blob URLs, never persisted). */
  attachments?: Attachment[]
  /** Persisted file chips (names only, never the content). */
  files?: FileChip[]
  gen?: Gen
  /** The answer is still arriving (live stream / progressive reveal). */
  streaming?: boolean
  /** The user pressed Stop, or the connection dropped, after part of the answer arrived. */
  stopped?: boolean
  /** Short note shown under a partial answer that ended with an error. */
  failNote?: string
  /** A project build is paused between two rounds: what is on screen is a clean, closed project and may be saved (never persisted itself). */
  checkpoint?: boolean
}
export interface SendOpts { mode: Mode; width: number; height: number; enhance: boolean; quality: Quality; /** take the aspect ratio of the reference image */ autoSize?: boolean; style?: StyleId }
export interface Pending { original: string; enhanced: string; intent: 'generate' | 'edit'; files: File[]; opts: SendOpts }

const uid = newId
/** About one megapixel in the shape of the reference, so an edited photo is never squeezed into a square. */
async function sizeLike(ref: string): Promise<{ width: number; height: number } | null> {
  try {
    const bmp = await createImageBitmap(await (await fetch(ref)).blob())
    const ratio = Math.min(2, Math.max(0.5, bmp.width / bmp.height))
    bmp.close()
    return { width: snapDimension(Math.sqrt(1_048_576 * ratio)), height: snapDimension(Math.sqrt(1_048_576 / ratio)) }
  } catch { return null }
}

/** Messages saved before `sources` existed: an edit used the photos sent with it, else the picture before it. */
function inferSources(list: Msg[]): Msg[] {
  let uploads: string[] = [], lastImage: string | undefined
  return list.map((m) => {
    if (m.role === 'user') { uploads = m.attachments?.map((a) => a.id) ?? []; return m }
    const g = m.gen
    if (!g) return m
    const sources = g.sources ?? (g.kind === 'edit' ? (uploads.length ? uploads : lastImage ? [lastImage] : undefined) : undefined)
    if (g.fileId) lastImage = g.fileId
    return { ...m, gen: { ...g, sources } }
  })
}

/** What to run when a picture is made again: the same prompt with the same source images, or the picture itself as the source. */
function repeatOf(g: Gen): Gen {
  const base: Gen = { ...g, status: 'loading', url: undefined, fileId: undefined, temporary: undefined, error: undefined, saveFailed: undefined }
  if (g.sources?.length || g.refs.length || !g.fileId) return base
  return { ...base, kind: 'edit', sources: [g.fileId], refs: [], final: `${RECREATE}\n\n${g.final ?? g.enhanced ?? g.prompt}`, finalEnhance: 'auto' }
}

const titleOf = (text: string, files: { name: string }[]) => text.trim().replace(/\s+/g, ' ').slice(0, 60) || files[0]?.name.slice(0, 60) || 'New chat'
const mimeExt = (mime: string) => (mime === 'image/jpeg' ? 'jpg' : mime === 'image/webp' ? 'webp' : mime === 'image/gif' ? 'gif' : 'png')

/** A message is written to the database only once it is final: not while the answer is arriving or an image is being made. */
function isSettled(m: Msg): boolean {
  if (m.streaming) return !!m.checkpoint
  const g = m.gen
  if (!g) return true
  return g.status === 'done' && (!!g.fileId || (!!g.saveFailed && !g.temporary && !!g.url))
}
/** Changes whenever something worth saving about the message changes. */
const sigOf = (m: Msg) =>
  m.role === 'user'
    ? `u|${m.text ?? ''}|${m.files?.length ?? 0}`
    : `a|${m.text?.length ?? 0}|${m.error ? 1 : 0}|${m.info ? 1 : 0}|${m.stopped ? 1 : 0}|${m.failNote ?? ''}|${m.gen ? `${m.gen.status}|${m.gen.fileId ?? ''}|${!m.gen.temporary && m.gen.url ? m.gen.url : ''}` : ''}`

function toStored(m: Msg): StoredMsg {
  const g = m.gen
  return {
    id: m.id, role: m.role, at: m.at, text: m.text, info: m.info, error: m.error, stopped: m.stopped, failNote: m.failNote,
    files: m.files ?? null,
    gen: g ? { status: 'done', overlay: g.overlay, style: g.style, sources: g.sources, final: g.final, finalEnhance: g.finalEnhance, kind: g.kind, prompt: g.prompt, enhanced: g.enhanced, width: g.width, height: g.height, quality: g.quality, mime: g.mime, fileId: g.fileId, url: !g.temporary && g.url ? g.url : undefined } : null,
  }
}

const asChips = (v: unknown): FileChip[] =>
  Array.isArray(v) ? v.filter((c): c is FileChip => !!c && typeof c === 'object' && typeof (c as FileChip).id === 'string' && typeof (c as FileChip).name === 'string' && ((c as FileChip).kind === 'image' || (c as FileChip).kind === 'code')) : []
const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d)

function fromStored(s: StoredMsg, files: Map<string, ChatFile>): Msg {
  if (s.gen) {
    const g = s.gen
    const fileId = typeof g.fileId === 'string' ? g.fileId : undefined
    const url = (fileId ? files.get(fileId)?.url : undefined) ?? (typeof g.url === 'string' ? g.url : undefined)
    const base: Omit<Gen, 'status' | 'url' | 'temporary' | 'error'> = {
      kind: g.kind === 'edit' ? 'edit' : 'generate', prompt: typeof g.prompt === 'string' ? g.prompt : '', enhanced: typeof g.enhanced === 'string' ? g.enhanced : undefined,
      width: num(g.width, 1024), height: num(g.height, 1024), quality: g.quality === 'fast' || g.quality === 'max' ? g.quality : 'balanced',
      mime: typeof g.mime === 'string' ? g.mime : undefined, fileId, refs: [],
      overlay: readOverlay(g.overlay), style: styleDirective(g.style as string) ? (g.style as StyleId) : undefined,
      sources: Array.isArray(g.sources) ? g.sources.filter((x): x is string => typeof x === 'string') : undefined,
      final: typeof g.final === 'string' ? g.final : undefined,
      finalEnhance: g.finalEnhance === 'off' || g.finalEnhance === 'on' || g.finalEnhance === 'auto' ? g.finalEnhance : undefined,
    }
    const gen: Gen = url ? { ...base, status: 'done', url, temporary: false } : { ...base, status: 'error', error: 'This image is no longer available.' }
    return { id: s.id, role: 'ai', at: s.at, gen }
  }
  if (s.role === 'user') {
    const chips = asChips(s.files)
    const attachments: Attachment[] = chips.flatMap((c) => { const url = c.kind === 'image' ? files.get(c.id)?.url : undefined; return url ? [{ id: c.id, name: c.name, url, image: true }] : [] })
    return { id: s.id, role: 'user', at: s.at, text: s.text, files: chips.length ? chips : undefined, attachments: attachments.length ? attachments : undefined }
  }
  return { id: s.id, role: 'ai', at: s.at, text: s.text, error: s.error, info: s.info, stopped: s.stopped, failNote: s.failNote }
}

const releaseBlobs = (list: Msg[]) => list.forEach((m) => {
  m.attachments?.forEach((a) => { if (a.url.startsWith('blob:')) URL.revokeObjectURL(a.url) })
  if (m.gen?.url?.startsWith('blob:')) URL.revokeObjectURL(m.gen.url)
})

/** Resolves true after `ms`, or false at once when the signal aborts first. */
const sleepAbortable = (ms: number, signal: AbortSignal) => new Promise<boolean>((resolve) => {
  if (signal.aborted) { resolve(false); return }
  let t = 0
  const onAbort = () => { window.clearTimeout(t); resolve(false) }
  t = window.setTimeout(() => { signal.removeEventListener('abort', onAbort); resolve(true) }, ms)
  signal.addEventListener('abort', onAbort, { once: true })
})

/** Releases queued text a few characters per animation frame (adaptive: big bursts catch up fast, slow streams stay immediate). */
function createDrain(apply: (id: string, chunk: string) => void, onIdle: (id: string) => void) {
  let id = '', queue = '', raf = 0, ended = false
  const tick = () => {
    raf = 0
    if (!queue) { if (ended) { ended = false; onIdle(id) } return }
    let n = Math.max(2, Math.ceil(queue.length / 28))
    const c = queue.charCodeAt(Math.min(n, queue.length) - 1)
    if (c >= 0xd800 && c <= 0xdbff) n++ // never split an emoji / surrogate pair
    apply(id, queue.slice(0, n)); queue = queue.slice(n)
    raf = requestAnimationFrame(tick)
  }
  const kick = () => { if (!raf) raf = requestAnimationFrame(tick) }
  const cancel = () => { if (raf) cancelAnimationFrame(raf); raf = 0; queue = ''; ended = false }
  return {
    start(newId: string) { cancel(); id = newId },
    push(c: string) { queue += c; if (document.hidden) { apply(id, queue); queue = '' } else kick() },
    end() { ended = true; if (document.hidden) { apply(id, queue); queue = ''; ended = false; onIdle(id) } else kick() },
    cancel,
    pending: () => queue.length,
  }
}

/** `alwaysBuild`: the dedicated AI Builder page; every message is a build request and the chat's own Build-mode switch is left untouched. */
export function useBot(userId: string | null, email: string, notify: (title: string, body?: string) => void, opts: { alwaysBuild?: boolean } = {}) {
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [convs, setConvs] = useState<Conv[]>([])
  const [files, setFiles] = useState<ChatFile[]>([])
  /** The conversation on screen. A brand-new chat has an id already but no row in the database until its first message. */
  const [activeId, setActiveId] = useState(() => uid())
  /** First load of the history list. */
  const [loading, setLoading] = useState(!!userId)
  /** Opening another conversation. */
  const [opening, setOpening] = useState(false)
  const [chatBusy, setChatBusy] = useState(false)
  /** Build mode (remembered per browser): sends mode "build" with each message. */
  const [buildMode, setBuildModeState] = useState<boolean>(() => { if (opts.alwaysBuild) return true; try { return localStorage.getItem('forkedai:buildMode') === '1' } catch { return false } })
  const buildModeRef = useRef(buildMode)
  const setBuildMode = useCallback((on: boolean) => {
    if (opts.alwaysBuild) return
    buildModeRef.current = on; setBuildModeState(on)
    try { localStorage.setItem('forkedai:buildMode', on ? '1' : '0') } catch { /* private mode */ }
  }, [])
  const [enhancing, setEnhancing] = useState(false)
  const [pending, setPending] = useState<Pending | null>(null)
  const [editTarget, setEditTarget] = useState<string | null>(null)
  /** Project builds of this conversation, by message id: progress, round and how each one ended. */
  const [builds, setBuilds] = useState<Record<string, BuildView>>({})
  const activeRef = useRef(activeId)
  const genCtrls = useRef(new Map<string, AbortController>())
  const chatCtrl = useRef<AbortController | null>(null)
  const lastSend = useRef(0)
  const pendingJob = useRef<{ gen: Gen; files: File[]; target?: Msg; autoSize?: boolean } | null>(null)
  const lastPayload = useRef<{ display: string; send: string; imgs: File[]; refs: FileRef[] | Promise<FileRef[]> } | null>(null)
  /** Lets Stop work while the network part is finished but the answer is still being revealed. */
  const stage = useRef<{ netDone: boolean; stop: () => void } | null>(null)
  /** The running project loop (at most one per conversation). `done` settles once its final text is on screen. */
  const loopRef = useRef<{ ctrl: AbortController; convId: string; msgId: string; done: Promise<void> } | null>(null)
  const loopGuard = useRef(createLoopGuard())
  /** What the live round of a project loop is appended to. `cont` is false for the user's own request (shown raw, as before). */
  const roundRef = useRef<{ cont: boolean; base: string; text: string; name: string | null }>({ cont: false, base: '', text: '', name: null })
  const msgsRef = useRef(msgs)
  useEffect(() => { msgsRef.current = msgs }, [msgs])
  useEffect(() => { activeRef.current = activeId }, [activeId])
  // `notify` changes when the language changes; the first load must not run again because of that.
  const notifyRef = useRef(notify)
  useEffect(() => { notifyRef.current = notify }, [notify])

  /* ───────────── saving to Supabase ───────────── */
  /** id → signature of what the database already holds. Anything that differs is written; anything missing from the screen is deleted. */
  const saved = useRef(new Map<string, string>())
  /** Assistant messages whose code blocks were already stored as files. */
  const codeSaved = useRef(new Set<string>())
  const convReady = useRef(new Set<string>())
  const convCreating = useRef(new Map<string, Promise<void>>())
  const titles = useRef(new Map<string, string>())
  const chain = useRef<Promise<unknown>>(Promise.resolve())
  const lastWarn = useRef(0)
  /** All writes run one after another, so a message can never be saved before its conversation exists or after it was deleted. */
  const enqueue = useCallback(<T,>(task: () => Promise<T>): Promise<T> => {
    const run = chain.current.then(task)
    chain.current = run.catch(() => undefined)
    return run
  }, [])
  const warnSave = useCallback((e: unknown) => {
    console.warn('[Forked] chat save failed:', e)
    if (Date.now() - lastWarn.current < 30_000) return
    lastWarn.current = Date.now()
    notify('Could not save your chat', 'Your messages are still here, but they may be missing from your history.')
  }, [notify])
  const ensureConv = useCallback((convId: string): Promise<void> => {
    if (!userId || convReady.current.has(convId)) return Promise.resolve()
    let p = convCreating.current.get(convId)
    if (!p) {
      p = ensureConversation(userId, convId, titles.current.get(convId) ?? 'New chat')
        .then(() => { convReady.current.add(convId) })
        .finally(() => { convCreating.current.delete(convId) })
      convCreating.current.set(convId, p)
    }
    return p
  }, [userId])

  const storeFile = useCallback((convId: string, rec: Omit<ChatFile, 'url' | 'conversationId'>, blob: Blob) => {
    if (!userId) return Promise.resolve()
    return enqueue(async () => { await ensureConv(convId); await saveFile(userId, convId, rec, blob) })
  }, [enqueue, ensureConv, userId])

  /** Code blocks the AI wrote become real files (name + extension), kept next to the uploads. */
  const storeCode = useCallback(async (convId: string, m: Msg) => {
    if (!userId || !m.text) return
    const added: ChatFile[] = []
    for (const f of extractFences(stripProjects(m.text)).filter((x) => lineCount(x.code) >= 3)) {
      const blob = new Blob([f.code], { type: 'text/plain;charset=utf-8' })
      const rec = { id: uid(), messageId: m.id, origin: 'generated' as const, kind: 'code' as const, name: guessFileName(f.lang, f.code, f.index, f.info), mime: 'text/plain', size: blob.size, language: f.lang || 'text', lines: lineCount(f.code), createdAt: m.at + added.length }
      await saveFile(userId, convId, rec, blob)
      added.push({ ...rec, conversationId: convId })
    }
    if (added.length && activeRef.current === convId) setFiles((l) => [...l, ...added])
  }, [userId])

  useEffect(() => {
    if (!userId) return
    const convId = activeId
    const live = new Set<string>()
    for (const m of msgs) {
      live.add(m.id)
      if (!isSettled(m)) continue
      const sig = sigOf(m)
      if (saved.current.get(m.id) === sig) continue
      saved.current.set(m.id, sig)
      void enqueue(async () => {
        await ensureConv(convId)
        await saveMessage(userId, convId, toStored(m))
        await touchConversation(convId)
        if (m.role === 'ai' && !m.gen && !m.error && !m.info && (m.text ?? '').trim() && !codeSaved.current.has(m.id)) { codeSaved.current.add(m.id); await storeCode(convId, m) }
      }).catch(warnSave)
    }
    const gone = [...saved.current.keys()].filter((id) => !live.has(id))
    if (gone.length) {
      gone.forEach((id) => { saved.current.delete(id); codeSaved.current.delete(id) })
      void enqueue(() => deleteMessages(userId, convId, gone)).then((removed) => {
        if (activeRef.current === convId) setFiles((l) => l.filter((f) => !removed.includes(f.id) && !(f.messageId && gone.includes(f.messageId))))
      }).catch(warnSave)
    }
  }, [msgs, activeId, userId, enqueue, ensureConv, storeCode, warnSave])

  /* ───────────── history: list, open, new, delete ───────────── */
  const openToken = useRef(0)
  const load = useCallback(async (id: string): Promise<Msg[] | false> => {
    if (!userId) return false
    const token = ++openToken.current
    const data = await loadConversation(userId, id)
    if (token !== openToken.current) return false
    const byId = new Map(data.files.map((f) => [f.id, f]))
    const list = inferSources(data.messages.map((m) => fromStored(m, byId)))
    releaseBlobs(msgsRef.current)
    saved.current = new Map(list.map((m) => [m.id, sigOf(m)]))
    codeSaved.current = new Set(data.files.filter((f) => f.origin === 'generated' && f.kind === 'code' && f.messageId).map((f) => f.messageId as string))
    convReady.current.add(id)
    activeRef.current = id
    setActiveId(id); setMsgs(list); setFiles(data.files); setPending(null); setEditTarget(null); setBuilds({})
    return list
  }, [userId])

  useEffect(() => {
    if (!userId) { setLoading(false); return }
    setLoading(true)
    let alive = true
    void (async () => {
      try {
        await importLocalHistory(userId, email)
        const list = await listConversations()
        if (!alive) return
        list.forEach((c) => convReady.current.add(c.id))
        setConvs(list)
        if (list.length) await load(list[0].id)
      } catch (e) {
        console.warn('[Forked] could not load the chat history:', e)
        if (alive) notifyRef.current('Could not load your chat history', 'Check your connection and reload the page.')
      } finally { if (alive) setLoading(false) }
    })()
    return () => { alive = false }
  }, [userId, email, load])

  const generating = msgs.some((m) => m.gen?.status === 'loading')
  /** A project loop is running or paused between rounds. */
  const building = Object.values(builds).some((b) => b.phase !== 'done')
  const busy = chatBusy || generating || enhancing || !!pending
  const busyNote = useCallback(() => notify('Please wait a moment', 'Wait for the current answer to finish, or press Stop, before switching conversations.'), [notify])

  /** Stops the project loop (if any) and waits until its final text is on screen. Never rejects. */
  const stopLoop = useCallback(async () => {
    const lp = loopRef.current
    if (!lp) return
    lp.ctrl.abort()
    await Promise.race([lp.done, new Promise<void>((r) => window.setTimeout(r, 2500))])
  }, [])
  /** Busy for any reason other than a running project loop (a loop is stopped by switching, never a reason to refuse). */
  const busyBesidesLoop = generating || enhancing || !!pending || (chatBusy && !building)

  const openConversation = useCallback(async (id: string) => {
    if (id === activeRef.current || opening) return
    if (busyBesidesLoop) { busyNote(); return }
    await stopLoop()
    setOpening(true)
    try { await load(id) } catch (e) { console.warn('[Forked] open conversation failed:', e); notify('Could not open this conversation', 'Please try again.') } finally { setOpening(false) }
  }, [busyBesidesLoop, busyNote, load, notify, opening, stopLoop])

  const resetToNew = useCallback(() => {
    openToken.current++
    releaseBlobs(msgsRef.current)
    const id = uid()
    saved.current = new Map(); codeSaved.current = new Set(); lastPayload.current = null
    activeRef.current = id
    setActiveId(id); setMsgs([]); setFiles([]); setPending(null); setEditTarget(null); setBuilds({})
  }, [])

  const newChat = useCallback(() => {
    if (busyBesidesLoop) { busyNote(); return }
    if (msgsRef.current.length === 0) return
    if (loopRef.current) { void stopLoop().then(resetToNew); return }
    resetToNew()
  }, [busyBesidesLoop, busyNote, resetToNew, stopLoop])

  const removeConversation = useCallback(async (id: string, force = false) => {
    if (!userId) return
    if (!force && id === activeRef.current && busyBesidesLoop) { busyNote(); return }
    if (id === activeRef.current) await stopLoop()
    try { await enqueue(() => deleteConversation(userId, id)) } catch (e) { console.warn('[Forked] delete failed:', e); notify('Could not delete the conversation', 'Please try again.'); return }
    void clearChat(id).catch(() => undefined) // the AI backend forgets it too (best effort)
    convReady.current.delete(id)
    setConvs((l) => l.filter((c) => c.id !== id))
    if (id === activeRef.current) resetToNew()
  }, [busyBesidesLoop, busyNote, enqueue, notify, resetToNew, stopLoop, userId])

  /** Downloads a stored file (uploaded or created by the AI) from Supabase Storage. */
  const downloadFile = useCallback(async (f: Pick<ChatFile, 'id' | 'name' | 'kind' | 'url'>) => {
    try {
      if (f.kind === 'image' && f.url) { await downloadUrl(f.url, f.name); return }
      if (!userId) return
      const url = await signedUrl(userId, activeRef.current, f.id, f.name)
      const a = document.createElement('a'); a.href = url; a.download = f.name; a.rel = 'noopener'
      document.body.appendChild(a); a.click(); a.remove()
    } catch { notify('Could not download the file', 'Please try again in a moment.') }
  }, [notify, userId])

  /* ───────────── messages ───────────── */
  const push = useCallback((m: Msg) => setMsgs((l) => [...l, m]), [])
  const patchGen = useCallback((id: string, g: Partial<Gen>) => setMsgs((l) => l.map((m) => (m.id === id && m.gen ? { ...m, gen: { ...m.gen, ...g } } : m))), [])

  useEffect(() => {
    const ctrls = genCtrls.current
    const onHide = () => loopRef.current?.ctrl.abort() // leaving the page ends a project build
    window.addEventListener('pagehide', onHide)
    return () => { window.removeEventListener('pagehide', onHide); ctrls.forEach((c) => c.abort()); chatCtrl.current?.abort() }
  }, [])

  /** Copies a finished image into storage so it is still there after a reload, on another device, or when the link expires. */
  const keepImage = useCallback(async (id: string, convId: string, url: string, mime: string | undefined, temporary: boolean, replaces?: string) => {
    if (!userId) { if (temporary) notify('Could not save this image to your history', 'Sign in again to keep your images. You can still download it now.'); return }
    try {
      const blob = await (await fetch(url)).blob()
      const type = blob.type.startsWith('image/') ? blob.type : (mime || 'image/png')
      const rec = { id: uid(), messageId: id, origin: 'generated' as const, kind: 'image' as const, name: `forked-ai-${Date.now()}.${mimeExt(type)}`, mime: type, size: blob.size, createdAt: Date.now() }
      await storeFile(convId, rec, blob)
      patchGen(id, { fileId: rec.id })
      if (activeRef.current === convId) setFiles((l) => [...l, { ...rec, conversationId: convId, url }])
      // The replaced picture is removed only now, and never while some image was made from it.
      if (replaces && !msgsRef.current.some((m) => m.gen?.sources?.includes(replaces))) {
        setFiles((l) => l.filter((f) => f.id !== replaces))
        void enqueue(() => deleteFiles(userId, convId, [replaces])).catch(() => undefined)
      }
    } catch (e) {
      console.warn('[Forked] could not store the generated image:', e)
      patchGen(id, { saveFailed: true })
      if (temporary) notify('Could not save this image to your history', 'You can still download it now.')
    }
  }, [enqueue, notify, patchGen, storeFile, userId])

  /** Reads stored pictures back as data URLs. Throws if any is missing: an edit is never run without its image. */
  const loadSources = useCallback(async (convId: string, ids: string[]) => {
    if (!userId) throw new BotError('invalid', 'The original image is no longer available. Please attach it again.')
    try {
      return await Promise.all(ids.map(async (fileId) => fileToDataUrl(await downloadBlob(userId, convId, fileId))))
    } catch { throw new BotError('invalid', 'The original image is no longer available. Please attach it again.') }
  }, [userId])

  /** `previous` is the picture being regenerated: it comes back if the new attempt fails. */
  const runGen = useCallback(async (id: string, g: Gen, convId: string, previous?: Gen) => {
    const ctrl = genCtrls.current.get(id) ?? new AbortController(); genCtrls.current.set(id, ctrl)
    try {
      const { width, height } = g
      let { refs, final, finalEnhance } = g
      if (!refs.length && g.sources?.length) refs = await loadSources(convId, g.sources)
      if (!refs.length && g.kind === 'edit') throw new BotError('invalid', 'The original image is no longer available. Please attach it again.')
      if (!final) {
        // The director is shown the pictures themselves, so it can say what must stay as it is.
        const seen = await Promise.all(refs.map(async (r, i) => { const b = await (await fetch(r)).blob(); return new File([b], `reference-${i}.${mimeExt(b.type)}`, { type: b.type }) })).catch(() => [] as File[])
        const request = splitArabicText(g.enhanced ?? g.prompt)
        const directed = await directPrompt(
          { text: request.overlay ? request.prompt : g.enhanced ?? g.prompt, hasRefs: refs.length > 0, canSee: seen.length > 0, style: styleDirective(g.style) },
          (q, withImages) => askOnce(q, ctrl.signal, withImages ? 35_000 : 20_000, withImages ? seen : []),
        )
        final = directed.prompt; finalEnhance = directed.enhance
      }
      if (ctrl.signal.aborted) throw new BotError('aborted', 'Cancelled.')
      patchGen(id, { refs, final, finalEnhance })
      const r = await generateImage({ prompt: final, enhance: finalEnhance ?? 'auto', width, height, references: refs, sessionId: convId, signal: ctrl.signal, quality: g.quality })
      patchGen(id, { status: 'done', url: r.url, temporary: r.temporary, mime: r.mime, error: undefined, fileId: undefined, saveFailed: undefined })
      void keepImage(id, convId, r.url, r.mime, r.temporary, previous?.fileId)
    } catch (e) {
      const err = e instanceof BotError ? e : new BotError('server', FRIENDLY.image)
      if (previous?.url) {
        patchGen(id, previous)
        if (err.code !== 'aborted') notify('Could not create the image', err.message)
      } else patchGen(id, err.code === 'aborted' ? { status: 'cancelled' } : { status: 'error', error: err.message })
    } finally { genCtrls.current.delete(id) }
  }, [keepImage, loadSources, notify, patchGen])

  /** Adds the card, collects the reference images (the edited picture first), then generates. */
  const startGen = useCallback(async (job: { gen: Gen; files?: File[]; target?: Msg; autoSize?: boolean }) => {
    const id = uid()
    const convId = activeRef.current
    const words = splitArabicText(job.gen.enhanced ?? job.gen.prompt).overlay
    // New words win; otherwise an edit keeps the words of the picture it starts from.
    const g: Gen = { ...job.gen, overlay: words ? newOverlay(words) : job.gen.overlay ?? job.target?.gen?.overlay }
    const ctrl = new AbortController(); genCtrls.current.set(id, ctrl)
    push({ id, role: 'ai', at: Date.now(), gen: g })
    try {
      let refs: string[] = []
      const target = job.target?.gen
      if (target) refs.push(target.fileId ? (await loadSources(convId, [target.fileId]).catch(async () => [await urlToDataUrl(target.url as string)]))[0] : await urlToDataUrl(target.url as string))
      for (const f of job.files ?? []) refs.push(await fileToDataUrl(f))
      if (!refs.length && g.sources?.length) refs = await loadSources(convId, g.sources)
      const size = job.autoSize && refs.length ? await sizeLike(refs[0]) : null
      if (ctrl.signal.aborted) { patchGen(id, { status: 'cancelled' }); genCtrls.current.delete(id); return }
      const ready: Gen = { ...g, ...size, refs }
      patchGen(id, { ...size, refs })
      await runGen(id, ready, convId)
    } catch (e) {
      genCtrls.current.delete(id)
      patchGen(id, { status: 'error', error: e instanceof BotError ? friendlyError(e.message, FRIENDLY.image) : 'We couldn’t prepare the image. Please try again.' })
    }
  }, [loadSources, patchGen, push, runGen])

  /** Smooth, adaptive reveal: bursts of tokens are released a few characters per frame, so the answer "types" live. */
  const drain = useRef<ReturnType<typeof createDrain> | null>(null)
  useEffect(() => {
    drain.current = createDrain(
      (id: string, chunk: string) => {
        const r = roundRef.current
        if (!r.cont) { setMsgs((l) => l.map((m) => (m.id === id ? { ...m, text: (m.text ?? '') + chunk } : m))); return }
        // a later round of a project build: committed rounds + the blocks of this round (renamed to the project's name), in the SAME message
        r.text += chunk
        const text = appendLiveRound(r.base, r.text, r.name)
        setMsgs((l) => l.map((m) => (m.id === id ? { ...m, text } : m)))
      },
      (id: string) => { setMsgs((l) => l.map((m) => (m.id !== id ? m : isLeakedProviderDump(m.text ?? '') ? { ...m, text: FRIENDLY.chat, error: true, streaming: false } : { ...m, streaming: false }))); stage.current = null; chatCtrl.current = null; setChatBusy(false) },
    )
    return () => { drain.current?.cancel(); drain.current = null }
  }, [])
  /**
   * Chains hidden "continue" turns for a project build and merges every round into the SAME message (no user bubble, no new assistant bubble).
   * Resolves when the final text is on screen, or returns null when a loop already runs for this conversation.
   * The engine (utils/buildLoop.ts) decides; this only connects it to the network, the message list and the screen.
   */
  const startLoop = useCallback((p: { id: string; convId: string; seed: string; event: ProjectStatusEvent | null; sendFirst: boolean; ctrl: AbortController }): Promise<void> | null => {
    const d = drain.current
    const release = d ? loopGuard.current.acquire(p.convId) : null
    if (!d || !release) return null
    stage.current = null // Stop now goes through the abort signal: the engine ends the loop and writes the final text
    roundRef.current = { cont: false, base: '', text: '', name: null }
    const name = projectNameOf(p.seed)
    const patch = (fn: (m: Msg) => Msg) => setMsgs((l) => l.map((m) => (m.id === p.id ? fn(m) : m)))
    const fin = (res: LoopResult) => {
      setBuilds((b) => ({ ...b, [p.id]: res.view }))
      patch((m) => ({ ...m, text: res.text, streaming: false, checkpoint: false, stopped: res.view.outcome === 'stopped' ? true : undefined }))
    }
    const deps: LoopDeps = {
      send: async ({ message, signal, onDelta }) => {
        const r = await streamChat({ message, sessionId: p.convId, signal, continueTurn: true, buildMode: buildModeRef.current, onDelta })
        if (!r.streamed) onDelta(r.text) // older backend: the whole answer at once
        return { text: r.text, event: r.forked ?? null }
      },
      sleep: sleepAbortable,
      rateWaitMs: () => chatLimiter.waitMs(BUILD_LIMITS.rateHeadroom),
      onState: (v) => setBuilds((b) => ({ ...b, [p.id]: v })),
      onRoundStart: ({ base }) => {
        roundRef.current = { cont: true, base, text: '', name }
        d.start(p.id)
        patch((m) => ({ ...m, text: base, checkpoint: false }))
      },
      onDelta: (c) => d.push(c),
      onRoundEnd: (display) => { d.cancel(); patch((m) => ({ ...m, text: display, checkpoint: true })) },
    }
    const done: Promise<void> = runBuildLoop({ seed: p.seed, seedEvent: p.event, sendFirst: p.sendFirst, signal: p.ctrl.signal }, deps)
      .then(fin, (e) => {
        console.warn('[Forked] project loop failed:', e)
        fin({ text: msgsRef.current.find((m) => m.id === p.id)?.text ?? p.seed, view: { phase: 'done', round: 0, maxRounds: BUILD_LIMITS.maxRounds, outcome: 'failed', reason: 'server', missing: [] } })
      })
      .finally(() => {
        d.cancel()
        if (chatCtrl.current === p.ctrl) { chatCtrl.current = null; stage.current = null; setChatBusy(false) } // a new message may already have taken over
        release()
        if (loopRef.current?.done === done) loopRef.current = null
      })
    loopRef.current = { ctrl: p.ctrl, convId: p.convId, msgId: p.id, done }
    return done
  }, [])

  const runChat = useCallback(async (display: string, sendText: string, imgs: File[], refs: FileRef[] | Promise<FileRef[]> = []) => {
    const ctrl = new AbortController(); chatCtrl.current = ctrl; setChatBusy(true)
    roundRef.current = { cont: false, base: '', text: '', name: null }
    let got = '' // everything this answer delivered (the loop needs it even if the connection drops)
    lastPayload.current = { display, send: sendText, imgs, refs }
    const sessionId = activeRef.current
    const id = uid()
    push({ id, role: 'ai', at: Date.now(), text: '', streaming: true })
    const d = drain.current!
    d.start(id)
    const settle = (patch: Partial<Msg> | null) => {
      stage.current = null
      d.cancel()
      setMsgs((l) => l.flatMap((m) => (m.id !== id ? [m] : patch ? [{ ...m, ...patch, streaming: false }] : [])))
      chatCtrl.current = null; setChatBusy(false)
    }
    const stopNow = () => { const seen = msgsRef.current.find((m) => m.id === id)?.text ?? ''; settle(seen.trim() ? { stopped: true } : null) }
    stage.current = { netDone: false, stop: stopNow }
    try {
      const refList = await refs // large files are uploaded to storage first (the placeholder above is already on screen)
      const r = await streamChat({ message: sendText, sessionId, files: imgs, refs: refList, signal: ctrl.signal, buildMode: buildModeRef.current, onDelta: (c) => { got += c; d.push(c) } })
      if (stage.current) stage.current.netDone = true
      if (!r.streamed) d.push(r.text) // older backend: reveal the full answer progressively
      // A project with files still missing (the server said "incomplete", or the plan shows missing / cut files) is finished by hidden continue turns.
      if (shouldStartBuild(r.text, r.forked)) {
        const run = startLoop({ id, convId: sessionId, seed: r.text, event: r.forked ?? null, sendFirst: false, ctrl })
        if (run) { await run; return }
      }
      d.end()
    } catch (e) {
      const err = e instanceof BotError ? e : new BotError('server', FRIENDLY.chat)
      // The connection dropped in the middle of a project: carry on from what arrived instead of leaving a half project.
      if (err.code !== 'aborted' && isRetryable(err.code) && shouldStartBuild(got, null)) {
        const run = startLoop({ id, convId: sessionId, seed: got, event: null, sendFirst: false, ctrl })
        if (run) { await run; return }
      }
      const partial = (msgsRef.current.find((m) => m.id === id)?.text ?? '').trim().length > 0 || d.pending() > 0
      if (err.code === 'aborted') {
        // keep what the user already saw; an empty answer simply disappears
        const seen = msgsRef.current.find((m) => m.id === id)?.text ?? ''
        settle(seen.trim() ? { stopped: true } : null)
      } else if (partial) {
        const seen = msgsRef.current.find((m) => m.id === id)?.text ?? ''
        settle(seen.trim() ? { stopped: true, failNote: err.message } : { text: err.message, error: true })
      } else settle({ text: err.message, error: true })
    }
  }, [push, startLoop])

  /** Returns true when the message was accepted (so the composer can clear itself). */
  const send = useCallback(async (raw: string, prepared: PreparedFile[], opts: SendOpts): Promise<boolean> => {
    const text = raw.trim()
    const imgFiles = prepared.filter((p) => p.kind === 'image').map((p) => p.file)
    const viaStorage = planUploads(prepared)
    const docFiles = prepared.filter((p) => p.kind === 'doc' && !viaStorage.has(p.id)).map((p) => p.file)
    const codeFiles = prepared.filter((p) => p.kind !== 'image') // code + documents: text questions, never image generation
    if (!text && prepared.length === 0) return false
    if (viaStorage.size && !userId) { notify('Sign in to attach large files', 'Large files are uploaded to your private storage first. Log in, or attach a smaller file.'); return false }
    if (loading || opening) return false
    if (Date.now() - lastSend.current < 800) return false
    if (enhancing || pending) { notify('Finish the prompt review first', 'Choose a prompt or cancel before sending another message.'); return false }

    let target = editTarget ? msgsRef.current.find((m) => m.id === editTarget && m.gen?.url) : undefined
    const lastImage = [...msgsRef.current.slice(-6)].reverse().find((m) => m.gen?.status === 'done' && m.gen.url)
    if (opts.mode === 'image' && codeFiles.length) { notify('Code files are not used for images', 'Switch to Chat or Auto mode to ask about code files and documents.'); return false }
    // "أعد إنشاء الصورة" / "regenerate it": works on the last picture of this chat, even after closing the site.
    let again: Msg | undefined
    let change = ''
    const ask = !target && opts.mode !== 'chat' && prepared.length === 0 && isImageConfigured ? parseRepeat(text) : null
    if (ask) {
      const lastAi = [...msgsRef.current].reverse().find((m) => m.role === 'ai')
      const found = [...msgsRef.current].reverse().find((m) => m.gen?.status === 'done' && m.gen.url)
      if (found && (ask.namesImage || lastAi === found)) {
        if (ask.change) { target = found; change = ask.change } else again = found
      }
    }
    // "the photo I sent": use the earlier upload itself.
    const earlier = !target && !again && opts.mode !== 'chat' && prepared.length === 0 && mentionsUpload(text)
      ? [...msgsRef.current].reverse().find((m) => m.role === 'user' && m.attachments?.length)?.attachments?.map((a) => a.id).slice(0, LIMITS.maxRefs)
      : undefined
    let intent: Intent
    if (again || change || earlier) intent = 'edit'
    else if (opts.mode === 'chat') intent = 'chat'
    else if (opts.mode === 'image') intent = imgFiles.length || target ? 'edit' : 'generate'
    else if (codeFiles.length) intent = 'chat'
    else intent = target ? 'edit' : detectIntent(text, { hasRefs: imgFiles.length > 0, hasRecentImage: !!lastImage })
    // "make it more cinematic" right after an image: edit THAT image instead of generating an unrelated one.
    if (opts.mode === 'auto' && intent === 'edit' && !target && imgFiles.length === 0) target = lastImage
    // Images not configured: never send a request that is guaranteed to fail. Text questions still go to the chat as usual,
    // and a pure image request gets one calm sentence instead of an error from the backend.
    if (opts.mode === 'auto' && !isImageConfigured && intent === 'both') intent = 'chat'
    const imageOff = opts.mode === 'auto' && !isImageConfigured && (intent === 'generate' || intent === 'edit')

    const needsGen = intent !== 'chat' && !imageOff
    if (needsGen) {
      if (!text) { notify('Describe the image', 'Add a few words about what you want to create or change.'); return false }
      const dim = validateDimensions(opts.width, opts.height)
      if (dim) { notify('Invalid size', dim); return false }
      const total = imgFiles.length + (target ? 1 : 0)
      if (total > LIMITS.maxRefs) { notify('Too many reference images', `Use at most ${LIMITS.maxRefs} (including the image being edited).`); return false }
      for (const f of imgFiles) { const err = validateImageFile(f); if (err) { notify('Unsupported file', err); return false } }
      if (generating) { notify('One image at a time', 'Wait for the current image to finish, or cancel it.'); return false }
    } else {
      if (prepared.length > MAX_CHAT_FILES) { notify('Too many files', `You can attach up to ${MAX_CHAT_FILES} files.`); return false }
      if (chatBusy && !building) return false // a project build is not "busy": a new message stops it
    }
    if (intent === 'both' && chatBusy && !building) return false

    if (loopRef.current) await stopLoop() // a new message ends a running project build (its partial result stays)
    lastSend.current = Date.now()
    const convId = activeRef.current
    const at = Date.now()
    const msgId = uid()
    // Every attached file gets its own id: the same id is the chip, the Storage object and the files row.
    // Documents are stored like code files (kind 'code', language = their type), so the database schema needs no change.
    const chips: FileChip[] = prepared.map((p) => ({ id: uid(), name: p.name, size: p.size, kind: p.kind === 'image' ? 'image' : 'code', language: p.language, lines: p.lines }))
    const previews = prepared.map((p) => (p.kind === 'image' ? URL.createObjectURL(p.file) : undefined))
    push({
      id: msgId, role: 'user', at, text, files: chips,
      attachments: prepared.flatMap((p, i): Attachment[] => (previews[i] ? [{ id: chips[i].id, name: p.name, url: previews[i] as string, image: true }] : [])),
    })
    setEditTarget(null)

    // History: show the chat in the sidebar right away; the database row is created by the first save.
    const title = titleOf(text, prepared)
    if (!convReady.current.has(convId)) titles.current.set(convId, title)
    setConvs((l) => {
      const i = l.findIndex((c) => c.id === convId)
      if (i < 0) return [{ id: convId, title, createdAt: at, updatedAt: at }, ...l]
      return [{ ...l[i], updatedAt: at }, ...l.filter((_, k) => k !== i)]
    })
    const refWaits: Promise<FileRef>[] = []
    if (userId && prepared.length) {
      const added: ChatFile[] = []
      prepared.forEach((p, i) => {
        const rec = { id: chips[i].id, messageId: msgId, origin: 'upload' as const, kind: p.kind === 'image' ? 'image' as const : 'code' as const, name: p.name, mime: p.kind === 'image' ? (p.file.type || 'image/png') : p.kind === 'doc' ? (p.file.type || 'application/octet-stream') : 'text/plain', size: p.size, language: p.language, lines: p.lines, createdAt: at + i }
        if (p.noStore) return // e.g. a huge video: only its description and frames are used
        added.push({ ...rec, conversationId: convId, url: previews[i] })
        const saving = storeFile(convId, rec, p.file)
        if (viaStorage.has(p.id)) {
          // the chat request waits for this upload, then carries only the reference
          refWaits.push(saving.then(() => ({ path: filePath(userId, convId, rec.id), name: p.name, mime: rec.mime }), () => { throw new BotError('invalid', 'The file could not be uploaded. Check your connection and that the storage limit allows it, then try again.') }))
        } else void saving.catch((e) => { warnSave(e) })
      })
      setFiles((l) => [...l, ...added])
    }
    const refs = Promise.all(refWaits)
    refs.catch(() => undefined) // reported by runChat
    // still frames of videos go along as images, as far as the per-message file limit allows
    const room = Math.max(0, MAX_CHAT_FILES - (imgFiles.length + docFiles.length + refWaits.length))
    const frameFiles = prepared.flatMap((p) => p.frames ?? []).slice(0, room)

    if (imageOff) { push({ id: uid(), role: 'ai', at: Date.now(), text: FRIENDLY.imageUnavailable, info: true }); return true }

    const sendText = buildMessage(text, prepared)
    if (intent === 'chat') { void runChat(text, sendText, [...imgFiles, ...frameFiles, ...docFiles], refs); return true }
    if (intent === 'both') { void runChat(text, sendText, [...imgFiles, ...frameFiles, ...docFiles], refs); void startGen({ gen: { status: 'loading', kind: 'edit', prompt: text, width: opts.width, height: opts.height, quality: opts.quality, refs: [], sources: userId ? chips.filter((c) => c.kind === 'image').map((c) => c.id) : undefined }, files: imgFiles, autoSize: opts.autoSize }); return true }

    if (again?.gen) { void startGen({ gen: repeatOf(again.gen) }); return true }

    const kind: Gen['kind'] = target || imgFiles.length || earlier ? 'edit' : 'generate'
    const prompt = change || text
    // "اكتب عليها «…»" on a picture that exists: nothing to generate, the site just writes it.
    const writing = splitArabicText(prompt)
    const base = target ?? (writing.overlay && !writing.rest && !imgFiles.length ? lastImage : undefined)
    if (writing.overlay && !writing.rest && base?.gen) {
      patchGen(base.id, { overlay: { ...(base.gen.overlay ?? newOverlay()), text: writing.overlay } })
      notify('Text added to the image', 'Press “Write on image” to change its place, size or color.')
      setEditTarget(null)
      return true
    }
    const uploadIds = chips.filter((c) => c.kind === 'image').map((c) => c.id)
    const sources = [...(target?.gen?.fileId ? [target.gen.fileId] : []), ...(userId ? uploadIds : []), ...(earlier ?? [])]
    const job = {
      gen: { status: 'loading' as const, kind, prompt, style: opts.style, width: opts.width, height: opts.height, quality: opts.quality, refs: [], sources: sources.length ? sources : undefined },
      files: imgFiles, target, autoSize: opts.autoSize,
    }
    if (opts.enhance) {
      setEnhancing(true)
      try {
        const enhanced = await enhanceImagePrompt(prompt)
        setPending({ original: prompt, enhanced, intent: kind === 'edit' ? 'edit' : 'generate', files: imgFiles, opts })
        pendingJob.current = job
      } catch {
        notify('Could not enhance the prompt', 'Using your original prompt instead.')
        void startGen(job)
      } finally { setEnhancing(false) }
      return true
    }
    void startGen(job)
    return true
  }, [building, chatBusy, editTarget, enhancing, generating, loading, notify, opening, patchGen, pending, push, runChat, startGen, stopLoop, storeFile, userId, warnSave])

  const confirmPending = useCallback((chosen: 'original' | 'enhanced', editedEnhanced: string) => {
    if (!pending) return
    const enhanced = chosen === 'enhanced' && editedEnhanced.trim() ? editedEnhanced.trim() : undefined
    const job = pendingJob.current
    // A reviewed prompt the user chose is sent as written (plus the "keep the rest" rule for edits).
    if (job && enhanced) {
      const words = splitArabicText(enhanced)
      const style = styleDirective(job.gen.style)
      const written = `${words.prompt}${style ? `\nStyle: ${style}.` : ''}`
      void startGen({ ...job, gen: { ...job.gen, enhanced, final: job.gen.kind === 'edit' ? withKeepClause(written) : written, finalEnhance: 'auto' } })
    } else if (job) void startGen(job)
    setPending(null)
  }, [pending, startGen])
  const cancelPending = useCallback(() => setPending(null), [])

  const cancel = useCallback((id: string) => genCtrls.current.get(id)?.abort(), [])
  const cancelChat = useCallback(() => {
    chatCtrl.current?.abort()
    if (stage.current?.netDone) stage.current.stop()
  }, [])
  /** "Continue" on a project card: a hidden continue turn that grows the SAME message (no user bubble). */
  const resumeBuild = useCallback((msgId: string) => {
    if (chatBusy || generating || enhancing || pending || loading || opening) return
    const m = msgsRef.current.find((x) => x.id === msgId)
    const convId = activeRef.current
    if (!m || m.role !== 'ai' || m.gen || !m.text || !/<forked-project\b/i.test(m.text) || loopGuard.current.has(convId)) return
    const ctrl = new AbortController(); chatCtrl.current = ctrl; setChatBusy(true)
    setMsgs((l) => l.map((x) => (x.id === msgId ? { ...x, streaming: true, checkpoint: false, stopped: undefined, failNote: undefined } : x)))
    if (!startLoop({ id: msgId, convId, seed: m.text, event: null, sendFirst: true, ctrl })) {
      chatCtrl.current = null; setChatBusy(false)
      setMsgs((l) => l.map((x) => (x.id === msgId ? { ...x, streaming: false } : x)))
    }
  }, [chatBusy, enhancing, generating, loading, opening, pending, startLoop])
  const regenerate = useCallback((id: string) => {
    const m = msgsRef.current.find((x) => x.id === id); if (!m?.gen || m.gen.status === 'loading' || generating) return
    const next = repeatOf(m.gen)
    patchGen(id, next); void runGen(id, next, activeRef.current, m.gen)
  }, [generating, patchGen, runGen])
  const removeMessage = useCallback((id: string) => {
    const m = msgsRef.current.find((x) => x.id === id)
    if (m?.gen?.url?.startsWith('blob:')) URL.revokeObjectURL(m.gen.url)
    if (editTarget === id) setEditTarget(null)
    if (loopRef.current?.msgId === id) loopRef.current.ctrl.abort()
    setMsgs((l) => l.filter((x) => x.id !== id)) // the saving effect removes it (and its files) from the database
  }, [editTarget])
  /** Re-asks the last chat question (used after an error or a stopped answer). */
  const retryLast = useCallback(() => {
    if (chatBusy) return
    const list = msgsRef.current
    const last = list[list.length - 1]
    if (!last || last.role !== 'ai' || last.gen) return
    const payload = lastPayload.current
    const asked = [...list].reverse().find((m) => m.role === 'user')?.text ?? ''
    const display = payload?.display ?? asked
    if (!display.trim() && !payload) return
    setMsgs((l) => l.filter((m) => m.id !== last.id))
    void runChat(display, payload?.send ?? display, payload?.imgs ?? [], payload?.refs ?? [])
  }, [chatBusy, runChat])
  /** "Clear" = delete this conversation (messages + files) from the database and start a fresh one. */
  const clear = useCallback(async () => {
    genCtrls.current.forEach((c) => c.abort()); chatCtrl.current?.abort(); drain.current?.cancel(); stage.current = null; setChatBusy(false)
    await removeConversation(activeRef.current, true)
  }, [removeConversation])

  /** Makes a gallery picture again, as a new card in its own conversation (the old one stays). */
  const recreate = useCallback(async (convId: string, msgId: string) => {
    if (busyBesidesLoop || opening) { busyNote(); return false }
    if (!isImageConfigured) { notify('Could not create the image', FRIENDLY.imageUnavailable); return false }
    let list = msgsRef.current
    if (convId !== activeRef.current) {
      await stopLoop()
      setOpening(true)
      try { const loaded = await load(convId); if (!loaded) return false; list = loaded }
      catch (e) { console.warn('[Forked] open conversation failed:', e); notify('Could not open this conversation', 'Please try again.'); return false }
      finally { setOpening(false) }
    }
    const found = list.find((m) => m.id === msgId)
    if (!found?.gen) return false
    void startGen({ gen: repeatOf(found.gen) })
    return true
  }, [busyBesidesLoop, busyNote, load, notify, opening, startGen, stopLoop])

  const setOverlay = useCallback((id: string, overlay: Overlay | undefined) => patchGen(id, { overlay }), [patchGen])

  /** The picture an edit started from, for "before and after". */
  const sourceUrl = useCallback(async (g: Gen): Promise<string | null> => {
    if (g.refs[0]) return g.refs[0]
    if (!userId || !g.sources?.[0]) return null
    try { return await signedUrl(userId, activeRef.current, g.sources[0]) } catch { return null }
  }, [userId])

  /** A seven-day link to the picture as it looks, words included. */
  const linkFor = useCallback(async (convId: string, msgId: string, g: { fileId?: string; overlay?: Overlay }, url: string): Promise<string> => {
    if (!userId || !g.fileId) throw new Error('Not saved yet')
    if (!g.overlay?.text.trim()) return shareLink(userId, convId, g.fileId)
    // The words are only in the browser, so a flat copy is stored for the link. It goes away with its message.
    const blob = await finalBlob(url, g.overlay)
    const rec = { id: uid(), messageId: msgId, origin: 'generated' as const, kind: 'image' as const, name: `shared-${Date.now()}.png`, mime: blob.type, size: blob.size, createdAt: Date.now() }
    await storeFile(convId, rec, blob)
    return shareLink(userId, convId, rec.id)
  }, [storeFile, userId])

  return {
    buildMode, setBuildMode, msgs, chatBusy, enhancing, generating, pending, editTarget, setEditTarget, send, confirmPending, cancelPending, cancel, cancelChat, retryLast, regenerate, removeMessage, clear,
    builds, building, resumeBuild, recreate, setOverlay, sourceUrl, linkFor,
    convs, activeId, files, loading, opening, busy, openConversation, newChat, removeConversation, downloadFile,
  }
}
