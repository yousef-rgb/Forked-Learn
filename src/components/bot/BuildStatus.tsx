import { useMemo } from 'react'
import { Play, Square } from 'lucide-react'
import { useI18n } from '../../i18n'
import { BUILD_LIMITS, reasonMessage, summarizeProject } from '../../utils/autoContinue'
import type { Project } from '../../utils/project'
import { useProjects } from './projectContext'

/**
 * Progress of one project: "12 / 30 files" with a bar, "Round 2 of 8", a Stop button while the auto-continue loop runs, and a clear final
 * state (complete / stopped by you / paused (stalled) / couldn't finish / paused at the round limit / incomplete after a reload).
 * Everything is derived from the merged project and the loop's BuildView, so a reload (no BuildView) still shows the right numbers.
 */
type Phase = 'writing' | 'running' | 'waiting' | 'complete' | 'stopped' | 'stalled' | 'failed' | 'limit' | 'incomplete'
const FRIENDLY_FALLBACK = 'The assistant is having a little trouble right now. Please try again in a moment.'

export function BuildStatus({ project, msgId, live, compact = false }: { project: Project; msgId: string; live: boolean; compact?: boolean }) {
  const { t } = useI18n()
  const ctx = useProjects()
  const build = ctx?.build?.(msgId)
  const running = !!build && build.phase !== 'done'
  const sum = useMemo(() => summarizeProject(project, live, build?.missing), [project, live, build?.missing])
  if (!(project.plan.length > 0 || build) || sum.total === 0) return null

  const complete = sum.missing.length === 0 && !live && !running
  const phase: Phase = running ? (build.phase === 'running' ? 'running' : 'waiting')
    : live ? 'writing'
      : complete ? 'complete'
        : build?.outcome && build.outcome !== 'complete' ? build.outcome
          : 'incomplete'
  const pct = Math.round((sum.done / sum.total) * 100)
  const x = sum.done, y = sum.total
  const rounds = build && build.round > 0 ? build : undefined
  const reason = build?.reason && build.reason !== 'stall' ? reasonMessage(build.reason) : ''

  let line = ''
  switch (phase) {
    case 'running': line = build?.retry ? t('Connection problem. Trying again ({a} of {b})…', { a: build.retry.attempt, b: build.retry.of }) : t('Writing the next files…'); break
    case 'waiting': line = build?.retry ? t('Connection problem. Trying again ({a} of {b})…', { a: build.retry.attempt, b: build.retry.of }) : t('The next round starts in a moment…'); break
    case 'complete': line = build && build.round > 1 ? t('All {n} files are ready in {r} rounds.', { n: x, r: build.round }) : t('All {n} files are ready.', { n: x }); break
    case 'stopped': line = t('Stopped. {x} of {y} files are ready.', { x, y }); break
    case 'stalled': line = t('Paused: no new files in the last {n} rounds.', { n: BUILD_LIMITS.maxStalls }); break
    case 'limit': line = t('Paused after {n} rounds. {x} of {y} files are ready.', { n: build?.maxRounds ?? BUILD_LIMITS.maxRounds, x, y }); break
    case 'failed': line = t('Couldn’t finish: {reason}', { reason: t(reasonMessage(build?.reason) || FRIENDLY_FALLBACK) }); break
    case 'incomplete': line = t('{x} of {y} files are ready; {m} still missing.', { x, y, m: sum.missing.length }); break
    default: break
  }
  const canContinue = (phase === 'stopped' || phase === 'stalled' || phase === 'failed' || phase === 'limit' || phase === 'incomplete') && !!ctx?.onContinue
  const canStop = (phase === 'running' || phase === 'waiting') && !!ctx?.onStopBuild
  const parts: [string, number][] = [['Done', sum.done], ['Writing', sum.writing], ['Planned', sum.planned], ['Cut off', sum.cut]]

  return (
    <div className={`pj-build pj-build--${phase} ${compact ? 'pj-build--compact' : ''}`}>
      <div className="pj-build__row">
        <span className="pj-build__n"><span dir="ltr">{x} / {y}</span> {t('files')}</span>
        {rounds && <span className="pj-build__round">{t('Round {n} of {max}', { n: Math.min(rounds.round, rounds.maxRounds), max: rounds.maxRounds })}</span>}
        <span className="pj-build__spacer" />
        {canStop && <button type="button" className="btn btn--sm btn--ink pj-build__btn" onClick={ctx?.onStopBuild}><Square size={12} fill="currentColor" aria-hidden="true" /> {t('Stop')}</button>}
        {canContinue && <button type="button" className="btn btn--sm btn--primary pj-build__btn" onClick={() => ctx?.onContinue?.(project.name, msgId)}><Play size={12} fill="currentColor" aria-hidden="true" /> {t('Continue building')}</button>}
      </div>
      <span className="pj-build__bar" role="progressbar" aria-label={t('Project progress')} aria-valuemin={0} aria-valuemax={y} aria-valuenow={x} aria-valuetext={t('{x} of {y} files', { x, y })}><i style={{ width: `${pct}%` }} /></span>
      {line && <p className="pj-build__line" role="status" dir="auto">{line}{reason && phase !== 'failed' && <> <span className="pj-build__why">{t(reason)}</span></>}</p>}
      {!compact && (
        <ul className="pj-build__counts" aria-label={t('Files by state')}>
          {parts.filter(([k, n]) => n > 0 || k === 'Done').map(([k, n]) => <li key={k} className={`pj-count pj-count--${k === 'Cut off' ? 'cut' : k.toLowerCase()}`}><span dir="ltr">{n}</span> {t(k)}</li>)}
        </ul>
      )}
    </div>
  )
}
