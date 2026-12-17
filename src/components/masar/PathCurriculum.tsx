import { Link } from 'react-router-dom'
import { Check, Lock } from 'lucide-react'
import { BUILT_TOPICS, courseById, lessonById, questById, questsOfCourse } from '../../data/curriculum'
import type { CourseId } from '../../types'
import { Card, ProgressBar, StatusChip } from '../ui'
import { isPlayable, lessonDone, questStatus } from '../../store/engine'
import { chapterProgress } from '../../store/path'
import { videosOfQuest } from '../../data/masar/map'
import { VideoRows } from '../PathSteps'
import { useGame } from '../../store/game'
import { useI18n } from '../../i18n'

/**
 * A Masar Neonz path as one journey: each Quest Map chapter lists the video lessons that teach it, then the levels that practise it.
 */
export function PathChapters({ course, summaries }: { course: CourseId; summaries: Record<number, { summary: string; minutes: number }> }) {
  const { t } = useI18n()
  const { state } = useGame()
  const qs = questsOfCourse(course)
  return (
    <div className="curriculum">
      {qs.map((q) => {
        const st = questStatus(state, q); const pr = chapterProgress(state, q)
        const hasVideos = videosOfQuest(q.id).length > 0
        return (
          <Card key={q.id} pad={false} className={`chapter chapter--${st}`}>
            <div className="chapter__head">
              <span className="mono chapter__n">{q.boss ? '★' : String(q.num).padStart(2, '0')}</span>
              <div className="chapter__t"><strong>{t(q.title)}</strong><span className="muted">{t(q.description)}</span></div>
              <StatusChip status={st} />
            </div>
            {st === 'locked' && <p className="muted chapter__soon">{t('Levels unlock after')}: <Link to={`/app/quests?quest=${q.prereqs[0]}`} className="linkbtn">{t(questById(q.prereqs[0])!.title)}</Link></p>}
            {(hasVideos || q.lessonIds.length > 0) && (
              <ul className="chapter__lessons">
                <VideoRows questId={q.id} summaries={summaries} />
                {q.lessonIds.map((lid) => { const l = lessonById(lid)!; const done = lessonDone(state, lid); const ok = isPlayable(st); return (
                  <li key={lid}>
                    <span className={`qd__dot ${done ? 'ok' : ''}`}>{done ? <Check size={12} strokeWidth={4} /> : ok ? null : <Lock size={11} />}</span>
                    {ok ? <Link to={`/app/lesson/${lid}`}>{t(l.title)}</Link> : <span className="muted">{t(l.title)}</span>}
                    <span className="mono muted" style={{ fontSize: '0.75rem' }}>{l.minutes} {t('min')}</span>
                  </li>
                ) })}
              </ul>
            )}
            {q.lessonIds.length === 0 && <p className="muted chapter__soon">{hasVideos ? t('Practice levels are coming. The video lessons are ready now.') : t('Lessons for this chapter are on the roadmap.')}</p>}
            {pr.total > 0 && <div style={{ padding: '0 20px 16px' }}><ProgressBar value={pr.pct} small label={t('Chapter progress')} /></div>}
          </Card>
        )
      })}
    </div>
  )
}

export function PathRoadmap({ course }: { course: CourseId }) {
  const { t } = useI18n()
  const c = courseById(course)
  const built = BUILT_TOPICS[course]
  return (
    <>
      <p className="muted" style={{ marginBottom: 12 }}>{t('Highlighted topics have lessons today. The rest are planned for the course.')}</p>
      <div className="roadmap">{c.roadmap.map((tp, i) => <span key={tp} className={`topic ${built.includes(tp) ? 'topic--on' : ''}`}><span className="mono">{String(i + 1).padStart(2, '0')}</span>{t(tp)}</span>)}</div>
    </>
  )
}

/** Instructor note, objectives, skills and prerequisites of a path. */
export function PathSide({ course }: { course: CourseId }) {
  const { t } = useI18n()
  const c = courseById(course)
  return (
    <>
      <Card className="intro">
        <div className="row"><span className="avatar">Q</span><div><strong>{t(c.instructor.name)}</strong><span className="muted" style={{ display: 'block', fontSize: '0.85rem' }}>{t(c.instructor.role)}</span></div></div>
        <p>{t(c.instructor.intro)}</p>
      </Card>
      <Card><h3>{t('You will learn to')}</h3><ul className="ticks">{c.objectives.map((o) => <li key={o}><Check size={14} strokeWidth={4} />{t(o)}</li>)}</ul></Card>
      <Card><h3>{t('Skills acquired')}</h3><div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>{c.skills.map((s) => <span key={s} className="chip chip--blue">{t(s)}</span>)}</div></Card>
      <Card><h3>{t('Prerequisites')}</h3><ul className="ticks">{c.prerequisites.map((o) => <li key={o}><Check size={14} strokeWidth={4} />{t(o)}</li>)}</ul></Card>
    </>
  )
}
