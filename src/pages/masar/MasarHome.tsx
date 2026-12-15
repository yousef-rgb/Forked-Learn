import { Link } from 'react-router-dom'
import { ArrowRight, Play, Zap } from 'lucide-react'
import { TOTAL_LESSONS, TRACKS } from '../../data/masar'
import { Card, CountUp, PixelIcon, ProgressBar, Ring } from '../../components/ui'
import { Character } from '../../components/Character'
import { doneCount, nextOrder } from '../../services/masarProgress'
import { courseProgress, dailyProgress, pathXp } from '../../store/engine'
import { useGame } from '../../store/game'
import { useMasar } from '../../store/masar'
import { useI18n } from '../../i18n'
import { MasarGate } from './MasarGate'

function Home() {
  const { t, lang } = useI18n()
  const { progress } = useMasar()
  const { state, xp, level } = useGame()
  const daily = dailyProgress(state)
  // One path = its video lessons + its quest lessons, so progress is the sum of both.
  const rows = TRACKS.map((tr) => {
    const quests = courseProgress(state, tr.id)
    const videos = doneCount(progress, tr.id)
    return { tr, done: videos + quests.done, total: tr.lessons + quests.total, xp: pathXp(state, tr.id) }
  })
  const resumeTrack = TRACKS.find((tr) => nextOrder(progress, tr.id, tr.lessons) !== null)
  const resume = resumeTrack ? { tr: resumeTrack, order: nextOrder(progress, resumeTrack.id, resumeTrack.lessons) as number } : null
  const done = rows.reduce((n, r) => n + r.done, 0)
  const total = rows.reduce((n, r) => n + r.total, 0)
  const pct = total ? Math.round((done / total) * 100) : 0
  return (
    <div className="page">
      <header className="page__head">
        <div>
          <p className="muted">{t('Learn at your own pace')}</p>
          <h1 className="page__title">{t('Masar Neonz')}</h1>
        </div>
        <Card pad={false} className="head-rank"><Character stage={level.level - 1} size={44} label /><div><strong>{t(level.rank)}</strong><span className="muted mono" style={{ fontSize: '0.78rem' }}>{t('Level')} {level.level} · {xp.toLocaleString()} XP</span></div></Card>
      </header>

      <Card tint className="mz-hero">
        <PixelIcon name="masar" size={96} className="mz-neon" />
        <div>
          <span className="eyebrow mono">{t('Videos, quests and XP in one path.')}</span>
          <p className="lead">{t('Learn programming and computer science in Arabic or English, one lesson at a time.')}</p>
          <p className="muted mz-hero__note">{t('Every path mixes video lessons with quests and practice. Each lesson you clear earns XP and moves your rank forward.')}</p>
        </div>
        <div className="mz-hero__ring"><Ring value={pct} size={92} stroke={10} /></div>
      </Card>

      {resume && (
        <Card accent={resume.tr.accent} className="tool">
          <PixelIcon name={resume.tr.icon} size={44} />
          <div><span className="eyebrow">{t('Pick up where you left off')}</span><h3>{resume.tr.name[lang]} · {t('Lesson')} {resume.order}</h3></div>
          <Link to={`/app/masar/${resume.tr.id}/${resume.order}`} className="btn btn--primary btn--sm"><Play size={16} /> {done ? t('Continue learning') : t('Start learning')}</Link>
        </Card>
      )}

      <div className="grid grid--2 mz-xp-row">
        <Card className="mz-xp">
          <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}><span className="eyebrow">{t('Your XP')}</span><span className="chip chip--blue mono">{t('Level')} {level.level}</span></div>
          <p className="mz-xp__v mono"><CountUp value={xp} /> <span className="muted">XP</span></p>
          <ProgressBar value={level.pct} label={t('Progress to the next rank')} />
          <span className="muted" style={{ fontSize: '0.85rem' }}>{level.nextRank ? t('{n} XP to {rank}', { n: level.toNext, rank: t(level.nextRank) }) : t('Top rank reached')}</span>
          <ul className="mz-xp__rules" aria-label={t('How XP works')}>
            <li><b className="mono">+40</b> {t('per cleared lesson')}</li>
            <li><b className="mono">+15</b> {t('for a perfect 10/10 quiz')}</li>
            <li><b className="mono">+150</b> {t('for finishing a whole path')}</li>
          </ul>
        </Card>
        <Card className="dash-daily">
          <div className="row" style={{ justifyContent: 'space-between' }}><span className="eyebrow">{t('Daily quest')}</span><span className="chip chip--warn">{t('+25 XP')}</span></div>
          <h3>{t(daily.def.title)}</h3>
          <p className="muted">{t(daily.def.text)}</p>
          <ProgressBar value={daily.pct} label={t('Daily quest progress')} />
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <span className="mono" style={{ fontSize: '0.82rem' }}>{Math.min(daily.value, daily.def.target)}/{daily.def.target}</span>
            {daily.claimed ? <span className="chip chip--done">{t('Claimed')}</span> : <span className="chip chip--soft">{t('Keep going')}</span>}
          </div>
        </Card>
      </div>

      <h2 className="h-sm mz-h">{t('Choose your path')}</h2>
      <div className="grid grid--3 mz-paths">
        {rows.map(({ tr, done: d, total: tot, xp: pxp }) => (
          <Card key={tr.id} accent={tr.accent} hover className="path">
            <PixelIcon name={tr.icon} size={60} />
            <h3>{tr.name[lang]}</h3>
            <p className="muted">{tr.description[lang]}</p>
            <ProgressBar value={tot ? (d / tot) * 100 : 0} label={tr.name[lang]} />
            <div className="row" style={{ flexWrap: 'wrap' }}>
              <span className="chip chip--soft">{d}/{tot} {t('lessons')}</span>
              <span className="chip chip--warn mono"><Zap size={11} aria-hidden="true" /> {pxp} XP</span>
            </div>
            <Link to={`/app/masar/${tr.id}`} className="path__go">{d ? t('Open course') : t('View course')} <ArrowRight size={16} /></Link>
          </Card>
        ))}
      </div>
      <p className="muted mono" style={{ fontSize: '0.8rem' }}>{done}/{total} {t('lessons')} · {TOTAL_LESSONS} {t('video lessons')}</p>
    </div>
  )
}

export default function MasarHome() { return <MasarGate><Home /></MasarGate> }
