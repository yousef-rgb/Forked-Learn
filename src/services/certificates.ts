import { supabase } from '../lib/supabaseClient'
import type { TrackId } from '../data/masar'

/**
 * Masar certificates. A certificate is issued once per (user, course) by the `masar_issue_certificate` database function
 * (see supabase/schema.sql): the name comes from the user's profile, the date from the moment the last lesson was cleared,
 * and asking again just returns the same certificate. Nothing here can edit or re-issue one.
 */
export interface Certificate {
  track: TrackId
  fullName: string
  certNo: string
  completedAt: string
  issuedAt: string
}

interface Row { track: string; full_name: string; cert_no: string; completed_at: string; issued_at: string }
const TRACKS = new Set(['js', 'python', 'cs'])

const fromRow = (r: Row): Certificate | null =>
  TRACKS.has(r.track) && r.full_name && r.cert_no
    ? { track: r.track as TrackId, fullName: r.full_name, certNo: r.cert_no, completedAt: r.completed_at, issuedAt: r.issued_at }
    : null

const COLS = 'track, full_name, cert_no, completed_at, issued_at'

export async function fetchCertificates(userId: string): Promise<{ ok: true; certs: Certificate[] } | { ok: false; message: string }> {
  const { data, error } = await supabase.from('masar_certificates').select(COLS).eq('user_id', userId).limit(20)
  if (error) return { ok: false, message: error.message }
  return { ok: true, certs: (data as Row[]).map(fromRow).filter((c): c is Certificate => !!c) }
}

export type IssueFailure = 'invalid_name' | 'course_not_complete' | 'network' | 'not_ready'
export async function issueCertificate(track: TrackId): Promise<{ ok: true; cert: Certificate } | { ok: false; reason: IssueFailure; message: string }> {
  const { data, error } = await supabase.rpc('masar_issue_certificate', { p_track: track })
  if (error) {
    const m = error.message ?? ''
    const reason: IssueFailure = m.includes('invalid_name') ? 'invalid_name' : m.includes('course_not_complete') ? 'course_not_complete'
      : /function .*masar_issue_certificate|schema cache|does not exist/i.test(m) ? 'not_ready' : 'network'
    return { ok: false, reason, message: m }
  }
  const cert = data ? fromRow(data as Row) : null
  return cert ? { ok: true, cert } : { ok: false, reason: 'network', message: 'Empty response' }
}
