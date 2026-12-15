import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useReducedMotion } from 'framer-motion'
import { FastForward, Play, RefreshCw, Route, Trash2 } from 'lucide-react'
import { useI18n } from '../../../i18n'
import { Button } from '../../../components/ui'
import { useAuth } from '../../../store/auth'
import type { GameId } from '../config'
import { programToCode, type CodeLang } from '../engine/codegen'
import { frameAngles, initialFrame, runProgram, sanitizeProgram, type Cmd, type Outcome, type RunResult, type Zone } from '../engine/grid'
import { clearDraft, hideTips, loadDraft, saveDraft, tipsHidden } from '../services/drafts'
import { usePlay } from '../store/PlayProvider'
import { useLevelSession } from '../hooks/useLevelSession'
import { GridBoard } from '../components/GridBoard'
import '../../../styles/codeverse.css'
import { LevelShell } from '../components/LevelShell'
import { ProgramBuilder } from '../components/ProgramBuilder'
import { VictoryPanel } from '../components/VictoryPanel'
import { GAMES, gridLevels } from './registry'

/** Outcomes that are the player's mistake (a run that failed), as opposed to a program the engine refused to start. */
const COUNTS_AS_MISTAKE: Outcome[] = ['crash', 'lava', 'energy', 'not-at-goal', 'missing-items', 'too-long']

function failText(r: RunResult, mode: 'quest' | 'robot', t: (k: string, v?: Record<string, string | number>) => string): string {
  switch (r.outcome) {
    case 'crash': return mode === 'quest' ? t('The hero bumped into a wall or the edge of the map. Check where you turn.') : t('The robot crashed into an obstacle or drove off the map.')
    case 'lava': return t('The hero stepped into lava! Plan a path around it.')
    case 'energy': return t('The robot ran out of energy. Find a shorter route, avoid wasted Collects, or recharge on a battery.')
    case 'not-at-goal': return mode === 'quest' ? t('The program ended before the hero reached the flag.') : t('The program ended before the robot reached the dock.')
    case 'missing-items': return t('You reached the end but not everything was collected ({got} of {total}).', { got: r.collected, total: r.totalItems })
    case 'too-long': return t('The program ran for too long. Is a loop that never ends?')
    case 'empty': return t('Add some commands first.')
    case 'over-slots': return t('Too many blocks for this level. A loop can make the program shorter.')
    case 'invalid': return t('This program uses something that is not available in this level.')
    default: return ''
  }
}

export default function GridGame({ game, levelNo }: { game: Extract<GameId, 'logic-quest' | 'robot-run'>; levelNo: number }) {
  const { t } = useI18n()
  const nav = useNavigate()
  const { userId } = useAuth()
  const { summary } = usePlay()
  const meta = GAMES[game]
  const mode = meta.mode ?? 'quest'
  const levels = gridLevels(game)
  const level = levels[levelNo - 1]
  const session = useLevelSession(game, levelNo)
  const reduce = useReducedMotion()
  const cleared = summary.progress.some((p) => p.game === game && p.level === levelNo)

  const [program, setProgram] = useState<Cmd[]>(() => (userId ? sanitizeProgram(loadDraft(userId, game, levelNo), level) : []))
  const [zone, setZone] = useState<Zone>([])
  const [run, setRun] = useState<RunResult | null>(null)
  const [idx, setIdx] = useState(0)
  const [phase, setPhase] = useState<'idle' | 'playing' | 'done'>('idle')
  const [fast, setFast] = useState(false)
  const [paused, setPaused] = useState(false)
  const [preview, setPreview] = useState(false)
  const [codeLang, setCodeLang] = useState<CodeLang>('python')
  const [hidden, setHidden] = useState(() => (userId ? tipsHidden(userId, game) : false))
  const handled = useRef<RunResult | null>(null)

  const start = useMemo(() => initialFrame(level, mode), [level, mode])
  const frames = run?.frames ?? [start]
  const angles = useMemo(() => frameAngles(frames), [frames])
  const at = Math.min(idx, frames.length - 1)
  const frame = frames[at]
  // route preview: the engine predicts the current program without playing it; nothing is submitted or counted
  const forecast = useMemo(() => (preview && phase === 'idle' && program.length > 0 ? runProgram(level, mode, program) : null), [preview, phase, program, level, mode])
  const code = useMemo(() => programToCode(program, codeLang, mode), [program, codeLang, mode])

  // keep the work: every edit is saved on this device
  useEffect(() => { if (userId) saveDraft(userId, game, levelNo, program) }, [program, userId, game, levelNo])

  // playback: one engine frame per tick
  const stepMs = reduce ? 90 : fast ? 170 : 360
  useEffect(() => {
    if (phase !== 'playing' || paused) return
    if (at >= frames.length - 1) { setPhase('done'); return }
    const id = window.setTimeout(() => setIdx((i) => i + 1), stepMs)
    return () => window.clearTimeout(id)
  }, [phase, paused, at, frames.length, stepMs])

  // a finished run: count a mistake, or report the win
  useEffect(() => {
    if (phase !== 'done' || !run || handled.current === run) return
    handled.current = run
    if (run.outcome === 'win') void session.report(JSON.stringify(program), run.stars)
    else if (COUNTS_AS_MISTAKE.includes(run.outcome)) session.addMistake()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, run])

  const runIt = () => {
    if (phase === 'playing') return
    const r = runProgram(level, mode, program)
    setRun(r); setIdx(0); setPhase(r.frames.length > 1 ? 'playing' : 'done')
  }
  const resetBoard = () => { setRun(null); setIdx(0); setPhase('idle') }
  const clearAll = () => { setProgram([]); setZone([]); resetBoard() }
  const edit = (p: Cmd[]) => { setProgram(p); if (phase !== 'playing') { setRun(null); setPhase('idle'); setIdx(0) } }
  const levelsPage = () => nav(`/app/play/${game}`)
  const won = phase === 'done' && run?.outcome === 'win'
  const lost = phase === 'done' && run && run.outcome !== 'win'
  const energy = frame.energy
  const label = mode === 'quest' ? t('Game board: the hero is at column {x}, row {y}', { x: frame.x + 1, y: frame.y + 1 }) : t('Game board: the robot is at column {x}, row {y}', { x: frame.x + 1, y: frame.y + 1 })

  return (
    <LevelShell
      meta={meta} levelNo={levelNo} title={level.title} topic={meta.category.split(' · ')[0]} goal={t(level.goal)} intro={level.intro}
      hints={level.hints} hintsUsed={session.hints} onHint={session.addHint} cleared={cleared} tipsHidden={hidden}
      onToggleTips={(h) => { setHidden(h); if (userId) hideTips(userId, game, h) }}
      paused={paused} onPause={() => setPaused(true)} onResume={() => setPaused(false)} onRestart={() => { clearAll(); if (userId) clearDraft(userId, game, levelNo) }} onLevels={levelsPage}
    >
      <div className="pl-play">
        <div className="pl-stage">
          <GridBoard level={level} mode={mode} frame={frame} angle={angles[at] ?? 0} tick={at} label={label} ghost={forecast ? forecast.frames.map((f) => ({ x: f.x, y: f.y })) : null} />
          {energy !== null && (
            <div className="pl-energy" role="img" aria-label={t('Energy {n} of {max}', { n: energy, max: level.energy ?? 0 })}>
              <span className="mono">⚡ {energy}</span>
              <div className="pl-energy__bar"><div style={{ width: `${Math.max(0, Math.min(100, (energy / Math.max(1, (level.energy ?? 1) + (level.batteryGain ?? 0)) ) * 100))}%` }} /></div>
            </div>
          )}
          <div className="pl-controls">
            <Button variant="primary" onClick={runIt} disabled={phase === 'playing' || program.length === 0} icon={<Play size={16} />}>{t('Run')}</Button>
            <Button onClick={resetBoard} disabled={phase === 'idle'} icon={<RefreshCw size={16} />}>{t('Reset')}</Button>
            <Button variant="ghost" onClick={() => setFast((f) => !f)} aria-pressed={fast} icon={<FastForward size={16} />}>{fast ? t('Fast') : t('Normal')}</Button>
            <Button variant="ghost" onClick={() => setPreview((v) => !v)} aria-pressed={preview} icon={<Route size={16} />}>{t('Preview route')}</Button>
            <Button variant="ghost" onClick={clearAll} disabled={phase === 'playing' || program.length === 0} icon={<Trash2 size={16} />}>{t('Clear')}</Button>
          </div>
          {forecast && <p className="muted pl-code__tip" role="status">{forecast.outcome === 'win' ? t('Prediction: this program reaches the goal.') : t('Prediction: this program would not finish the level yet.')}</p>}
          {program.length > 0 && (
            <details className="pl-codeview-wrap">
              <summary>{t('Show my blocks as code')}</summary>
              <div className="cv-seg" role="group" aria-label={t('Language')}>
                <button type="button" aria-pressed={codeLang === 'python'} onClick={() => setCodeLang('python')}>Python</button>
                <button type="button" aria-pressed={codeLang === 'javascript'} onClick={() => setCodeLang('javascript')}>JavaScript</button>
              </div>
              <pre className="pl-codeview" aria-label={t('Your program as code')}>{code}</pre>
              <p className="muted pl-code__tip">{t('This is the same program written as text. The grid still runs your blocks. Try Code Breaker, Bug Hunter and Station Ops to write code that runs for real.')}</p>
            </details>
          )}
          {lost && run && <div className="pl-fail" role="alert"><strong>{t('Not yet.')}</strong> {failText(run, mode, t)} <span className="muted">{t('Edit your program and run it again.')}</span></div>}
        </div>

        <ProgramBuilder level={level} program={program} onChange={edit} zone={zone} onZone={setZone} activePath={phase === 'playing' || phase === 'done' ? frame.path : null} locked={phase === 'playing'} onRun={runIt} />
      </div>

      {won && run && (
        <VictoryPanel
          outcome={session.outcome} submitting={session.submitting} stars={run.stars} explain={level.explain} hasNext={levelNo < levels.length}
          onNext={() => nav(`/app/play/${game}/${levelNo + 1}`)} onReplay={() => { session.restart(); resetBoard() }} onLevels={levelsPage}
          onRetrySend={() => void session.report(JSON.stringify(program), run.stars)}
        />
      )}
    </LevelShell>
  )
}
