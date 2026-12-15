import { Link, Navigate, useParams } from 'react-router-dom'
import { Award, Check, Clock, Lock, Play, Zap } from 'lucide-react'
import { getVideo, trackById } from '../../data/masar'
import { Button, ButtonLink, Card, PixelIcon, Ring } from '../../components/ui'
import { doneCount, lessonRecord, nextOrder } from '../../services/masarProgress'
import { useMasar } from '../../store/masar'
import { useGame } from '../../store/game'
import { courseProgress, nextLessonOf, pathXp, questStatus } from '../../store/engine'
import { questsOfCourse } from '../../data/curriculum'
import { PathQuests, PathRoadmap, PathSide } from '../../components/masar/PathCurriculum'
import { useCertificates } from '../../store/certificates'
import { useI18n } from '../../i18n'
import { LessonsSkeleton, MasarGate } from './MasarGate'
import { useTrackLessons } from './useTrack'

function TrackPage() {
  const { t, lang } = useI18n()
  const { track: id } = useParams()
  const track = trackById(id)
  const { progress } = useMasar()
  const { certs } = useCertificates()
  const { state, start } = useGame()
  const { lessons, failed, retry } = useTrackLessons(track?.id)
  if (!track) return <Navigate to="/app/masar" replace />
  if (failed) return <div className="page"><p className="muted">{t('We couldn’t connect right now. Please check your internet connection and try again.')}</p><div><Button variant="primary" onClick={retry}>{t('Try again')}</Button></div></div>
  if (!lessons) return <LessonsSkeleton />

  const done = doneCount(progress, track.id)
  const next = nextOrder(progress, track.id, lessons.length)
  const minutes = lessons.reduce((n, l) => n + l.readMinutes, 0)
  const quests = courseProgress(state, track.id)
  const totalAll = lessons.length + quests.total
  const doneAll = done + quests.done
  const pct = totalAll ? Math.round((doneAll / totalAll) * 100) : 0
  const nextQuest = questsOfCourse(track.id).find((q) => !q.soon && ['in-progress', 'available'].includes(questStatus(state, q)))
  const nextQuestLesson = nextQuest ? nextLessonOf(state, nextQuest) : null
  return (
    <div className="page">
      <header className="course-hero">
        <PixelIcon name={track.icon} size={80} />
        <div>
          <span className="eyebrow mono"><Link to="/app/masar">{t('Masar Neonz')}</Link> / {t('Course')}</span>
          <h1 className="page__title">{track.name[lang]}</h1>
          <p className="lead">{track.description[lang]}</p>
          <div className="row" style={{ flexWrap: 'wrap', marginTop: 12 }}>
            <span className="chip chip--soft">{totalAll} {t('lessons')}</span>
            <span className="chip chip--warn mono"><Zap size={12} aria-hidden="true" /> {pathXp(state, track.id)} XP</span>
            <span className="chip chip--soft"><Clock size={12} /> ~{minutes} {t('min read')}</span>
          </div>
        </div>
        <Card className="course-hero__prog">
          <Ring value={pct} />
          <div><strong>{t('Your progress')}</strong><span className="muted">{doneAll} / {totalAll} {t('lessons')}</span></div>
          {next ? <ButtonLink to={`/app/masar/${track.id}/${next}`} variant="primary" icon={<Play size={16} />}>{done === 0 ? t('Start learning') : t('Continue learning')}</ButtonLink> : <span className="chip chip--done">{t('Video lessons complete')}</span>}
          {nextQuestLesson && <ButtonLink to={`/app/lesson/${nextQuestLesson}`} onClick={() => nextQuest && start(nextQuest.id)} icon={<Play size={16} />}>{quests.done ? t('Continue quests') : t('Start quests')}</ButtonLink>}
        </Card>
      </header>

      {(() => {
        const cert = certs[track.id]
        const complete = done >= lessons.length
        return (
          <Card className={`mz-cert ${complete || cert ? '' : 'is-locked'}`} tint={!cert} accent={cert ? 'green' : undefined}>
            <PixelIcon name="trophy" size={52} />
            <div className="mz-cert__t">
              <strong>{cert ? t('Your certificate is ready') : complete ? t('You earned a certificate!') : t('Course certificate')}</strong>
              <span className="muted">{cert ? t('Issued on your account. View, download or print it any time.') : complete ? t('Claim it now: it is created from your account details.') : t('Clear all {n} lessons to unlock your certificate.', { n: lessons.length })}</span>
            </div>
            {complete || cert
              ? <ButtonLink to={`/app/masar/${track.id}/certificate`} variant="primary" icon={<Award size={16} />}>{cert ? t('View certificate') : t('Claim certificate')}</ButtonLink>
              : <span className="chip chip--locked"><Lock size={12} /> {done}/{lessons.length}</span>}
          </Card>
        )
      })()}

      <div className="course-grid">
      <div className="course-main">
      <h2 className="h-sm">{t('Video lessons')} <span className="muted mono" style={{ fontSize: '0.8rem' }}>+{40} XP / +{15} {t('bonus')}</span></h2>
      <ol className="mz-lessons">
        {lessons.map((l) => {
          const rec = lessonRecord(progress, track.id, l.order)
          const video = getVideo(track.id, lang, l.order)
          return (
            <li key={l.order}>
              <Card hover pad={false} className={`mz-lesson ${rec?.done ? 'is-done' : ''}`}>
                <Link to={`/app/masar/${track.id}/${l.order}`} className="mz-lesson__link">
                  <span className={`mz-lesson__n mono ${rec?.done ? 'ok' : ''}`}>{rec?.done ? <Check size={16} strokeWidth={4} aria-label={t('Lesson cleared')} /> : String(l.order).padStart(2, '0')}</span>
                  <span className="mz-lesson__t"><strong>{l.title}</strong><span className="muted">{l.summary}</span></span>
                  <span className="mz-lesson__m">
                    <span className="chip chip--soft">{l.readMinutes} {t('min read')}</span>
                    {video && <span className="chip chip--soft"><Play size={11} aria-hidden="true" /> {t('Video')}</span>}
                  </span>
                </Link>
              </Card>
            </li>
          )
        })}
      </ol>

      <h2 className="h-sm">{t('Quests and practice')}</h2>
      <PathQuests course={track.id} />

      <h2 className="h-sm">{t('Full topic roadmap')}</h2>
      <PathRoadmap course={track.id} />
      </div>
      <aside className="course-side"><PathSide course={track.id} /></aside>
      </div>
    </div>
  )
}

export default function MasarTrack() { return <MasarGate><TrackPage /></MasarGate> }
