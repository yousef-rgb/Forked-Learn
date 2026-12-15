import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { fetchCertificates, issueCertificate, type Certificate, type IssueFailure } from '../services/certificates'
import type { TrackId } from '../data/masar'
import { useAuth } from './auth'

interface Ctx {
  certs: Partial<Record<TrackId, Certificate>>
  /** false until this user's certificates have loaded */
  ready: boolean
  /** Issues the certificate (or returns the one that already exists). Never creates a second one. */
  issue: (track: TrackId) => Promise<{ ok: true; cert: Certificate; created: boolean } | { ok: false; reason: IssueFailure }>
}

const CertCtx = createContext<Ctx>({ certs: {}, ready: false, issue: async () => ({ ok: false, reason: 'not_ready' }) })
export const useCertificates = () => useContext(CertCtx)

export function CertificatesProvider({ children }: { children: ReactNode }) {
  const { userId } = useAuth()
  const [certs, setCerts] = useState<Partial<Record<TrackId, Certificate>>>({})
  const [ready, setReady] = useState(false)

  // Switching accounts: never show the previous user's certificates.
  const [owner, setOwner] = useState<string | null>(null)
  if (owner !== userId) { setOwner(userId); setCerts({}); setReady(false) }

  useEffect(() => {
    if (!userId) return
    let alive = true
    void fetchCertificates(userId).then((r) => {
      if (!alive) return
      if (r.ok) setCerts(Object.fromEntries(r.certs.map((c) => [c.track, c])))
      setReady(true) // on failure the page simply offers the (idempotent) issue button, which returns an existing certificate
    })
    return () => { alive = false }
  }, [userId])

  const issue = useCallback<Ctx['issue']>(async (track) => {
    const had = !!certs[track]
    const r = await issueCertificate(track)
    if (!r.ok) return { ok: false, reason: r.reason }
    setCerts((c) => ({ ...c, [track]: r.cert }))
    return { ok: true, cert: r.cert, created: !had && Date.now() - new Date(r.cert.issuedAt).getTime() < 60_000 }
  }, [certs])

  const value = useMemo(() => ({ certs, ready, issue }), [certs, ready, issue])
  return <CertCtx.Provider value={value}>{children}</CertCtx.Provider>
}
