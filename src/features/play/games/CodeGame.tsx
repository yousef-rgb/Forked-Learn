import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Check, Play, RefreshCw, RotateCcw, Square } from 'lucide-react'
import { useI18n } from '../../../i18n'
import { Button } from '../../../components/ui'
import { useAuth } from '../../../store/auth'
import type { GameId } from '../config'
import { errorLine, type Verdict } from '../engine/validate'
import { checkLevel, sampleRun } from '../runtime/check'
import { PlayRunner, type RuntimeStatus } from '../runtime/runner'
import { clearDraft, hideTips, loadDraft, saveDraft, tipsHidden } from '../services/drafts'
import { usePlay } from '../store/PlayProvider'
import { useLevelSession } from '../hooks/useLevelSession'
import { LevelShell } from '../components/LevelShell'
import { PlayEditor } from '../components/PlayEditor'
import { EditorFrame } from '../components/EditorFrame'
import { Investigation } from '../components/Investigation'
import { SystemPanel, type CaseState } from '../components/SystemPanel'
import { VictoryPanel } from '../components/VictoryPanel'
import { GAMES, codeLevels } from './registry'

interface Out { stdout: string; stderr: string; timedOut: boolean; runtimeFailed: boolean }

export default function CodeGame({ game, levelNo }: { game: Extract<GameId, 'code-breaker' | 'bug-hunter'>; levelNo: number }) {
  const { t } = useI18n()
  const nav = useNavigate()
  const { userId } = useAuth()
  const { summary } = usePlay()
  const meta = GAMES[game]
  const levels = codeLevels(game)
  const level = levels[levelNo - 1]
  const session = useLevelSession(game, levelNo)
  const cleared = summary.progress.some((p) => p.game === game && p.level === levelNo)
  const bug = game === 'bug-hunter'

  const [code, setCode] = useState<string>(() => { const d = userId ? loadDraft(userId, game, levelNo) : null; return typeof d === 'string' && d.length <= 20_000 ? d : level.starter })
  const [out, setOut] = useState<Out | null>(null)
  const [verdict, setVerdict] = useState<Verdict | null>(null)
  const [busy, setBusy] = useState<'run' | 'check' | null>(null)
  const [status, setStatus] = useState<RuntimeStatus>('idle')
  const [paused, setPaused] = useState(false)
  const [hidden, setHidden] = useState(() => (userId ? tipsHidden(userId, game) : false))
  const [errLine, setErrLine] = useState<number | null>(null)
  const [ran, setRan] = useState(false)
  const [picked, setPicked] = useState<string | null>(null) // Bug Hunter: the player's hypothesis about the kind of bug
  const runner = useRef<PlayRunner | null>(null)
  const won = verdict?.passed === true

  // the sandbox lives exactly as long as this screen; Python is only downloaded when a Python level opens
  useEffect(() => {
    const r = new PlayRunner(setStatus)
    runner.current = r
    if (level.language === 'python') r.warm()
    return () => { r.dispose(); runner.current = null }
  }, [level.language])
  useEffect(() => { if (userId) saveDraft(userId, game, levelNo, code) }, [code, userId, game, levelNo])

  const lines = code.split('\n').length
  const show = (rec: { stdout: string; stderr: string; timedOut: boolean; runtimeFailed?: boolean }) => {
    setOut({ stdout: rec.stdout, stderr: rec.stderr, timedOut: rec.timedOut, runtimeFailed: !!rec.runtimeFailed })
    setErrLine(errorLine(rec.stderr, lines))
  }

  const run = async () => {
    const r = runner.current
    if (!r || busy) return
    setBusy('run'); setVerdict(null); setRan(true)
    const rec = await sampleRun(r.exec, level, code)
    show({ ...rec, timedOut: rec.timedOut || !!rec.overflow })
    setBusy(null)
  }

  const check = async () => {
    const r = runner.current
    if (!r || busy) return
    setBusy('check'); setRan(true)
    const { verdict: v, runs } = await checkLevel(r.exec, level, code)
    setVerdict(v)
    const first = runs.find((x) => !x.ok) ?? runs[0]
    show({ ...first, timedOut: !!first?.timedOut || !!first?.overflow })
    setBusy(null)
    if (v.passed) void session.report(code, null)
    else if (!runs.some((x) => x.runtimeFailed || x.stopped)) session.addMistake() // a runtime that failed to load is not the student's mistake
  }

  const edit = (v: string) => { setCode(v); if (verdict && !verdict.passed) setVerdict(null) }
  const levelsPage = () => nav(`/app/play/${game}`)
  const resetCode = () => { if (code === level.starter || window.confirm(t('Reset the code to the starting version? Your changes will be lost.'))) { setCode(level.starter); setOut(null); setVerdict(null); setErrLine(null) } }
  const sample = level.cases[0].stdin?.join(' / ')

  return (
    <LevelShell
      meta={meta} levelNo={levelNo} title={level.title} topic={level.topic} goal={level.task} intro={level.story}
      hints={level.hints} hintsUsed={session.hints} onHint={session.addHint} cleared={cleared} tipsHidden={hidden}
      onToggleTips={(h) => { setHidden(h); if (userId) hideTips(userId, game, h) }}
      paused={paused} onPause={() => setPaused(true)} onResume={() => setPaused(false)} onRestart={() => { setCode(level.starter); setOut(null); setVerdict(null); setErrLine(null); setRan(false); setPicked(null); if (userId) clearDraft(userId, game, levelNo) }} onLevels={levelsPage}
    >
      <div className="pl-code">
        <div className="pl-code__main">
          <div className="pl-code__bar">
            <span className="chip chip--soft">{level.language === 'python' ? 'Python' : 'JavaScript'}</span>
            {sample && <span className="muted mono">{t('Sample input')}: {sample}</span>}
            {status === 'loading' && <span className="chip chip--warn" role="status">{t('Loading the Python engine (first time only)…')}</span>}
          </div>
          <EditorFrame label={t('Resize the editor')}>
            <PlayEditor value={code} lang={level.language} onChange={edit} onRun={() => void run()} errorLine={bug && picked === null ? null : errLine} label={t('Code editor')} />
          </EditorFrame>
          <p className="muted pl-code__tip">{t('Ctrl/Cmd + Enter runs your code. Press Esc, then Tab, to leave the editor with the keyboard.')}</p>
          <div className="pl-controls">
            <Button onClick={() => void run()} disabled={!!busy} icon={<Play size={16} />}>{busy === 'run' ? t('Running…') : t('Run')}</Button>
            <Button variant="primary" onClick={() => void check()} disabled={!!busy} icon={<Check size={16} />}>{busy === 'check' ? t('Checking…') : bug ? t('Check my fix') : t('Check mission')}</Button>
            {busy && <Button variant="ghost" onClick={() => runner.current?.stop()} icon={<Square size={16} />}>{t('Stop')}</Button>}
            <Button variant="ghost" onClick={resetCode} disabled={!!busy} icon={<RotateCcw size={16} />}>{t('Reset code')}</Button>
          </div>
        </div>

        <div className="pl-code__side">
          <SystemPanel kind={bug ? 'city' : 'station'} t={t} cases={verdict ? verdict.cases.map((c): CaseState => (c.pass ? 'pass' : 'fail')) : level.cases.map((): CaseState => 'idle')} />
          {bug && <Investigation t={t} answer={level.topic} ran={ran} picked={picked} onPick={setPicked} edited={code !== level.starter} tested={verdict !== null} passed={won} />}
          <section className="pl-out pcard pcard--pad" aria-label={t('Output')} aria-live="polite">
            <h3>{t('Output')}</h3>
            {!out && <p className="muted">{t('Press Run to see what your program prints.')}</p>}
            {out?.runtimeFailed && (
              <div className="pl-note pl-note--err" role="alert"><p>{t('The Python engine could not load. Check your connection and try again.')}</p><Button size="sm" onClick={() => runner.current?.warm()} icon={<RefreshCw size={14} />}>{t('Try again')}</Button></div>
            )}
            {out && !out.runtimeFailed && (
              <>
                {out.stdout ? <pre className="pl-out__text">{out.stdout}</pre> : !out.stderr && !out.timedOut && <p className="muted">{t('(nothing printed)')}</p>}
                {out.timedOut && <p className="pl-out__err">{t('Your program ran for too long and was stopped. Is there a loop that never ends?')}</p>}
                {out.stderr && !out.timedOut && <pre className="pl-out__err">{out.stderr}</pre>}
              </>
            )}
          </section>

          {verdict && (
            <section className="pl-tests pcard pcard--pad" aria-label={t('Test results')}>
              <h3>{won ? t('All tests passed') : t('Some tests failed')} <span className="mono">({verdict.cases.filter((c) => c.pass).length}/{verdict.cases.length})</span></h3>
              {verdict.staticFailures.map((m) => <p key={m} className="pl-out__err">✗ {t(m)}</p>)}
              <ul className="pl-tests__list">
                {verdict.cases.map((c, i) => (
                  <li key={i} className={c.pass ? 'is-pass' : 'is-fail'}>
                    <span aria-hidden="true">{c.pass ? '✓' : '✗'}</span>
                    <div>
                      <strong>{c.hidden ? t('Hidden test {n}', { n: i + 1 }) : t('Test {n}', { n: i + 1 })}</strong> {c.pass ? t('passed') : c.timedOut ? t('timed out') : t('failed')}
                      {!c.pass && !c.hidden && (
                        <dl className="pl-tests__diff">
                          {c.stdin.length > 0 && <><dt>{t('Input')}</dt><dd className="mono">{c.stdin.join(' / ')}</dd></>}
                          <dt>{t('Expected')}</dt><dd className="mono pl-pre">{c.expected || t('(nothing)')}</dd>
                          <dt>{t('Your output')}</dt><dd className="mono pl-pre">{c.got || t('(nothing)')}</dd>
                        </dl>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>

      {won && (
        <VictoryPanel
          outcome={session.outcome} submitting={session.submitting} stars={null} explain={level.explain} hasNext={levelNo < levels.length}
          onNext={() => nav(`/app/play/${game}/${levelNo + 1}`)} onReplay={() => { session.restart(); setVerdict(null) }} onLevels={levelsPage}
          onRetrySend={() => void session.report(code, null)}
        />
      )}
    </LevelShell>
  )
}
