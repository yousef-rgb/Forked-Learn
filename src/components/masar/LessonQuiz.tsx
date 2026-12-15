import { useMemo, useState } from 'react'
import { ArrowRight, Check, RotateCcw, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { MasarLesson, TrackId } from '../../data/masar'
import { Button, Card } from '../ui'
import { CodeBlock } from '../CodeBlock'
import { RichText, codeLang } from './RichText'
import { lessonRecord, requiredCorrect } from '../../services/masarProgress'
import { useMasar } from '../../store/masar'
import { useGame } from '../../store/game'
import { LESSON_XP, PERFECT_BONUS } from '../../store/engine'
import { useI18n } from '../../i18n'

const shuffled = (n: number) => {
  const a = Array.from({ length: n }, (_, i) => i)
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] }
  return a
}

/**
 * One question at a time with instant feedback; 80 % correct clears the lesson. The result is saved to the account
 * (best score kept, cleared lessons stay cleared). Same pixel styling as the rest of Forked Learn's quizzes.
 */
export function LessonQuiz({ lesson, track, defaultLang, onPassed, nextTo }: { lesson: MasarLesson; track: TrackId; defaultLang: 'python' | 'javascript'; onPassed?: () => void; nextTo?: string }) {
  const { t } = useI18n()
  const { progress, saveResult } = useMasar()
  const { completeMasar } = useGame()
  const count = lesson.quiz.length
  // Every attempt asks the same questions in a fresh random order (and options are shuffled too).
  const [deck, setDeck] = useState<MasarLesson['quiz']>(lesson.quiz)
  const need = requiredCorrect(count)
  const best = lessonRecord(progress, track, lesson.order)
  const [before, setBefore] = useState({ done: false, perfect: false })
  const [phase, setPhase] = useState<'intro' | 'asking' | 'result'>('intro')
  const [index, setIndex] = useState(0)
  const [picked, setPicked] = useState<number | null>(null)
  const [answers, setAnswers] = useState<number[]>([])
  const [orders, setOrders] = useState<number[][]>([])
  const correct = useMemo(() => answers.reduce((n, a, i) => n + (a === deck[i]?.answerIndex ? 1 : 0), 0), [answers, deck])

  const begin = () => { setBefore({ done: !!best?.done, perfect: !!best && best.total > 0 && best.best >= best.total }); const d = shuffled(lesson.quiz.length).map((i) => lesson.quiz[i]); setDeck(d); setOrders(d.map((q) => shuffled(q.options.length))); setAnswers([]); setIndex(0); setPicked(null); setPhase('asking') }
  const choose = (opt: number) => { if (picked !== null) return; setPicked(opt); setAnswers((a) => [...a.slice(0, index), opt]) }
  const advance = () => {
    if (index < count - 1) { setIndex(index + 1); setPicked(null); return }
    const passed = correct >= need
    saveResult(track, lesson.order, correct, count, passed)
    if (passed) { completeMasar(track, lesson.order, correct === count, { title: lesson.title, minutes: lesson.readMinutes }); onPassed?.() }
    setPhase('result')
  }

  if (phase === 'intro') {
    return (
      <Card className="quiz mz-quiz">
        <p>{t('{n} questions. Get {need} right to clear this lesson.', { n: count, need })}</p>
        <p className="row" style={{ flexWrap: 'wrap', gap: 8 }}><span className="chip chip--warn mono">+{LESSON_XP} XP</span><span className="chip chip--soft mono">+{PERFECT_BONUS} XP · {t('for a perfect {n}/{n}', { n: count })}</span></p>
        {best && best.total > 0 && <p className="muted">{t('Best score: {a} of {b}', { a: best.best, b: best.total })}{best.done ? ` · ${t('Lesson cleared')}` : ''}</p>}
        <div className="row"><Button variant="primary" onClick={begin} icon={<ArrowRight size={16} />}>{t('Start the quiz')}</Button></div>
      </Card>
    )
  }

  if (phase === 'result') {
    const passed = correct >= need
    const perfect = correct === count
    // What this attempt added: a first clear pays the lesson XP, a first perfect score pays the bonus.
    const earned = !passed ? 0 : (before.done ? 0 : LESSON_XP) + (perfect && !before.perfect ? PERFECT_BONUS : 0)
    return (
      <Card className="quiz mz-quiz" accent={passed ? 'green' : 'red'}>
        <div className="mz-quiz__result" role="status">
          <span className="mz-quiz__score mono">{correct}/{count}</span>
          <strong>{passed ? t('Lesson cleared') : t('Not quite.')}</strong>
          {earned > 0 && <span className="chip chip--warn mono">+{earned} XP</span>}
          {!passed && <span className="muted">{t('You need {need} of {n} to clear it.', { need, n: count })}</span>}
        </div>
        <details className="mz-quiz__review">
          <summary>{t('Review answers')}</summary>
          <ol>
            {deck.map((q, i) => {
              const ok = answers[i] === q.answerIndex
              return (
                <li key={q.id}>
                  <p><strong><RichText text={q.question} /></strong></p>
                  <p className={`quiz__ex ${ok ? 'ok' : 'bad'}`}>{ok ? t('Correct.') : t('Not quite.')} <RichText text={q.options[q.answerIndex] ?? ''} /></p>
                  <p className="muted"><RichText text={q.explanation} /></p>
                </li>
              )
            })}
          </ol>
        </details>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          {!passed && <Button onClick={begin} icon={<RotateCcw size={16} />}>{t('Retake the quiz')}</Button>}
          {passed && <span className="chip chip--done"><Check size={12} /> {t('Lesson cleared')}</span>}
          {passed && nextTo && <Link to={nextTo} className="btn btn--primary">{t('Next lesson')} <ArrowRight size={16} /></Link>}
        </div>
      </Card>
    )
  }

  const q = deck[index]
  if (!q) return null
  const order = orders[index] ?? q.options.map((_, i) => i)
  const right = picked === q.answerIndex
  return (
    <Card className="quiz mz-quiz">
      <div className="mz-quiz__dots" aria-hidden="true">{deck.map((it, i) => <span key={it.id} className={i < index ? 'is-answered' : i === index ? 'is-current' : ''} />)}</div>
      <p className="mono mz-quiz__count">{t('Question {n} of {total}', { n: index + 1, total: count })}</p>
      <p key={`q-${q.id}`} className="mz-quiz__q"><strong><RichText text={q.question} /></strong></p>
      {q.code && <CodeBlock lang={codeLang(q.lang, defaultLang)} label={q.lang ?? defaultLang} source={q.code} />}
      <div className="quiz__opts" role="group" aria-label={t('Question {n} of {total}', { n: index + 1, total: count })}>
        {order.map((oi) => {
          const text = q.options[oi]
          if (text === undefined) return null
          const isRight = picked !== null && oi === q.answerIndex
          const isWrong = picked === oi && oi !== q.answerIndex
          return (
            <button key={`${q.id}-${oi}`} type="button" dir="auto" className={`qopt ${isRight ? 'right' : isWrong ? 'wrong' : picked === oi ? 'picked' : ''}`} disabled={picked !== null} onClick={() => choose(oi)}>
              <span><RichText text={text} /></span>
              {isRight && <Check size={16} aria-label={t('Correct.')} />}
              {isWrong && <X size={16} aria-hidden="true" />}
            </button>
          )
        })}
      </div>
      {picked !== null && (
        <div role="status" className="mz-quiz__feedback">
          <p className={`quiz__ex ${right ? 'ok' : 'bad'}`}>
            <strong>{right ? t('Correct.') : t('Not quite.')}</strong>{!right && <> {t('Correct answer')}: <RichText text={q.options[q.answerIndex] ?? ''} />.</>} <RichText text={q.explanation} />
          </p>
          <div className="row"><Button variant="primary" onClick={advance} icon={<ArrowRight size={16} />}>{index + 1 < count ? t('Next question') : t('See your result')}</Button></div>
        </div>
      )}
    </Card>
  )
}
