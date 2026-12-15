import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, Navigate, useParams } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Award, Download, Lock, Printer, ShieldCheck, Sparkles } from 'lucide-react'
import { trackById, type TrackId } from '../../data/masar'
import { Button, ButtonLink, Card, Modal, PixelIcon, ProgressBar } from '../../components/ui'
import { Certificate, CertificateFit, certDate, type CertificateData } from '../../components/masar/Certificate'
import { useCelebration } from '../../components/Celebration'
import { doneCount } from '../../services/masarProgress'
import { useAuth } from '../../store/auth'
import { useCertificates } from '../../store/certificates'
import { useMasar } from '../../store/masar'
import { useToast } from '../../store/toast'
import { useI18n, type Lang } from '../../i18n'
import { isFullName, cleanName } from '../../utils/name'
import { MasarGate } from './MasarGate'

/** Prints exactly one A4-landscape page containing only the certificate (the browser's "Save as PDF" gives a PDF). */
function PrintJob({ data, lang, onDone }: { data: CertificateData; lang: Lang; onDone: () => void }) {
  const doneRef = useRef(onDone)
  useEffect(() => { doneRef.current = onDone })
  useEffect(() => {
    const html = document.documentElement
    html.classList.add('cf-printing')
    let alive = true
    const finish = () => { if (alive) { alive = false; doneRef.current() } }
    window.addEventListener('afterprint', finish)
    void (document.fonts?.ready ?? Promise.resolve()).then(() => requestAnimationFrame(() => requestAnimationFrame(() => { if (alive) window.print() })))
    return () => { alive = false; window.removeEventListener('afterprint', finish); html.classList.remove('cf-printing') }
  }, [])
  return createPortal(
    <div className="cf-print-root"><style>{'@page { size: 1123px 794px; margin: 0; }'}</style><Certificate {...data} lang={lang} /></div>,
    document.body,
  )
}

/** Renders the certificate off-screen and saves it as a PNG (2× resolution). */
function PngJob({ data, lang, fileName, onDone, onError }: { data: CertificateData; lang: Lang; fileName: string; onDone: () => void; onError: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const cbs = useRef({ onDone, onError })
  useEffect(() => { cbs.current = { onDone, onError } })
  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        await (document.fonts?.ready ?? Promise.resolve())
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
        const { toPng } = await import('html-to-image')
        const node = ref.current?.firstElementChild as HTMLElement | null
        if (!node) throw new Error('no node')
        const url = await toPng(node, { pixelRatio: 2, width: 1123, height: 794, cacheBust: true })
        if (!alive) return
        const a = document.createElement('a')
        a.href = url; a.download = fileName
        document.body.appendChild(a); a.click(); a.remove()
        cbs.current.onDone()
      } catch { if (alive) cbs.current.onError() }
    })()
    return () => { alive = false }
  }, [fileName])
  return createPortal(<div ref={ref} style={{ position: 'fixed', left: -10000, top: 0, width: 1123, height: 794, pointerEvents: 'none' }} aria-hidden="true"><Certificate {...data} lang={lang} /></div>, document.body)
}

function LangSwitch({ value, onChange }: { value: Lang; onChange: (l: Lang) => void }) {
  const { t } = useI18n()
  return (
    <div className="lseg" role="group" aria-label={t('Certificate language')}>
      {([['ar', 'العربية'], ['en', 'English']] as const).map(([id, label]) => (
        <button key={id} type="button" className={`lseg__b ${value === id ? 'is-on' : ''}`} aria-pressed={value === id} onClick={() => onChange(id)}>
          {value === id && <motion.span layoutId="cert-seg" className="lseg__bg" transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}
          <span className="lseg__t">{label}</span>
        </button>
      ))}
    </div>
  )
}

function CertificatePage() {
  const { t, lang, locale } = useI18n()
  const { track: id } = useParams()
  const track = trackById(id)
  const { user } = useAuth()
  const { progress } = useMasar()
  const { certs, issue } = useCertificates()
  const { toast } = useToast()
  const { celebrate } = useCelebration()
  const [certLang, setCertLang] = useState<Lang>(lang)
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [fresh, setFresh] = useState(false)
  const [job, setJob] = useState<'print' | 'png' | null>(null)
  const done = track ? doneCount(progress, track.id) : 0
  const cert = track ? certs[track.id] : undefined
  const [today] = useState(() => new Date().toISOString())
  const onJobDone = () => setJob(null)
  const onPngError = () => { setJob(null); toast({ kind: 'error', title: t('Could not create the image'), body: t('Use Print / Save as PDF instead.') }) }

  if (!track || !user) return <Navigate to="/app/masar" replace />
  const complete = done >= track.lessons
  const trackName = track.name[lang]
  const nameOk = isFullName(user.name)

  const doIssue = async () => {
    if (busy) return
    setBusy(true)
    const r = await issue(track.id)
    setBusy(false)
    if (!r.ok) {
      setConfirm(false)
      toast({ kind: 'error',
        title: r.reason === 'invalid_name' ? t('Your name needs a fix first') : r.reason === 'course_not_complete' ? t('Finish every lesson first') : t('Could not issue the certificate'),
        body: r.reason === 'invalid_name' ? t('Use your first and last name, letters only, in your profile.') : r.reason === 'not_ready' ? t('The database update for certificates has not been applied yet.') : t('Please try again.') })
      return
    }
    setConfirm(false)
    setCertLang(lang)
    setFresh(r.created)
    if (r.created) celebrate('certificate')
  }

  /* ───────── 1) not finished yet ───────── */
  if (!cert && !complete) {
    return (
      <div className="page">
        <header className="page__head"><div><p className="muted"><Link to={`/app/masar/${track.id}`}>{trackName}</Link></p><h1 className="page__title">{t('Your certificate')}</h1></div></header>
        <Card className="cert-lock" tint>
          <Lock size={36} aria-hidden="true" />
          <div className="cert-lock__t">
            <h3>{t('Finish the course to unlock it')}</h3>
            <p className="muted">{t('Clear all {n} lessons of {course} and your certificate is ready to claim.', { n: track.lessons, course: trackName })}</p>
            <ProgressBar value={(done / track.lessons) * 100} label={trackName} />
            <span className="muted mono" style={{ fontSize: '0.8rem' }}>{done} / {track.lessons} {t('lessons')}</span>
          </div>
          <ButtonLink to={`/app/masar/${track.id}`} variant="primary">{t('Continue learning')}</ButtonLink>
        </Card>
        <div className="cert-ghost" aria-hidden="true"><CertificateFit track={track.id} lang={lang} name={t('Your full name')} date="DD / MM / YYYY" certNo="FL-XX-0000-0000" /></div>
      </div>
    )
  }

  /* ───────── 2) finished, certificate not issued yet ───────── */
  if (!cert) {
    return (
      <div className="page">
        <header className="page__head"><div><p className="muted"><Link to={`/app/masar/${track.id}`}>{trackName}</Link></p><h1 className="page__title">{t('Claim your certificate')}</h1></div></header>
        <div className="cert-layout">
          <div className="cert-preview">
            <CertificateFit track={track.id} lang={certLang} name={nameOk ? cleanName(user.name) : t('Your full name')} date={certDate(today)} certNo="FL-XX-0000-0000" />
            <div className="cert-preview__bar"><LangSwitch value={certLang} onChange={setCertLang} /><span className="chip chip--soft">{t('Preview')}</span></div>
          </div>
          <Card className="cert-side" accent="green">
            <span className="chip chip--done"><Sparkles size={12} /> {t('Course complete')}</span>
            <h2 className="h-sm">{t('Congratulations!')}</h2>
            <p className="muted">{t('You cleared every lesson of {course}. Your certificate is created from your account details.', { course: trackName })}</p>
            <dl className="cert-facts">
              <div><dt>{t('Name on the certificate')}</dt><dd dir="auto" className={nameOk ? '' : 'bad'}>{cleanName(user.name) || '—'}</dd></div>
              <div><dt>{t('Completion date')}</dt><dd className="mono">{certDate(today)}</dd></div>
            </dl>
            {!nameOk && <div className="alert alert--error" role="alert">{t('Your profile name must be your first and last name, letters only. Update it, then come back.')} <Link to="/app/profile">{t('Edit profile')}</Link></div>}
            <p className="cert-once"><ShieldCheck size={16} aria-hidden="true" /> {t('A certificate is issued once. Its name, date and number can’t be changed or re-issued afterwards.')}</p>
            <Button variant="primary" size="lg" icon={<Award size={18} />} disabled={!nameOk} onClick={() => setConfirm(true)}>{t('Issue my certificate')}</Button>
          </Card>
        </div>
        <Modal open={confirm} onClose={() => !busy && setConfirm(false)} title={t('Issue your certificate?')}>
          <div className="grid" style={{ gap: 14 }}>
            <p>{t('This is the name that will be printed. You will not be able to change it later.')}</p>
            <p className="cert-confirm__name" dir="auto">{cleanName(user.name)}</p>
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <Button variant="ghost" onClick={() => setConfirm(false)} disabled={busy}>{t('Cancel')}</Button>
              <Button variant="primary" onClick={doIssue} disabled={busy} icon={<Award size={16} />}>{busy ? t('Issuing…') : t('Yes, issue it')}</Button>
            </div>
          </div>
        </Modal>
      </div>
    )
  }

  /* ───────── 3) issued ───────── */
  const data = { track: track.id as TrackId, name: cert.fullName, date: certDate(cert.completedAt), certNo: cert.certNo }
  const file = `Forked-Learn-Certificate-${track.id}-${certLang}.png`
  return (
    <div className="page">
      <header className="page__head"><div><p className="muted"><Link to={`/app/masar/${track.id}`}>{trackName}</Link></p><h1 className="page__title">{t('Your certificate')}</h1></div><LangSwitch value={certLang} onChange={(l) => { setFresh(false); setCertLang(l) }} /></header>
      <div className="cert-layout">
        <CertificateFit {...data} lang={certLang} reveal={fresh} className="cert-main" />
        <Card className="cert-side" accent="blue">
          <span className="chip chip--done"><ShieldCheck size={12} /> {t('Issued')}</span>
          <h2 className="h-sm">{trackName}</h2>
          <dl className="cert-facts">
            <div><dt>{t('Name on the certificate')}</dt><dd dir="auto">{cert.fullName}</dd></div>
            <div><dt>{t('Completion date')}</dt><dd className="mono">{certDate(cert.completedAt)}</dd></div>
            <div><dt>{t('Certificate No.')}</dt><dd className="mono" dir="ltr">{cert.certNo}</dd></div>
            <div><dt>{t('Issued on')}</dt><dd className="mono">{new Date(cert.issuedAt).toLocaleDateString(locale)}</dd></div>
          </dl>
          <div className="cert-actions">
            <Button variant="primary" icon={<Download size={16} />} onClick={() => setJob('png')} disabled={job !== null}>{job === 'png' ? t('Preparing…') : t('Download image')}</Button>
            <Button icon={<Printer size={16} />} onClick={() => setJob('print')} disabled={job !== null}>{t('Print / Save as PDF')}</Button>
          </div>
          <p className="muted cert-once"><ShieldCheck size={16} aria-hidden="true" /> {t('This certificate is final: it can’t be edited or issued again.')}</p>
          <div className="row"><PixelIcon name="trophy" size={28} /><Link to="/app/masar">{t('Back to Masar Neonz')}</Link></div>
        </Card>
      </div>
      {job === 'print' && <PrintJob data={data} lang={certLang} onDone={onJobDone} />}
      {job === 'png' && <PngJob data={data} lang={certLang} fileName={file} onDone={onJobDone} onError={onPngError} />}
    </div>
  )
}

export default function MasarCertificatePage() {
  return <MasarGate><CertGate /></MasarGate>
}

/** Waits until this user's certificates are loaded so the page never flashes the "claim" screen for someone who already has one. */
function CertGate() {
  const { ready } = useCertificates()
  const { t } = useI18n()
  if (!ready) return <div className="page" role="status" aria-label={t('Loading')}><div className="skeleton" style={{ height: 40, width: '40%' }} /><div className="skeleton" style={{ height: 380, marginTop: 16 }} /></div>
  return <CertificatePage />
}
