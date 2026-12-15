import { Link } from 'react-router-dom'
import { Flame, Play, Trophy } from 'lucide-react'
import { useI18n } from '../../../i18n'
import { ButtonLink, Card, CountUp, PixelIcon, ProgressBar } from '../../../components/ui'
import { useGame } from '../../../store/game'
import { GAME_ORDER, LEVELS_PER_GAME, TOTAL_LEVELS } from '../config'
import { clearedLevels, nextLevel, playStreak } from '../engine/progress'
import { usePlay } from '../store/PlayProvider'
import { AchievementWall } from '../components/AchievementWall'
import { ActivityList } from '../components/ActivityList'
import { DailyCard } from '../components/DailyCard'
import { GameCard } from '../components/GameCard'

export default function PlayHome() {
  const { t } = useI18n()
  const { summary, stats, xp, level } = usePlay()
  const learning = useGame().xp // the learning-side XP, so both numbers sit side by side
  const streak = playStreak(summary.days)
  const unlocked = summary.achievements.length
  // "Continue" goes to the first game that is not finished
  const cont = GAME_ORDER.find((g) => clearedLevels(summary, g).size < LEVELS_PER_GAME) ?? GAME_ORDER[0]

  return (
    <div className="page">
      <header className="pl-hero pcard pcard--pad">
        <div className="pl-hero__copy">
          <span className="eyebrow"><PixelIcon name="rocket" size={28} /> FORKED PLAY</span>
          <h1 className="page__title">{t('Think. Play. Code. Repeat.')}</h1>
          <p className="muted">{t('Four real games where you solve puzzles, write code and squash bugs. Every level teaches something you can use in the lessons.')}</p>
          <div className="row" style={{ flexWrap: 'wrap' }}>
            <ButtonLink to={`/app/play/${cont}/${nextLevel(summary, cont)}`} variant="primary" size="lg" icon={<Play size={18} />}>{stats.total === 0 ? t('Start playing') : t('Continue playing')}</ButtonLink>
            <ButtonLink to="/app/play/games" size="lg">{t('All games')}</ButtonLink>
          </div>
        </div>
        <div className="pl-hero__stats">
          <div className="pl-lv"><span className="chip chip--blue">{t('LV')} {level.level}</span><strong>{t(level.title)}</strong></div>
          <div className="pl-bignum mono"><CountUp value={xp} /> <span>XP</span></div>
          <ProgressBar value={level.pct} label={t('Progress to the next level')} />
          <span className="muted">{level.toNext > 0 ? t('{xp} XP to level {n}', { xp: level.toNext, n: level.level + 1 }) : t('Top level reached')}</span>
          <span className="muted mono" style={{ fontSize: '0.78rem' }}>{t('Learning XP')} {learning.toLocaleString()} + {t('Play XP')} {xp.toLocaleString()} = {(learning + xp).toLocaleString()}</span>
        </div>
      </header>

      <section aria-label={t('Player progress')} className="stats-row">
        {[
          { label: t('Player level'), v: <>{level.level}</>, icon: 'crown' },
          { label: t('Play XP'), v: <CountUp value={xp} />, icon: 'star' },
          { label: t('Levels cleared'), v: <>{stats.total} / {TOTAL_LEVELS}</>, icon: 'flag' },
          { label: t('Daily challenges'), v: <>{stats.dailies}</>, icon: 'calendar' },
          { label: t('Achievements'), v: <>{unlocked} / 8</>, icon: 'trophy' },
          { label: t('Day streak'), v: <>{streak}</>, icon: 'flame' },
        ].map((s) => <Card key={s.label} className="tile" pad={false}><PixelIcon name={s.icon} size={30} /><span className="tile__v mono">{s.v}</span><span className="tile__l">{s.label}</span></Card>)}
      </section>

      <section aria-label={t('Game library')}>
        <h2 className="pl-h2">{t('Game library')}</h2>
        <div className="pl-library">{GAME_ORDER.map((g) => <GameCard key={g} id={g} />)}</div>
      </section>

      <div className="dash-grid pl-two">
        <DailyCard />
        <Card accent="blue">
          <span className="eyebrow"><Flame size={16} /> {t('Recent activity')}</span>
          <ActivityList />
          <Link to="/app/play/progress" className="linkbtn" style={{ justifySelf: 'start' }}>{t('See all progress')}</Link>
        </Card>
      </div>

      <section aria-label={t('Achievements')}>
        <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
          <h2 className="pl-h2"><Trophy size={20} aria-hidden="true" /> {t('Achievements')}</h2>
          <Link to="/app/play/achievements" className="linkbtn">{t('View all')}</Link>
        </div>
        <AchievementWall limit={4} />
      </section>
    </div>
  )
}
