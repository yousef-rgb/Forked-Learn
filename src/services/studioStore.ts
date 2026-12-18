import { supabase } from '../lib/supabaseClient'
import { BUCKET } from './chatStore'
import { docFromJson, docToJson, type Doc } from './studioDoc'

/**
 * Saved designs of the Image Studio ("My images" → Designs).
 *   Table studio_designs → one row per design: title, the layers as JSON (`doc`), and the paths of two files
 *   Storage bucket "chat-files" (private) → the background picture and a small preview, at  <user id>/studio/<design id>/<name>
 * The bucket's policies only allow add, read and delete inside the person's own folder (no update), so every save writes
 * new file names and removes the old ones afterwards. Row Level Security keeps every row private to its owner.
 */
const SIGN_TTL = 60 * 60 * 24
export const DESIGNS_PAGE = 24
const MAX_DOC_BYTES = 90_000
const BASE_SIDE = 2048
const THUMB_SIDE = 360

export interface SavedMeta { id: string; title: string; basePath: string | null; thumbPath: string | null }
export interface DesignItem { id: string; title: string; updatedAt: number; thumbUrl?: string }

const fail = (what: string, e: { message?: string } | null) => { if (e) throw new Error(`${what}: ${e.message ?? 'unknown error'}`) }
const dirOf = (userId: string, id: string) => `${userId}/studio/${id}`
const canvasBlob = (c: HTMLCanvasElement, type: string, q?: number) =>
  new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Image encoding failed.'))), type, q))

function drawn(src: ImageBitmap, side: number, fill?: string) {
  const k = Math.min(1, side / Math.max(src.width, src.height))
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(src.width * k)); c.height = Math.max(1, Math.round(src.height * k))
  const ctx = c.getContext('2d')
  if (!ctx) throw new Error('No canvas')
  if (fill) { ctx.fillStyle = fill; ctx.fillRect(0, 0, c.width, c.height) }
  ctx.drawImage(src, 0, 0, c.width, c.height)
  return c
}

/** The background picture, capped at BASE_SIDE on its longest side. WebP keeps transparency; browsers without WebP encoding give PNG. */
export const baseBlob = (bmp: ImageBitmap) => canvasBlob(drawn(bmp, BASE_SIDE), 'image/webp', 0.92)

/** A small JPEG preview of the finished design. */
export async function thumbBlob(rendered: Blob): Promise<Blob> {
  const bmp = await createImageBitmap(rendered)
  try { return await canvasBlob(drawn(bmp, THUMB_SIDE, '#ffffff'), 'image/jpeg', 0.8) } finally { bmp.close() }
}

async function removeObjects(paths: (string | null | undefined)[]) {
  const list = paths.filter((p): p is string => !!p)
  if (list.length) await supabase.storage.from(BUCKET).remove(list)
}

/**
 * Creates or updates a design. `base` is the new background picture, `null` when it was taken away, and `undefined`
 * when it did not change (the file already in Storage stays).
 */
export async function saveDesign(userId: string, a: { id: string; title: string; doc: Doc; prev: SavedMeta | null; base: Blob | null | undefined; thumb: Blob }): Promise<SavedMeta> {
  const json = docToJson(a.doc)
  if (JSON.stringify(json).length > MAX_DOC_BYTES) throw new Error('This design is too large to save.')
  const stamp = Date.now().toString(36), dir = dirOf(userId, a.id)
  const thumbPath = `${dir}/thumb-${stamp}`
  const basePath = a.base === undefined ? a.prev?.basePath ?? null : a.base ? `${dir}/base-${stamp}` : null
  const fresh: string[] = []
  try {
    const up = await supabase.storage.from(BUCKET).upload(thumbPath, a.thumb, { contentType: 'image/jpeg', cacheControl: '3600', upsert: false })
    fail('Could not save the preview', up.error); fresh.push(thumbPath)
    if (a.base && basePath) {
      const b = await supabase.storage.from(BUCKET).upload(basePath, a.base, { contentType: a.base.type || 'image/webp', cacheControl: '3600', upsert: false })
      fail('Could not save the picture', b.error); fresh.push(basePath)
    }
    const { error } = await supabase.from('studio_designs').upsert(
      { id: a.id, user_id: userId, title: a.title.slice(0, 80), doc: json, base_path: basePath, thumb_path: thumbPath, updated_at: new Date().toISOString() },
      { onConflict: 'id' },
    )
    fail('Could not save the design', error)
  } catch (e) {
    await removeObjects(fresh).catch(() => undefined)
    throw e
  }
  // The row now points at the new files; the old ones are no longer needed.
  await removeObjects([a.prev?.thumbPath, a.prev?.basePath !== basePath ? a.prev?.basePath : null]).catch(() => undefined)
  return { id: a.id, title: a.title.slice(0, 80), basePath, thumbPath }
}

export async function listDesigns(offset = 0): Promise<{ items: DesignItem[]; more: boolean }> {
  const { data, error } = await supabase.from('studio_designs').select('id, title, thumb_path, updated_at')
    .order('updated_at', { ascending: false }).range(offset, offset + DESIGNS_PAGE - 1)
  fail('Could not load your designs', error)
  const rows = data as { id: string; title: string; thumb_path: string | null; updated_at: string }[]
  const signed = new Map<string, string>()
  const paths = rows.flatMap((r) => (r.thumb_path ? [r.thumb_path] : []))
  if (paths.length) {
    const res = await supabase.storage.from(BUCKET).createSignedUrls(paths, SIGN_TTL)
    fail('Could not load your designs', res.error)
    for (const s of res.data ?? []) if (s.path && s.signedUrl) signed.set(s.path, s.signedUrl)
  }
  const items = rows.map((r): DesignItem => ({ id: r.id, title: r.title, updatedAt: Date.parse(r.updated_at) || Date.now(), thumbUrl: r.thumb_path ? signed.get(r.thumb_path) : undefined }))
  return { items, more: rows.length === DESIGNS_PAGE }
}

/** Opens a design: the layers from the row, and the background picture fetched from Storage. */
export async function loadDesign(id: string): Promise<{ meta: SavedMeta; doc: Doc }> {
  const { data, error } = await supabase.from('studio_designs').select('id, title, doc, base_path, thumb_path').eq('id', id).single()
  fail('Could not open this design', error)
  const row = data as { id: string; title: string; doc: unknown; base_path: string | null; thumb_path: string | null }
  const doc = docFromJson(row.doc)
  if (!doc) throw new Error('Could not open this design: unreadable data')
  if (row.base_path) {
    const s = await supabase.storage.from(BUCKET).createSignedUrl(row.base_path, 300)
    if (s.error || !s.data?.signedUrl) throw new Error(`Could not open this design: ${s.error?.message ?? 'no picture link'}`)
    const res = await fetch(s.data.signedUrl)
    if (!res.ok) throw new Error('Could not open this design: the picture is missing')
    doc.base = await createImageBitmap(await res.blob())
  }
  return { meta: { id: row.id, title: row.title, basePath: row.base_path, thumbPath: row.thumb_path }, doc }
}

export async function deleteDesign(id: string): Promise<void> {
  const { data, error } = await supabase.from('studio_designs').select('base_path, thumb_path').eq('id', id).maybeSingle()
  fail('Could not delete the design', error)
  const del = await supabase.from('studio_designs').delete().eq('id', id)
  fail('Could not delete the design', del.error)
  const row = data as { base_path: string | null; thumb_path: string | null } | null
  if (row) await removeObjects([row.base_path, row.thumb_path]).catch(() => undefined)
}
