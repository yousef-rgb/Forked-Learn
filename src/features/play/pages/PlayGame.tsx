import { Navigate, useParams } from 'react-router-dom'
import { Play } from 'lucide-react'
import { useI18n } from '../../../i18n'
import { ButtonLink, Card, ProgressBar } from '../../../components/ui'
import { XP } from '../config'
import { clearedLevels, gamePct, nextLevel } from '../engine/progress'
import { GAMES, isGameId } from '../games/registry'
import { usePlay } from '../store/PlayProvider'
import { GameCover } from '../components/Sprite'
import { LevelMap } from '../components/LevelMap'

export default function PlayGame() {
  const { t } = useI18n()
  const { game } = useParams()
  const { summary } = usePlay()
  if (!isGameId(game)) return <Navigate to="/app/play" replace />
  const g = GAMES[game]
  const done = clearedLevels(summary, game).size
  return (
    <div className="page">
      <Card accent={g.accent} pad={false} className="pl-gamehead">
        <div className="pl-gamehead__art"><GameCover game={game} /></div>
        <div className="pl-gamehead__body">
          <span className="chip chip--soft">{t(g.category)}</span>
          <h1 className="page__title">{t(g.title)}</h1>
          <p className="muted">{t(g.blurb)}</p>
          <ProgressBar value={gamePct(summary, game)} label={t('{game} progress', { game: t(g.title) })} />
          <ButtonLink to={`/app/play/${game}/${nextLevel(summary, game)}`} variant="primary" icon={<Play size={16} />}>{done === 0 ? t('Start') : done >= 8 ? t('Play again') : t('Continue')}</ButtonLink>
        </div>
      </Card>
      <section aria-label={t('How to play')} className="pcard pcard--pad pcard--tint">
        <h2 className="pl-h2">{t('How to play')}</h2>
        <ul className="pl-howto">{g.howTo.map((h) => <li key={h}>{t(h)}</li>)}</ul>
        <p className="muted">{t('Rewards: {a} XP per level, +{b} for no mistakes or hints, +{c} for a first try, +{d} for finishing the game.', { a: XP.level, b: XP.noMistakes, c: XP.firstTry, d: XP.fullGame })}</p>
      </section>
      <section aria-label={t('Levels')}><h2 className="pl-h2">{t('Levels')}</h2><LevelMap game={game} /></section>
    </div>
  )
}
