import { supabase } from '../lib/supabaseClient'
import { BUCKET, newId } from './chatStore'
import { readDoc, serializeDoc, type Doc } from './studioDoc'

/**
 * Saved Image Studio designs (Supabase). The layers are a small JSON row in `studio_designs`; the background
 * picture and the thumbnail are files in the private chat-files bucket at <user id>/studio/<design id>/…,
 * so the existing storage rules keep each person to their own folder.
 */
const SIGN_TTL = 60 * 60 * 24
export const DESIGN_PAGE = 24
const fail = (what: string, e: { message?: string } | null) => { if (e) throw new Error(`${what}: ${e.message ?? 'unknown error'}`) }
const ms = (iso: string) => { const t = Date.parse(iso); return Number.isFinite(t) ? t : Date.now() }
const dir = (userId: string, id: string) => `${userId}/studio/${id}`
const remove = async (paths: (string | null | undefined)[]) => { const p = paths.filter((x): x is string => !!x); if (p.length) await supabase.storage.from(BUCKET).remove(p).catch(() => undefined) }

export interface DesignItem { id: string; title: string; updatedAt: number; thumbUrl?: string }
export interface Saved { id: string; basePath: string | null; thumbPath: string }

export async function listDesigns(userId: string, offset = 0): Promise<{ items: DesignItem[]; more: boolean }> {
  const { data, error } = await supabase.from('studio_designs').select('id, title, thumb_path, updated_at').eq('user_id', userId).order('updated_at', { ascending: false }).range(offset, offset + DESIGN_PAGE - 1)
  fail('Could not load your designs', error)
  const rows = (data ?? []) as { id: string; title: string; thumb_path: string | null; updated_at: string }[]
  const paths = rows.flatMap((r) => (r.thumb_path ? [r.thumb_path] : []))
  const urls = new Map<string, string>()
  if (paths.length) {
    const res = await supabase.storage.from(BUCKET).createSignedUrls(paths, SIGN_TTL)
    for (const s of res.data ?? []) if (s.path && s.signedUrl) urls.set(s.path, s.signedUrl)
  }
  return { items: rows.map((r) => ({ id: r.id, title: r.title, updatedAt: ms(r.updated_at), thumbUrl: r.thumb_path ? urls.get(r.thumb_path) : undefined })), more: rows.length === DESIGN_PAGE }
}

/** One design: its layers (checked and clamped) and a link to its background picture, if it has one. */
export async function loadDesign(userId: string, id: string): Promise<{ title: string; doc: Doc; baseUrl?: string; saved: Saved } | null> {
  const { data, error } = await supabase.from('studio_designs').select('id, title, doc, base_path, thumb_path').eq('id', id).eq('user_id', userId).maybeSingle()
  fail('Could not open the design', error)
  if (!data) return null
  const doc = readDoc(data.doc)
  if (!doc) return null
  let baseUrl: string | undefined
  if (data.base_path) {
    const s = await supabase.storage.from(BUCKET).createSignedUrl(data.base_path, 600)
    baseUrl = s.data?.signedUrl
  }
  return { title: data.title, doc, baseUrl, saved: { id: data.id, basePath: data.base_path, thumbPath: data.thumb_path ?? '' } }
}

/**
 * Saves a design. `picture` is the background to upload now; leave it out to keep the one already stored
 * (`previous.basePath`), or pass null for none. Old files are removed only after the new ones are in place.
 */
export async function saveDesign(userId: string, a: { previous?: Saved; title: string; doc: Doc; thumb: Blob; picture?: Blob | null }): Promise<Saved> {
  const id = a.previous?.id ?? newId()
  const stamp = Date.now().toString(36)
  const uploaded: string[] = []
  const put = async (name: string, blob: Blob) => {
    const path = `${dir(userId, id)}/${name}-${stamp}`
    const up = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: blob.type, cacheControl: '3600', upsert: false })
    if (up.error) throw new Error(`Could not upload the picture: ${up.error.message}`)
    uploaded.push(path); return path
  }
  try {
    const thumbPath = await put('thumb', a.thumb)
    const basePath = a.picture === undefined ? a.previous?.basePath ?? null : a.picture ? await put('base', a.picture) : null
    const row = { title: a.title.trim().slice(0, 80), doc: serializeDoc(a.doc), base_path: basePath, thumb_path: thumbPath }
    const res = a.previous
      ? await supabase.from('studio_designs').update(row).eq('id', id).eq('user_id', userId)
      : await supabase.from('studio_designs').insert({ id, user_id: userId, ...row })
    fail('Could not save the design', res.error)
    if (a.previous) await remove([a.previous.thumbPath, a.picture !== undefined && a.previous.basePath !== basePath ? a.previous.basePath : null])
    return { id, basePath, thumbPath }
  } catch (e) {
    await remove(uploaded)
    throw e
  }
}

export async function deleteDesign(userId: string, id: string): Promise<void> {
  const { data } = await supabase.from('studio_designs').select('base_path, thumb_path').eq('id', id).eq('user_id', userId).maybeSingle()
  const { error } = await supabase.from('studio_designs').delete().eq('id', id).eq('user_id', userId)
  fail('Could not delete the design', error)
  if (data) await remove([data.base_path, data.thumb_path])
}
