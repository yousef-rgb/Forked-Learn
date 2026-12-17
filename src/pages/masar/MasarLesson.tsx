import { useEffect, useMemo, useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { AlertTriangle, ArrowLeft, ArrowRight, Bookmark, BookmarkCheck, Check, ChevronLeft, ChevronRight, Info, Lightbulb, Timer } from 'lucide-react'
import { getVideo, trackById, type MasarLesson as Lesson, type MasarTrack } from '../../data/masar'
import { Button, Card, EmptyState, Modal, PixelIcon, ProgressBar, useMedia } from '../../components/ui'
import { useCelebration } from '../../components/Celebration'
import { useCertificates } from '../../store/certificates'
import { CodeBlock } from '../../components/CodeBlock'
import { RichText, codeLang } from '../../components/masar/RichText'
import { LessonVideo } from '../../components/masar/LessonVideo'
import { LessonQuiz } from '../../components/masar/LessonQuiz'
import { doneCount, lessonRecord } from '../../services/masarProgress'
import { useMasar } from '../../store/masar'
import { useToast } from '../../store/toast'
import { useGame } from '../../store/game'
import { LESSON_XP, PERFECT_BONUS, masarLessonId } from '../../store/engine'
import { PracticeCard } from '../../components/PracticeCard'
import { useI18n } from '../../i18n'
import { LessonsSkeleton, MasarGate } from './MasarGate'
import { useTrackLessons } from './useTrack'

/** Left rail: every lesson of the track, with a tick for the ones already cleared. */
function Sidebar({ track, lessons, current, onNavigate }: { track: MasarTrack; lessons: Lesson[]; current: number; onNavigate?: () => void }) {
  const { t, lang } = useI18n()
  const { progress } = useMasar()
  return (
    <nav className="lside" aria-label={t('Course lessons')}>
      <Link to={`/app/masar/${track.id}`} className="lside__back" onClick={onNavigate}><ArrowLeft size={14} /> {track.name[lang]}</Link>
      <div className="lside__group">
        <div className="lside__q"><span className="mono">{t('Masar Neonz')}</span></div>
        <ul>
          {lessons.map((l) => {
            const done = !!lessonRecord(progress, track.id, l.order)?.done
            return (
              <li key={l.order}>
                <Link to={`/app/masar/${track.id}/${l.order}`} onClick={onNavigate} className={`lside__l ${l.order === current ? 'is-active' : ''}`} aria-current={l.order === current ? 'page' : undefined}>
                  <span className={`qd__dot ${done ? 'ok' : ''}`}>{done && <Check size={12} strokeWidth={4} />}</span>{l.title}
                </Link>
              </li>
            )
          })}
        </ul>
      </div>
    </nav>
  )
}

const TIP_ICON = { tip: Lightbulb, warning: AlertTriangle, note: Info } as const

function LessonPage() {
  const { t, lang } = useI18n()
  const { track: trackId, order: rawOrder } = useParams()
  const nav = useNavigate()
  const { toast } = useToast()
  const { progress } = useMasar()
  // The right rail needs room: below 1440px it moves under the lesson so the text column never gets narrow.
  const wide = useMedia('(min-width: 1440px)')
  const mid = useMedia('(min-width: 900px)')
  const [navOpen, setNavOpen] = useState(false)
  const [active, setActive] = useState('')
  const [finished, setFinished] = useState(false)
  const { state: game, toggleBookmark, setNote } = useGame()
  const [study, setStudy] = useState(false)
  const [seconds, setSeconds] = useState(0)
  useEffect(() => { if (!study) return; const iv = window.setInterval(() => setSeconds((x) => x + 1), 1000); return () => window.clearInterval(iv) }, [study])
  const { celebrate } = useCelebration()
  const { certs } = useCertificates()
  const track = trackById(trackId)
  const { lessons, failed, retry } = useTrackLessons(track?.id)
  const order = Number(rawOrder)
  const lesson = lessons?.find((l) => l.order === order) ?? null

  const toc = useMemo(() => lesson ? [
    { id: 'mz-objectives', t: t('What you’ll learn') },
    { id: 'mz-watch', t: t('Watch the lesson') },
    ...lesson.sections.map((s, i) => ({ id: `mz-s-${i}`, t: s.heading })),
    { id: 'mz-takeaways', t: t('Key takeaways') },
    { id: 'mz-quiz', t: t('Check yourself') },
  ] : [], [lesson, t])

  if (!track) return <Navigate to="/app/masar" replace />
  if (failed) return <div className="page"><p className="muted">{t('We couldn’t connect right now. Please check your internet connection and try again.')}</p><div><Button variant="primary" onClick={retry}>{t('Try again')}</Button></div></div>
  if (!lessons) return <LessonsSkeleton />
  if (!lesson) return <div className="page"><EmptyState icon="flag" title={t('Lesson not found')} text={t('That lesson does not exist.')} action={<Button variant="primary" onClick={() => nav(`/app/masar/${track.id}`)}>{t('Back to the course')}</Button>} /></div>

  const idx = lessons.findIndex((l) => l.order === lesson.order)
  const prev = lessons[idx - 1]
  const next = lessons[idx + 1]
  const rec = lessonRecord(progress, track.id, lesson.order)
  const done = !!rec?.done
  const trackDone = doneCount(progress, track.id)
  const lid = masarLessonId(track.id, lesson.order)
  const bookmarked = game.bookmarks.includes(lid)
  const fmt = (x: number) => `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`
  const video = getVideo(track.id, lang, lesson.order)
  const defaultLang = track.id === 'js' ? 'javascript' : 'python'
  const scrollTo = (id: string) => { setActive(id); document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }

  const Rail = (
    <aside className="lrail" aria-label={t('Lesson tools')}>
      <Card className="lrail__card"><h4>{t('On this page')}</h4><ul className="toc">{toc.map((x) => <li key={x.id}><button className={active === x.id ? 'is-active' : ''} onClick={() => scrollTo(x.id)}>{x.t}</button></li>)}</ul></Card>
      <Card className="lrail__card"><h4>{t('Notes')}</h4><label className="sr-only" htmlFor="mz-note">{t('Notes for this lesson')}</label><textarea id="mz-note" className="input" placeholder={t('Write what you want to remember…')} value={game.notes[lid] ?? ''} onChange={(e) => setNote(lid, e.target.value)} /><span className="field-hint">{t('Saved automatically in this browser.')}</span></Card>
      <Card className="lrail__card"><h4>{t('Your progress')}</h4><ProgressBar value={(trackDone / lessons.length) * 100} label={track.name[lang]} /><span className="muted" style={{ fontSize: '0.82rem' }}>{trackDone}/{lessons.length} {t('lessons')}</span></Card>
    </aside>
  )

  return (
    <div className={`lesson mz-lesson-page ${study ? 'lesson--study' : ''}`}>
      {mid && !study && <div className="lesson__left"><Sidebar track={track} lessons={lessons} current={lesson.order} /></div>}
      <article className="lesson__main">
        <div className="lbar">
          {!mid && <Button size="sm" onClick={() => setNavOpen(true)}>{t('Lessons')}</Button>}
          <div className="lbar__crumb mono"><Link to="/app/masar">{t('Masar Neonz')}</Link> / <Link to={`/app/masar/${track.id}`}>{track.name[lang]}</Link></div>
          <div className="lbar__tools">
            {study && <span className="chip chip--blue mono"><Timer size={12} /> {fmt(seconds)}</span>}
            <button className={`icon-btn ${bookmarked ? 'is-on' : ''}`} style={{ width: 40, height: 40 }} onClick={() => { toggleBookmark(lid); toast({ kind: 'info', title: bookmarked ? t('Bookmark removed') : t('Lesson bookmarked') }) }} aria-pressed={bookmarked} aria-label={bookmarked ? t('Remove bookmark') : t('Bookmark this lesson')}>{bookmarked ? <BookmarkCheck size={18} /> : <Bookmark size={18} />}</button>
            <Button size="sm" onClick={() => { if (study) toast({ kind: 'success', title: t('Study session ended'), body: t('You focused for {time}.', { time: fmt(seconds) }) }); else setSeconds(0); setStudy((x) => !x) }}>{study ? t('Exit study mode') : t('Study mode')}</Button>
          </div>
        </div>

        <div className="lcontent">
          <header>
            <div className="row" style={{ flexWrap: 'wrap' }}>
              <span className="chip chip--blue">{t('Lesson')} {lesson.order} / {lessons.length}</span>
              <span className="chip chip--soft">{lesson.readMinutes} {t('min read')}</span>
              <span className="chip chip--warn mono">+{LESSON_XP} XP</span>
              <span className="chip chip--soft mono">+{PERFECT_BONUS} XP {t('bonus')}</span>
              {done && <span className="chip chip--done"><Check size={12} /> {t('Lesson cleared')}</span>}
            </div>
            <h1 className="ltitle">{lesson.title}</h1>
            <p className="lead">{lesson.summary}</p>
          </header>

          <section id="mz-objectives">
            <h2 className="lh">{t('What you’ll learn')}</h2>
            <ul className="ticks mz-ticks">{lesson.objectives.map((o, i) => <li key={i}><Check size={14} strokeWidth={4} /><span><RichText text={o} /></span></li>)}</ul>
          </section>

          <section id="mz-watch">
            <h2 className="lh">{t('Watch the lesson')}</h2>
            <LessonVideo key={video?.videoId ?? `none-${lang}`} video={video} />
          </section>

          {lesson.sections.map((s, i) => {
            const Icon = s.tip ? TIP_ICON[s.tip.kind] ?? Info : Info
            return (
              <section key={i} id={`mz-s-${i}`}>
                <h2 className="lh">{s.heading}</h2>
                {s.body.split(/\n\n+/).map((p, pi) => <p key={pi} className="lp"><RichText text={p} /></p>)}
                {s.code && (
                  <div className="mz-code-stack">
                    <CodeBlock lang={codeLang(s.code.lang, defaultLang)} label={s.code.lang} source={s.code.code} />
                    {s.code.output && <CodeBlock lang="text" label={t('Output')} source={s.code.output} />}
                  </div>
                )}
                {s.tip && (
                  <Card accent={s.tip.kind === 'warning' ? 'red' : s.tip.kind === 'tip' ? 'green' : 'yellow'} className="mz-tip">
                    <Icon size={20} aria-hidden="true" />
                    <div><strong>{s.tip.kind === 'warning' ? t('Watch out') : s.tip.kind === 'tip' ? t('Pro tip') : t('Note')}</strong><p><RichText text={s.tip.text} /></p></div>
                  </Card>
                )}
              </section>
            )
          })}

          <section id="mz-takeaways">
            <h2 className="lh">{t('Key takeaways')}</h2>
            <ul className="ticks mz-ticks">{lesson.takeaways.map((o, i) => <li key={i}><Check size={14} strokeWidth={4} /><span><RichText text={o} /></span></li>)}</ul>
          </section>

          <section id="mz-quiz">
            <h2 className="lh">{t('Check yourself')}</h2>
            {/* keyed by language: the Python quizzes differ between Arabic and English, so a language switch restarts the quiz */}
            <LessonQuiz key={`${lang}-${lesson.order}`} nextTo={next ? `/app/masar/${track.id}/${next.order}` : undefined} lesson={lesson} track={track.id} defaultLang={defaultLang}
              onPassed={() => {
                // This pass finishes the whole course when it is the last lesson that was still open.
                if (!done && trackDone + 1 >= lessons.length) { setFinished(true); celebrate('course'); return }
                toast({ kind: 'success', title: t('Lesson cleared'), body: next ? t('Next up: {title}', { title: next.title }) : t('You’ve finished this path. Revisit any lesson to review.') })
              }} />
          </section>

          <PracticeCard track={track.id} order={lesson.order} />

          <nav className="lnav" aria-label={t('Lesson navigation')}>
            {prev ? <Button onClick={() => nav(`/app/masar/${track.id}/${prev.order}`)} icon={<ChevronLeft size={16} />}>{t('Previous')}</Button> : <span />}
            {next
              ? <Button variant={done ? 'primary' : 'default'} onClick={() => nav(`/app/masar/${track.id}/${next.order}`)}>{t('Next lesson')} <ChevronRight size={16} /></Button>
              : <Button variant="primary" onClick={() => nav(`/app/masar/${track.id}`)}>{t('Back to the course')} <ArrowRight size={16} /></Button>}
          </nav>
        </div>
      </article>
      {wide && !study && <div className="lesson__right">{Rail}</div>}
      {!wide && !study && <div className="lesson__below">{Rail}</div>}

      <Modal open={finished} onClose={() => setFinished(false)} label={t('Course complete')}>
        <div className="cert-done">
          <PixelIcon name="trophy" size={96} className="cert-done__icon" />
          <span className="chip chip--done">{t('Course complete')}</span>
          <h2 className="reward__title">{t('You finished {course}!', { course: track.name[lang] })}</h2>
          <p className="lead">{certs[track.id] ? t('Your certificate is already issued. You can view it any time.') : t('Your certificate is ready. Claim it now: it carries your name and today’s date.')}</p>
          <div className="row" style={{ justifyContent: 'center', flexWrap: 'wrap' }}>
            <Button variant="ghost" onClick={() => setFinished(false)}>{t('Later')}</Button>
            <Button variant="primary" onClick={() => { setFinished(false); nav(`/app/masar/${track.id}/certificate`) }}>{certs[track.id] ? t('View certificate') : t('Claim certificate')}</Button>
          </div>
        </div>
      </Modal>

      {!mid && (
        <Modal open={navOpen} onClose={() => setNavOpen(false)} title={t('Lessons')} wide><div className="sheet"><Sidebar track={track} lessons={lessons} current={lesson.order} onNavigate={() => setNavOpen(false)} /></div></Modal>
      )}
    </div>
  )
}

export default function MasarLessonPage() { return <MasarGate><LessonPage /></MasarGate> }
