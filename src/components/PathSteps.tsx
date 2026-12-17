import { Link } from 'react-router-dom'
import { ArrowRight, Check, Play } from 'lucide-react'
import { lessonById } from '../data/curriculum'
import { videosOfQuest } from '../data/masar/map'
import { videoDone, type PathStep } from '../store/path'
import { useGame } from '../store/game'
import { useI18n } from '../i18n'
import { ButtonLink, PixelIcon, ProgressBar } from './ui'

/** Where a path step leads and how to name it, so every page words the "next step" the same way. */
export function useStep(step: PathStep | null) {
  const { t, lang } = useI18n()
  const { start } = useGame()
  if (!step) return null
  if (step.kind === 'video') return {
    to: `/app/masar/${step.course}/${step.video.order}`,
    title: step.video.title[lang],
    kind: t('Video lesson'),
    quest: t(step.quest.title),
    begin: () => {},
  }
  return {
    to: `/app/lesson/${step.lessonId}`,
    title: t(lessonById(step.lessonId)!.title),
    kind: t('Practice level'),
    quest: t(step.quest.title),
    begin: () => start(step.quest.id),
  }
}

export function StepButton({ step, label, size }: { step: PathStep; label?: string; size?: 'sm' }) {
  const { t } = useI18n()
  const s = useStep(step)!
  return <ButtonLink to={s.to} onClick={s.begin} variant="primary" size={size} icon={<Play size={16} />}>{label ?? t('Continue learning')}</ButtonLink>
}

/** A banner saying exactly what comes next on a path. */
export function NextStep({ step, progress }: { step: PathStep; progress?: number }) {
  const { t } = useI18n()
  const s = useStep(step)!
  return (
    <div className="nextstep pcard">
      <PixelIcon name={step.quest.icon} size={44} />
      <div className="nextstep__t">
        <span className="eyebrow">{t('Your next step')}</span>
        <strong>{s.title}</strong>
        <span className="muted">{s.kind} · {s.quest}</span>
        {progress !== undefined && <ProgressBar value={progress} small label={t('Your progress')} />}
      </div>
      <StepButton step={step} size="sm" />
    </div>
  )
}

/** The video lessons of a chapter as list rows; used wherever a chapter is shown. */
export function VideoRows({ questId, onNavigate, summaries }: { questId: string; onNavigate?: () => void; summaries?: Record<number, { summary: string; minutes: number }> }) {
  const { t, lang } = useI18n()
  const { state } = useGame()
  return (
    <>
      {videosOfQuest(questId).map((v) => {
        const done = videoDone(state, v)
        const extra = summaries?.[v.order]
        return (
          <li key={`${v.track}-${v.order}`} className="vrow">
            <span className={`qd__dot ${done ? 'ok' : ''}`}>{done ? <Check size={12} strokeWidth={4} aria-label={t('Lesson cleared')} /> : <Play size={10} aria-hidden="true" />}</span>
            <span className="vrow__t">
              <Link to={`/app/masar/${v.track}/${v.order}`} onClick={onNavigate}>{v.title[lang]}</Link>
              {extra && <span className="muted">{extra.summary}</span>}
            </span>
            <span className="chip chip--soft vrow__k">{t('Video')}{extra ? ` · ${extra.minutes} ${t('min')}` : ''}</span>
          </li>
        )
      })}
    </>
  )
}

export function QuestMapLink({ hash }: { hash?: string }) {
  const { t } = useI18n()
  return <Link to={`/app/quests${hash ? `#${hash}` : ''}`} className="linkbtn row">{t('View on the Quest Map')} <ArrowRight size={14} /></Link>
}
