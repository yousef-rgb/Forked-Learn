import { Link, Navigate, useParams } from 'react-router-dom'
import { Award, Clock, Lock, Zap } from 'lucide-react'
import { trackById } from '../../data/masar'
import { Button, ButtonLink, Card, PixelIcon, Ring } from '../../components/ui'
import { doneCount } from '../../services/masarProgress'
import { useMasar } from '../../store/masar'
import { useGame } from '../../store/game'
import { pathXp } from '../../store/engine'
import { WORLD_OF_PATH, nextStep, pathProgress } from '../../store/path'
import { QuestMapLink, StepButton, useStep } from '../../components/PathSteps'
import { PathChapters, PathRoadmap, PathSide } from '../../components/masar/PathCurriculum'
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
  const { state } = useGame()
  const { lessons, failed, retry } = useTrackLessons(track?.id)
  const step = track ? nextStep(state, track.id) : null
  const info = useStep(step)
  if (!track) return <Navigate to="/app/masar" replace />
  if (failed) return <div className="page"><p className="muted">{t('We couldn’t connect right now. Please check your internet connection and try again.')}</p><div><Button variant="primary" onClick={retry}>{t('Try again')}</Button></div></div>
  if (!lessons) return <LessonsSkeleton />

  const done = doneCount(progress, track.id)
  const minutes = lessons.reduce((n, l) => n + l.readMinutes, 0)
  const all = pathProgress(state, track.id)
  const summaries = Object.fromEntries(lessons.map((l) => [l.order, { summary: l.summary, minutes: l.readMinutes }]))
  return (
    <div className="page">
      <header className="course-hero">
        <PixelIcon name={track.icon} size={80} />
        <div>
          <span className="eyebrow mono"><Link to="/app/masar">{t('Masar Neonz')}</Link> / {t('Course')}</span>
          <h1 className="page__title">{track.name[lang]}</h1>
          <p className="lead">{track.description[lang]}</p>
          <div className="row" style={{ flexWrap: 'wrap', marginTop: 12 }}>
            <span className="chip chip--soft">{all.total} {t('lessons')}</span>
            <span className="chip chip--warn mono"><Zap size={12} aria-hidden="true" /> {pathXp(state, track.id)} XP</span>
            <span className="chip chip--soft"><Clock size={12} /> ~{minutes} {t('min read')}</span>
          </div>
        </div>
        <Card className="course-hero__prog">
          <Ring value={all.pct} />
          <div><strong>{t('Your progress')}</strong><span className="muted">{all.done} / {all.total} {t('lessons')}</span><span className="muted" style={{ fontSize: '0.8rem' }}>{t('Videos')} {all.videos.done}/{all.videos.total} · {t('Levels')} {all.levels.done}/{all.levels.total}</span></div>
          {step && info ? <><span className="muted">{t('Next')}: {info.title}</span><StepButton step={step} label={all.done === 0 ? t('Start learning') : t('Continue learning')} /></> : <span className="chip chip--done">{t('Path complete')}</span>}
          <QuestMapLink hash={WORLD_OF_PATH[track.id]} />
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
              <span className="muted">{cert ? t('Issued on your account. View, download or print it any time.') : complete ? t('Claim it now: it is created from your account details.') : t('Clear all {n} video lessons to unlock your certificate.', { n: lessons.length })}</span>
            </div>
            {complete || cert
              ? <ButtonLink to={`/app/masar/${track.id}/certificate`} variant="primary" icon={<Award size={16} />}>{cert ? t('View certificate') : t('Claim certificate')}</ButtonLink>
              : <span className="chip chip--locked"><Lock size={12} /> {done}/{lessons.length}</span>}
          </Card>
        )
      })()}

      <div className="course-grid">
      <div className="course-main">
      <h2 className="h-sm">{t('Your path, chapter by chapter')} <span className="muted mono" style={{ fontSize: '0.8rem' }}>{t('Watch, then practise')}</span></h2>
      <PathChapters course={track.id} summaries={summaries} />

      <h2 className="h-sm">{t('Full topic roadmap')}</h2>
      <PathRoadmap course={track.id} />
      </div>
      <aside className="course-side"><PathSide course={track.id} /></aside>
      </div>
    </div>
  )
}

export default function MasarTrack() { return <MasarGate><TrackPage /></MasarGate> }
