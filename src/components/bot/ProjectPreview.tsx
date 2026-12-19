import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Monitor, RefreshCw, Smartphone, Tablet, TriangleAlert } from 'lucide-react'
import { useI18n } from '../../i18n'
import { buildPreview, type PreviewResult } from '../../utils/previewBuild'
import type { ProjectFile } from '../../utils/project'

const WIDTHS = { desktop: '100%', tablet: '768px', mobile: '390px' } as const
type Device = keyof typeof WIDTHS

/** True when the project has something a browser can show (an html entry). A cheap check for showing the Preview button. */
export const canPreview = (files: readonly { path: string }[]) => files.some((f) => /\.html?$/i.test(f.path))

/**
 * Live preview of a generated project inside a sandboxed iframe (public/preview-frame.html, its own CSP, no allow-same-origin: the project
 * runs in an opaque origin and cannot read the app's session). While the AI is still writing, the preview refreshes only when it settles.
 */
export function ProjectPreview({ files, busy, height = 460 }: { files: ProjectFile[]; busy?: boolean; height?: number | string }) {
  const { t } = useI18n()
  const frame = useRef<HTMLIFrameElement>(null)
  const frameReady = useRef(false)
  const rendered = useRef(false) // document.open() wipes the frame's listeners, so a second render needs a fresh frame
  const [device, setDevice] = useState<Device>('desktop')
  const [result, setResult] = useState<PreviewResult | null>(null)
  const [errors, setErrors] = useState<string[]>([])
  const [nonce, setNonce] = useState(0)
  const key = useMemo(() => files.filter((f) => !f.partial).map((f) => `${f.path}:${f.content.length}:${f.content.slice(-40)}`).join('|'), [files])
  const stable = useMemo(() => files.filter((f) => !f.partial).map((f) => ({ path: f.path, content: f.content })), [key]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { // build when the files settle (debounced: the AI streams file after file)
    let dead = false
    const id = window.setTimeout(() => { void buildPreview(stable).then((r) => { if (!dead) { setResult(r); setErrors([]) } }) }, busy ? 1500 : 150)
    return () => { dead = true; window.clearTimeout(id) }
  }, [stable, busy, nonce])

  const send = useCallback(() => {
    const w = frame.current?.contentWindow
    if (!result?.ok) return
    if (rendered.current) { rendered.current = false; frameReady.current = false; setErrors([]); if (frame.current) frame.current.src = '/preview-frame.html'; return }
    if (!w || !frameReady.current) return
    rendered.current = true
    w.postMessage({ forkedPreview: 'render', html: result.html, blobs: result.blobs }, '*')
  }, [result])

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return
      const d = e.data as { forkedPreview?: string; message?: string } | null
      if (d?.forkedPreview === 'frame-ready') { frameReady.current = true; send() }
      else if (d?.forkedPreview === 'error' && d.message) setErrors((l) => (l.includes(d.message!) || l.length >= 5 ? l : [...l, d.message!]))
    }
    window.addEventListener('message', onMsg)
    return () => window.removeEventListener('message', onMsg)
  }, [send])
  useEffect(() => { send() }, [send])

  const reload = () => { frameReady.current = false; rendered.current = false; setErrors([]); if (frame.current) frame.current.src = '/preview-frame.html'; setNonce((n) => n + 1) }
  const Btn = ({ d, Icon, label }: { d: Device; Icon: typeof Monitor; label: string }) => (
    <button type="button" className={`pv-dev ${device === d ? 'is-on' : ''}`} onClick={() => setDevice(d)} aria-pressed={device === d} aria-label={label} title={label}><Icon size={15} /></button>
  )
  return (
    <div className="pv">
      <div className="pv-bar">
        <Btn d="desktop" Icon={Monitor} label={t('Desktop')} /><Btn d="tablet" Icon={Tablet} label={t('Tablet')} /><Btn d="mobile" Icon={Smartphone} label={t('Mobile')} />
        <span className="pv-spacer" />
        {busy && <small className="pv-note"><span className="spinner" /> {t('Updating when the files settle…')}</small>}
        <button type="button" className="pv-dev" onClick={reload} aria-label={t('Reload preview')} title={t('Reload preview')}><RefreshCw size={15} /></button>
      </div>
      {result && !result.ok
        ? <p className="fv-note pv-msg">{t(result.message)}</p>
        : <div className="pv-stage" style={{ height }}>
          <iframe ref={frame} title={t('Project preview')} src="/preview-frame.html" className="pv-frame" style={{ width: WIDTHS[device] }}
            sandbox="allow-scripts allow-forms allow-popups allow-modals" referrerPolicy="no-referrer" onLoad={() => { /* the frame announces itself with a message */ }} />
        </div>}
      {result?.ok && result.notes.length > 0 && <p className="fv-note fv-note--sm pv-msg"><TriangleAlert size={14} aria-hidden="true" /> {result.notes.slice(0, 3).join(' · ')}</p>}
      {errors.length > 0 && (
        <div className="pv-errors" role="status"><b>{t('The page reported errors')}</b>{errors.map((e) => <code key={e} dir="ltr">{e}</code>)}</div>
      )}
    </div>
  )
}
