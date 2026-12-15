import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { useReducedMotion } from 'framer-motion'
import { Check, ChevronLeft, Lightbulb, Map, Play, RefreshCw, RotateCcw, SkipBack, SkipForward, Square } from 'lucide-react'
import '../../../styles/codeverse.css'
import { useI18n } from '../../../i18n'
import { useAuth } from '../../../store/auth'
import { Button, ButtonLink, ProgressBar } from '../../../components/ui'
import type { Lang } from '../engine/validate'
import { STATION_API, STATION_MISSIONS, runStation, simulate, stationMission, type StationReport } from '../gameplay/station'
import { PlayRunner, type RuntimeStatus } from '../runtime/runner'
import { clearStationDraft, loadStationDraft, saveStationDraft } from '../services/worldState'
import { usePlay } from '../store/PlayProvider'
import { EditorFrame } from '../components/EditorFrame'
import { PlayEditor, type ApiCompletion } from '../components/PlayEditor'
import { StationScene } from '../components/StationScene'
import { LANDMARKS, landmarkUnlocked } from '../world/regions'
import { useWorldLocal } from '../world/useWorldLocal'

const rnd = () => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] }
const LANG_KEY = 'forked.play.station.lang'
const readLang = (): Lang => { try { return localStorage.getItem(LANG_KEY) === 'javascript' ? 'javascript' : 'python' } catch { return 'python' } }
const OPS = LANDMARKS.find((l) => l.id === 'station-ops')!

/** One Station Ops mission: the player's real Python or JavaScript runs in the sandbox, records approved commands, and the simulation shows what they did. */
export default function StationGame() {
  const { id } = useParams()
  const mission = stationMission(id)
  const { summary } = usePlay()
  if (!mission) return <Navigate to="/app/play/field" replace />
  if (!landmarkUnlocked(summary, OPS)) return <Navigate to="/app/play/field" replace />
  return <Mission key={mission.id} id={mission.id} />
}

function Mission({ id }: { id: string }) {
  const m = stationMission(id)!
  const { t } = useI18n()
  const { userId } = useAuth()
  const reduce = useReducedMotion()
  const [local, updateLocal] = useWorldLocal()
  const [lang, setLangState] = useState<Lang>(readLang)
  const [codes, setCodes] = useState<Record<Lang, string>>(() => ({
    python: (userId && loadStationDraft(userId, m.id, 'python')) || m.starter.python,
    javascript: (userId && loadStationDraft(userId, m.id, 'javascript')) || m.starter.javascript,
  }))
  const [seed, setSeed] = useState(rnd)
  const [report, setReport] = useState<StationReport | null>(null)
  const [step, setStep] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [busy, setBusy] = useState<'run' | 'check' | null>(null)
  const [status, setStatus] = useState<RuntimeStatus>('idle')
  const [hints, setHints] = useState(0)
  const runner = useRef<PlayRunner | null>(null)
  const code = codes[lang]
  const done = local.practice.includes(`so-${m.id}`)
  const finished = STATION_MISSIONS.filter((x) => local.practice.includes(`so-${x.id}`)).length

  useEffect(() => { const r = new PlayRunner(setStatus); runner.current = r; return () => { r.dispose(); runner.current = null } }, [])
  useEffect(() => { if (lang === 'python') runner.current?.warm() }, [lang])
  useEffect(() => { if (userId) saveStationDraft(userId, m.id, lang, code) }, [code, userId, m.id, lang])

  const snapshot = report ? report.runs[0].snapshot : m.snapshot(seed)
  const frames = useMemo(() => (report ? report.runs[0].frames : simulate(snapshot, []).frames), [report, snapshot])
  const at = Math.min(step, frames.length - 1)

  // play the simulation back one command at a time (instantly when the player prefers reduced motion)
  useEffect(() => {
    if (!playing) return
    if (reduce) { setStep(frames.length - 1); setPlaying(false); return }
    const timer = window.setInterval(() => setStep((s) => { if (s >= frames.length - 1) { setPlaying(false); return s } return s + 1 }), 320)
    return () => window.clearInterval(timer)
  }, [playing, frames.length, reduce])

  const finish = useCallback((rep: StationReport) => { setReport(rep); setStep(0); setPlaying(true) }, [])
  const run = async () => {
    const r = runner.current
    if (!r || busy) return
    setBusy('run'); setPlaying(false)
    finish(await runStation(r.exec, m, lang, code, [seed]))
    setBusy(null)
  }
  const check = async () => {
    const r = runner.current
    if (!r || busy) return
    setBusy('check'); setPlaying(false)
    const rep = await runStation(r.exec, m, lang, code, [seed, rnd(), rnd()])
    finish(rep)
    setBusy(null)
    if (rep.passed) updateLocal((w) => (w.practice.includes(`so-${m.id}`) ? w : { ...w, practice: [...w.practice, `so-${m.id}`] }))
  }
  const reset = () => {
    if (code === m.starter[lang] || window.confirm(t('Reset the code to the starting version? Your changes will be lost.'))) {
      setCodes((c) => ({ ...c, [lang]: m.starter[lang] })); setReport(null); setStep(0); setPlaying(false)
      if (userId) clearStationDraft(userId, m.id, lang)
    }
  }
  const setLang = (l: Lang) => { setLangState(l); try { localStorage.setItem(LANG_KEY, l) } catch { /* not remembered */ } setReport(null); setStep(0) }

  const first = report?.runs[0]
  const objectives = first?.objectives ?? m.evaluate(snapshot, frames[0]).map((o) => ({ ...o, pass: false, detail: undefined }))
  const hidden = report && report.runs.length > 1 ? report.runs.slice(1) : []
  const hiddenOk = hidden.filter((r) => r.ran && r.rejected === 0 && r.objectives.every((o) => o.pass)).length
  const next = STATION_MISSIONS.find((x) => x.no === m.no + 1)
  const api = useMemo<ApiCompletion[]>(() => STATION_API.map((a) => { const sig = lang === 'python' ? a.py : a.js; const i = sig.indexOf('('); return { label: sig.slice(0, i), detail: sig.slice(i), info: t(a.doc) } }), [lang, t])
  const live = (effect: string) => ({ online: t('A cell came online.'), overload: t('A hot cell burned out!'), open: t('A door opened safely.'), breach: t('A door was opened against a pressure difference: breach!'), message: t('A message was sent.'), restock: t('Parts were ordered.'), already: t('Nothing changed: it was already done.'), unknown: t('Nothing happened: that does not exist.'), start: t('The station before your program runs.') }[effect] ?? '')

  return (
    <div className="pl-level">
      <header className="pl-level__head">
        <span className="row" style={{ gap: 14, flexWrap: 'wrap' }}>
          <Link to="/app/play/field" className="pl-back"><ChevronLeft size={16} />{t('Station Ops')}</Link>
          <Link to="/app/play?region=python-frontier" className="pl-world-link"><Map size={16} aria-hidden="true" />{t('World map')}</Link>
        </span>
        <div className="pl-level__title">
          <span className="chip chip--blue">{t('Mission')} {m.no} / {STATION_MISSIONS.length}</span>
          <h1>{t(m.title)}</h1>
          <span className="chip chip--soft">{t(m.topic)}</span>
          {done && <span className="chip chip--done">✓ {t('Done on this device')}</span>}
        </div>
        <div className="pl-level__tools">
          <Button size="sm" onClick={() => setHints((h) => Math.min(m.hints.length, h + 1))} disabled={hints >= m.hints.length} icon={<Lightbulb size={16} />}>{hints < m.hints.length ? t('Hint {n}/{max}', { n: hints + 1, max: m.hints.length }) : t('No more hints')}</Button>
        </div>
      </header>

      <div className="cv-ops">
        <div className="cv-ops__scene">
          <p className="muted" style={{ margin: 0 }}>{m.story}</p>
          <p style={{ margin: 0 }}><strong>{t('Your task')}:</strong> {m.task}</p>
          <StationScene scene={m.scene} snap={snapshot} frame={frames[at]} t={t} />
          <div className="cv-step">
            <Button size="sm" variant="ghost" onClick={() => { setPlaying(false); setStep((s) => Math.max(0, s - 1)) }} disabled={at === 0} icon={<SkipBack size={14} />} aria-label={t('Previous step')} />
            <Button size="sm" variant="ghost" onClick={() => { setStep(0); setPlaying(true) }} disabled={frames.length < 2} icon={<RefreshCw size={14} />}>{t('Replay')}</Button>
            <Button size="sm" variant="ghost" onClick={() => { setPlaying(false); setStep((s) => Math.min(frames.length - 1, s + 1)) }} disabled={at >= frames.length - 1} icon={<SkipForward size={14} />} aria-label={t('Next step')} />
            <span className="muted mono" role="status">{t('Step {a} of {b}', { a: at, b: frames.length - 1 })} · {live(frames[at].effect)}</span>
          </div>
          <h2 className="pl-h2" style={{ fontSize: '1.05rem', margin: 0 }}>{t('Objectives')}</h2>
          <ul className="cv-obj" aria-live="polite">
            {objectives.map((o) => (
              <li key={o.id} className={!report ? '' : o.pass ? 'is-pass' : 'is-fail'}>
                <span aria-hidden="true">{!report ? '○' : o.pass ? '✓' : '✗'}</span>
                <div>{t(o.label)} {report && <span className="sr-only">{o.pass ? t('done') : t('not done')}</span>}{report && !o.pass && o.detail && <small>{o.detail}</small>}</div>
              </li>
            ))}
          </ul>
          {report && hidden.length > 0 && <p role="status" className={hiddenOk === hidden.length ? 'chip chip--done' : 'chip chip--warn'}>{t('Other stations: {ok} of {n} solved', { ok: hiddenOk, n: hidden.length })}</p>}
          {report?.passed && (
            <div className="pcard pcard--pad" role="status">
              <strong>✓ {t('Mission complete')}</strong>
              <p>{m.explain}</p>
              <p className="cv-fine">{t('Practice missions pay no XP and are saved on this device only.')}</p>
              <div className="cv-actions">{next ? <ButtonLink to={`/app/play/field/${next.id}`} variant="primary">{t('Next mission')}</ButtonLink> : <ButtonLink to="/app/play/field" variant="primary">{t('All missions')}</ButtonLink>}</div>
            </div>
          )}
        </div>

        <div className="cv-ops__code">
          <div className="pl-code__bar">
            <div className="cv-seg" role="group" aria-label={t('Language')}>
              <button type="button" aria-pressed={lang === 'python'} onClick={() => setLang('python')}>Python</button>
              <button type="button" aria-pressed={lang === 'javascript'} onClick={() => setLang('javascript')}>JavaScript</button>
            </div>
            <Button size="sm" variant="ghost" onClick={() => { setSeed(rnd()); setReport(null); setStep(0) }} disabled={!!busy} icon={<RefreshCw size={14} />}>{t('New station')}</Button>
            {status === 'loading' && lang === 'python' && <span className="chip chip--warn" role="status">{t('Loading the Python engine (first time only)…')}</span>}
          </div>
          <EditorFrame label={t('Resize the editor')}>
            <PlayEditor key={lang} value={code} lang={lang} onChange={(v) => { setCodes((c) => ({ ...c, [lang]: v })); if (report && !report.passed) setReport(null) }} onRun={() => void run()} errorLine={null} label={t('Code editor')} api={api} />
          </EditorFrame>
          <div className="pl-controls">
            <Button onClick={() => void run()} disabled={!!busy} icon={<Play size={16} />}>{busy === 'run' ? t('Running…') : t('Run')}</Button>
            <Button variant="primary" onClick={() => void check()} disabled={!!busy} icon={<Check size={16} />}>{busy === 'check' ? t('Checking…') : t('Check mission')}</Button>
            {busy && <Button variant="ghost" onClick={() => runner.current?.stop()} icon={<Square size={16} />}>{t('Stop')}</Button>}
            <Button variant="ghost" onClick={reset} disabled={!!busy} icon={<RotateCcw size={16} />}>{t('Reset code')}</Button>
          </div>
          <p className="muted pl-code__tip">{t('Run tries one station. Check mission also tries two stations you have not seen, so a hard-coded answer cannot pass.')}</p>

          <section className="pl-out pcard pcard--pad" aria-label={t('Output')} aria-live="polite">
            <h3>{t('Output')}</h3>
            {!first && <p className="muted">{t('Press Run to send your program to the station.')}</p>}
            {first?.runtimeFailed && <p className="pl-out__err">{t('The Python engine could not load. Check your connection and try again.')}</p>}
            {first && !first.runtimeFailed && (
              <>
                {first.stdout && <pre className="pl-out__text">{first.stdout}</pre>}
                {first.timedOut && <p className="pl-out__err">{t('Your program ran for too long and was stopped. Is there a loop that never ends?')}</p>}
                {first.stderr && !first.timedOut && <pre className="pl-out__err">{first.stderr}</pre>}
                {!first.stdout && !first.stderr && !first.timedOut && <p className="muted">{t('Your program finished and sent {n} command(s) to the station.', { n: first.commands })}</p>}
                {first.rejected > 0 && <p className="pl-out__err">{t('{n} command(s) were refused: the station only accepts the commands listed below.', { n: first.rejected })}</p>}
              </>
            )}
            {report && report.staticFailures.map((s) => <p key={s} className="pl-out__err">✗ {t(s)}</p>)}
          </section>

          {hints > 0 && <section className="pcard pcard--pad" aria-label={t('Hints')}><ol style={{ margin: 0, paddingInlineStart: 20 }}>{m.hints.slice(0, hints).map((h) => <li key={h}>{h}</li>)}</ol></section>}

          <section className="pcard pcard--pad" aria-label={t('Station commands')}>
            <h3 style={{ margin: '0 0 8px' }}>{t('Station commands')}</h3>
            <ul className="cv-api">{STATION_API.map((a) => <li key={a.py}><code>{lang === 'python' ? a.py : a.js}</code> {t(a.doc)}</li>)}</ul>
            <ProgressBar small value={(finished / STATION_MISSIONS.length) * 100} label={t('Practice missions finished on this device')} />
          </section>
        </div>
      </div>
    </div>
  )
}

