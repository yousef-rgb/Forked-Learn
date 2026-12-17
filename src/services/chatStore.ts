import { supabase } from '../lib/supabaseClient'
import { fitProjectBody } from '../utils/autoContinue'

/**
 * Forked AI chat storage (Supabase). Tables and the private bucket are created by supabase/schema.sql.
 *   chat_conversations → the sidebar list      chat_messages → every message      chat_files → metadata of every file
 *   Storage bucket "chat-files" → the bytes, at  <user id>/<conversation id>/<file id>
 * Row Level Security means a signed-in user can only ever see and change their own rows and their own folder.
 */
export const BUCKET = 'chat-files'
/** Signed links last a day; they are created again every time a conversation is opened. */
const SIGN_TTL = 60 * 60 * 24
const MAX_BODY = 200_000
const CHUNK = 100

export const isUuid = (s: unknown): s is string => typeof s === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)
export const newId = (): string => crypto.randomUUID()
export const filePath = (userId: string, convId: string, fileId: string) => `${userId}/${convId}/${fileId}`

export interface Conv { id: string; title: string; createdAt: number; updatedAt: number }
export interface ChatFile {
  id: string; conversationId: string; messageId: string | null
  origin: 'upload' | 'generated'; kind: 'image' | 'code'
  name: string; mime: string; size: number; language?: string; lines?: number; createdAt: number
  /** Signed (or local blob) link, images only. Code files are downloaded through `signedUrl`. */
  url?: string
}
/** A message as the database keeps it. `files` = the chips of attached files, `gen` = the image-generation card (without bytes). */
export interface StoredMsg {
  id: string; role: 'user' | 'ai'; at: number; text?: string
  info?: boolean; error?: boolean; stopped?: boolean; failNote?: string
  files?: unknown[] | null; gen?: Record<string, unknown> | null
}

interface ConvRow { id: string; title: string; created_at: string; updated_at: string }
interface MsgRow { id: string; role: 'user' | 'ai'; body: string | null; info: boolean; error: boolean; stopped: boolean; fail_note: string | null; files: unknown[] | null; gen: Record<string, unknown> | null; created_at: string }
interface FileRow { id: string; conversation_id?: string; message_id: string | null; origin: 'upload' | 'generated'; kind: 'image' | 'code'; name: string; mime: string | null; size: number | string; language: string | null; lines: number | null; created_at: string }

const fail = (what: string, e: { message?: string } | null) => { if (e) throw new Error(`${what}: ${e.message ?? 'unknown error'}`) }
const ms = (iso: string) => { const t = Date.parse(iso); return Number.isFinite(t) ? t : Date.now() }

/* ───────────── conversations ───────────── */
export async function listConversations(limit = 200): Promise<Conv[]> {
  const { data, error } = await supabase.from('chat_conversations').select('id, title, created_at, updated_at').order('updated_at', { ascending: false }).limit(limit)
  fail('Could not load conversations', error)
  return (data as ConvRow[]).map((r) => ({ id: r.id, title: r.title, createdAt: ms(r.created_at), updatedAt: ms(r.updated_at) }))
}

export async function ensureConversation(userId: string, id: string, title: string): Promise<void> {
  const { error } = await supabase.from('chat_conversations').upsert({ id, user_id: userId, title: title.slice(0, 120) || 'New chat' }, { onConflict: 'id', ignoreDuplicates: true })
  fail('Could not create the conversation', error)
}

export async function touchConversation(id: string, title?: string): Promise<void> {
  const patch: { updated_at: string; title?: string } = { updated_at: new Date().toISOString() }
  if (title) patch.title = title.slice(0, 120)
  const { error } = await supabase.from('chat_conversations').update(patch).eq('id', id)
  fail('Could not update the conversation', error)
}

async function removeObjects(paths: string[]) {
  for (let i = 0; i < paths.length; i += CHUNK) {
    const { error } = await supabase.storage.from(BUCKET).remove(paths.slice(i, i + CHUNK))
    if (error) console.warn('[Forked] could not remove stored files:', error.message)
  }
}

/** Deletes the conversation, all its messages, file rows and stored files. */
export async function deleteConversation(userId: string, id: string): Promise<void> {
  const { data } = await supabase.from('chat_files').select('id').eq('conversation_id', id).limit(5000)
  const paths = ((data ?? []) as { id: string }[]).map((f) => filePath(userId, id, f.id))
  if (paths.length) await removeObjects(paths)
  const { error } = await supabase.from('chat_conversations').delete().eq('id', id)
  fail('Could not delete the conversation', error)
}

/* ───────────── open one conversation ───────────── */
export async function loadConversation(userId: string, id: string): Promise<{ messages: StoredMsg[]; files: ChatFile[] }> {
  const [m, f] = await Promise.all([
    supabase.from('chat_messages').select('id, role, body, info, error, stopped, fail_note, files, gen, created_at').eq('conversation_id', id).order('created_at', { ascending: true }).order('seq', { ascending: true }).limit(1000),
    supabase.from('chat_files').select('id, message_id, origin, kind, name, mime, size, language, lines, created_at').eq('conversation_id', id).order('created_at', { ascending: true }).limit(2000),
  ])
  fail('Could not load the conversation', m.error); fail('Could not load the files', f.error)

  const files: ChatFile[] = (f.data as FileRow[]).map((r) => ({
    id: r.id, conversationId: id, messageId: r.message_id, origin: r.origin, kind: r.kind, name: r.name, mime: r.mime ?? '', size: Number(r.size) || 0,
    language: r.language ?? undefined, lines: r.lines ?? undefined, createdAt: ms(r.created_at),
  }))
  const images = files.filter((x) => x.kind === 'image')
  for (let i = 0; i < images.length; i += CHUNK) {
    const part = images.slice(i, i + CHUNK)
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(part.map((x) => filePath(userId, id, x.id)), SIGN_TTL)
    if (error || !data) { console.warn('[Forked] could not sign image links:', error?.message); continue }
    part.forEach((x, k) => { x.url = data[k]?.signedUrl || undefined })
  }

  const messages: StoredMsg[] = (m.data as MsgRow[]).map((r) => ({
    id: r.id, role: r.role, at: ms(r.created_at), text: r.body ?? undefined, info: r.info || undefined, error: r.error || undefined,
    stopped: r.stopped || undefined, failNote: r.fail_note ?? undefined, files: r.files, gen: r.gen,
  }))
  return { messages, files }
}

/* ───────────── messages ───────────── */
export async function saveMessage(userId: string, convId: string, m: StoredMsg): Promise<void> {
  const { error } = await supabase.from('chat_messages').upsert({
    id: m.id, conversation_id: convId, user_id: userId, role: m.role,
    body: m.text ? fitProjectBody(m.text, MAX_BODY) : null, // a long project is cut back to its last complete file, never mid-file
    info: !!m.info, error: !!m.error, stopped: !!m.stopped,
    fail_note: m.failNote ? m.failNote.slice(0, 1000) : null, files: m.files && m.files.length ? m.files : null, gen: m.gen ?? null,
    created_at: new Date(m.at).toISOString(),
  }, { onConflict: 'id' })
  fail('Could not save the message', error)
}

/** Removes messages together with the files that belong to them. Returns the ids of the removed files. */
export async function deleteMessages(userId: string, convId: string, ids: string[]): Promise<string[]> {
  if (!ids.length) return []
  const { data } = await supabase.from('chat_files').select('id').in('message_id', ids).limit(2000)
  const fileIds = ((data ?? []) as { id: string }[]).map((f) => f.id)
  if (fileIds.length) { await removeObjects(fileIds.map((x) => filePath(userId, convId, x))); await supabase.from('chat_files').delete().in('id', fileIds) }
  const { error } = await supabase.from('chat_messages').delete().in('id', ids)
  fail('Could not remove the message', error)
  return fileIds
}

/* ───────────── files ───────────── */
/** Uploads the bytes (private bucket) and records the file row. Safe to call twice for the same file id. */
export async function saveFile(userId: string, convId: string, f: Omit<ChatFile, 'url' | 'conversationId'>, blob: Blob): Promise<void> {
  const up = await supabase.storage.from(BUCKET).upload(filePath(userId, convId, f.id), blob, { contentType: f.mime || blob.type || 'application/octet-stream', cacheControl: '3600', upsert: false })
  if (up.error && !/already exists|duplicate/i.test(up.error.message)) throw new Error(`Could not upload ${f.name}: ${up.error.message}`)
  const { error } = await supabase.from('chat_files').upsert({
    id: f.id, user_id: userId, conversation_id: convId, message_id: f.messageId, origin: f.origin, kind: f.kind,
    name: f.name.slice(0, 200), mime: f.mime || null, size: f.size, language: f.language ?? null, lines: f.lines ?? null, created_at: new Date(f.createdAt).toISOString(),
  }, { onConflict: 'id', ignoreDuplicates: true })
  fail('Could not record the file', error)
}

export async function deleteFiles(userId: string, convId: string, ids: string[]): Promise<void> {
  if (!ids.length) return
  await removeObjects(ids.map((x) => filePath(userId, convId, x)))
  const { error } = await supabase.from('chat_files').delete().in('id', ids)
  fail('Could not remove the file', error)
}

/** The bytes of a stored file, used to send an earlier picture back to the image model. */
export async function downloadBlob(userId: string, convId: string, fileId: string): Promise<Blob> {
  const { data, error } = await supabase.storage.from(BUCKET).download(filePath(userId, convId, fileId))
  if (error || !data) throw new Error(error?.message ?? 'No file')
  return data
}

/** A short-lived link; with `downloadName` the browser saves the file under that name. */
export async function signedUrl(userId: string, convId: string, fileId: string, downloadName?: string): Promise<string> {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(filePath(userId, convId, fileId), 300, downloadName ? { download: downloadName } : undefined)
  if (error || !data?.signedUrl) throw new Error(error?.message ?? 'No link')
  return data.signedUrl
}

/* ───────────── gallery: every picture of every conversation ───────────── */
export interface GalleryItem { id: string; conversationId: string; at: number; gen: Record<string, unknown>; url: string }
export const GALLERY_PAGE = 24

export async function listGallery(userId: string, offset = 0): Promise<{ items: GalleryItem[]; more: boolean }> {
  const { data, error } = await supabase.from('chat_messages').select('id, conversation_id, gen, created_at')
    .not('gen', 'is', null).order('created_at', { ascending: false }).range(offset, offset + GALLERY_PAGE - 1)
  fail('Could not load your images', error)
  const rows = data as { id: string; conversation_id: string; gen: Record<string, unknown>; created_at: string }[]
  const paths = rows.flatMap((r) => (typeof r.gen.fileId === 'string' ? [filePath(userId, r.conversation_id, r.gen.fileId)] : []))
  const signed = new Map<string, string>()
  if (paths.length) {
    const res = await supabase.storage.from(BUCKET).createSignedUrls(paths, SIGN_TTL)
    fail('Could not load your images', res.error)
    for (const s of res.data ?? []) if (s.path && s.signedUrl) signed.set(s.path, s.signedUrl)
  }
  const items = rows.flatMap((r): GalleryItem[] => {
    const url = typeof r.gen.fileId === 'string' ? signed.get(filePath(userId, r.conversation_id, r.gen.fileId)) : typeof r.gen.url === 'string' ? r.gen.url : undefined
    return url ? [{ id: r.id, conversationId: r.conversation_id, at: ms(r.created_at), gen: r.gen, url }] : []
  })
  return { items, more: rows.length === GALLERY_PAGE }
}

/** A link anyone can open for seven days. */
export async function shareLink(userId: string, convId: string, fileId: string): Promise<string> {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(filePath(userId, convId, fileId), 60 * 60 * 24 * 7)
  if (error || !data?.signedUrl) throw new Error(error?.message ?? 'No link')
  return data.signedUrl
}

/* ───────────── one-time import of the old browser-only history ───────────── */
interface OldMsg { id?: unknown; role?: unknown; at?: unknown; text?: unknown; error?: unknown; info?: unknown; stopped?: unknown; failNote?: unknown; files?: unknown; gen?: { status?: string; url?: string; temporary?: boolean; kind?: string; prompt?: string; enhanced?: string; width?: number; height?: number; quality?: string; mime?: string } }

/** The first versions kept the chat only in this browser. On first load after the update, that history is copied into the database. */
async function doImport(userId: string, email: string): Promise<boolean> {
  const flag = `forkedai:bot:imported:${userId}`
  try {
    if (localStorage.getItem(flag)) return false
    const raw = JSON.parse(localStorage.getItem(`forkedai:bot:${email}`) ?? '[]') as OldMsg[]
    localStorage.setItem(flag, '1')
    if (!Array.isArray(raw) || !raw.length) return false
    // The old backend session id keeps the AI's own memory of that chat working.
    const oldSession = localStorage.getItem(`forkedai:session:${email}`)
    const convId = isUuid(oldSession) ? oldSession : newId()
    const first = raw.find((m) => m.role === 'user' && typeof m.text === 'string' && m.text.trim())
    const title = (typeof first?.text === 'string' ? first.text.trim().replace(/\s+/g, ' ') : '') || 'Previous chat'
    await ensureConversation(userId, convId, title.slice(0, 60))
    let n = 0
    for (const m of raw) {
      if ((m.role !== 'user' && m.role !== 'ai') || typeof m.id !== 'string') continue
      const at = typeof m.at === 'number' ? m.at : Date.now() + n
      n++
      let gen: Record<string, unknown> | null = null
      if (m.gen) {
        if (m.gen.status !== 'done' || !m.gen.url || m.gen.temporary || !/^https:/i.test(m.gen.url)) continue
        gen = { status: 'done', kind: m.gen.kind ?? 'generate', prompt: m.gen.prompt ?? '', enhanced: m.gen.enhanced, width: m.gen.width ?? 1024, height: m.gen.height ?? 1024, quality: m.gen.quality ?? 'balanced', mime: m.gen.mime, url: m.gen.url }
      }
      await saveMessage(userId, convId, {
        id: isUuid(m.id) ? m.id : newId(), role: m.role, at, text: typeof m.text === 'string' ? m.text : undefined,
        info: m.info === true, error: m.error === true, stopped: m.stopped === true, failNote: typeof m.failNote === 'string' ? m.failNote : undefined,
        files: Array.isArray(m.files) ? m.files.filter((c) => c && typeof c === 'object') : null, gen,
      })
    }
    await touchConversation(convId)
    return true
  } catch (e) {
    console.warn('[Forked] could not import the old chat history:', e)
    try { localStorage.removeItem(flag) } catch { /* private mode */ }
    return false
  }
}

/** Shared promise per user, so React's double effects in development never import twice or list too early. */
const importing = new Map<string, Promise<boolean>>()
export function importLocalHistory(userId: string, email: string): Promise<boolean> {
  let p = importing.get(userId)
  if (!p) { p = doImport(userId, email); importing.set(userId, p) }
  return p
}
