import { Play } from 'lucide-react'
import { useI18n } from '../../../i18n'
import { ButtonLink, Card, ProgressBar } from '../../../components/ui'
import { LEVELS_PER_GAME } from '../config'
import { clearedLevels, gamePct, nextLevel } from '../engine/progress'
import { GAMES } from '../games/registry'
import { usePlay } from '../store/PlayProvider'
import type { GameId } from '../types'
import { GameCover } from './Sprite'

export function GameCard({ id }: { id: GameId }) {
  const { t } = useI18n()
  const { summary } = usePlay()
  const g = GAMES[id]
  const done = clearedLevels(summary, id).size
  const pct = gamePct(summary, id)
  const label = done === 0 ? t('Start') : done >= LEVELS_PER_GAME ? t('Play again') : t('Continue')
  return (
    <Card as="article" hover accent={g.accent} pad={false} className="pl-card">
      <div className="pl-card__art"><GameCover game={id} /></div>
      <div className="pl-card__body">
        <div className="pl-card__tags"><span className="chip chip--soft">{t(g.category)}</span><span className="chip chip--soft">{t(g.difficulty)}</span></div>
        <h3>{t(g.title)}</h3>
        <p className="muted">{t(g.blurb)}</p>
        <div className="pl-card__skills">{g.skills.map((s) => <span key={s} className="pl-skill">{t(s)}</span>)}</div>
        <div className="pl-card__progress">
          <div className="row" style={{ justifyContent: 'space-between' }}><span className="mono">{t('{done} of {total} levels', { done, total: LEVELS_PER_GAME })}</span><strong className="mono">{pct}%</strong></div>
          <ProgressBar value={pct} small label={t('{game} progress', { game: t(g.title) })} />
        </div>
        <ButtonLink to={`/app/play/${id}/${nextLevel(summary, id)}`} variant="primary" icon={<Play size={16} />}>{label}</ButtonLink>
      </div>
    </Card>
  )
}
