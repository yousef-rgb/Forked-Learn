import { useI18n } from '../../../i18n'
import { Card, CountUp, ProgressBar } from '../../../components/ui'
import { GAME_ORDER, LEVELS_PER_GAME, TOTAL_LEVELS } from '../config'
import { clearedLevels, gamePct } from '../engine/progress'
import { GAMES } from '../games/registry'
import { usePlay } from '../store/PlayProvider'
import { ActivityList } from '../components/ActivityList'
import { LevelMap } from '../components/LevelMap'

export default function PlayProgress() {
  const { t } = useI18n()
  const { summary, stats, xp, level } = usePlay()
  return (
    <div className="page">
      <header className="page__head">
        <div><p className="muted">{t('Level')} {level.level} · {t(level.title)}</p><h1 className="page__title">{t('Your progress')}</h1></div>
        <Card pad={false} className="head-rank"><div><strong className="mono"><CountUp value={xp} /> XP</strong><span className="muted mono" style={{ fontSize: '0.78rem' }}>{stats.total} / {TOTAL_LEVELS} {t('levels')}</span></div></Card>
      </header>
      <div className="pl-progress">
        {GAME_ORDER.map((g) => (
          <Card key={g} accent={GAMES[g].accent}>
            <div className="row" style={{ justifyContent: 'space-between' }}><h2 className="pl-h2">{t(GAMES[g].title)}</h2><span className="mono">{clearedLevels(summary, g).size} / {LEVELS_PER_GAME}</span></div>
            <ProgressBar value={gamePct(summary, g)} small label={t(GAMES[g].title)} />
            <LevelMap game={g} compact />
          </Card>
        ))}
      </div>
      <Card accent="blue"><h2 className="pl-h2">{t('Activity history')}</h2><ActivityList limit={12} /></Card>
    </div>
  )
}
