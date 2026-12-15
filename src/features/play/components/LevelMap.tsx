import { Link } from 'react-router-dom'
import { Lock, Star } from 'lucide-react'
import { useI18n } from '../../../i18n'
import { LEVELS_PER_GAME } from '../config'
import { dailyChallenge } from '../engine/daily'
import { isUnlocked, nextLevel } from '../engine/progress'
import { GAMES, levelTitle } from '../games/registry'
import { usePlay } from '../store/PlayProvider'
import type { GameId } from '../types'

/** The eight levels of a game: cleared (with stars), the next one to play, or locked until the previous one is cleared. */
export function LevelMap({ game, compact }: { game: GameId; compact?: boolean }) {
  const { t } = useI18n()
  const { summary } = usePlay()
  const daily = dailyChallenge()
  const next = nextLevel(summary, game)
  return (
    <ol className={`pl-levels ${compact ? 'pl-levels--compact' : ''}`}>
      {Array.from({ length: LEVELS_PER_GAME }, (_, i) => {
        const n = i + 1
        const p = summary.progress.find((x) => x.game === game && x.level === n)
        const open = isUnlocked(summary, game, n)
        const isDaily = daily.game === game && daily.level === n
        const cls = `pl-level-tile ${p ? 'is-done' : ''} ${!p && n === next ? 'is-next' : ''} ${!open ? 'is-locked' : ''}`
        const inner = (
          <>
            <span className="pl-level-tile__n mono">{open ? n : <Lock size={14} />}</span>
            {!compact && <span className="pl-level-tile__t">{t(levelTitle(game, n))}</span>}
            <span className="pl-level-tile__s" aria-hidden="true">
              {p ? (GAMES[game].kind === 'grid' && p.bestStars ? Array.from({ length: 3 }, (_, k) => <Star key={k} size={12} fill={k < (p.bestStars ?? 0) ? 'currentColor' : 'none'} />) : '✓') : isDaily ? t('DAILY') : ''}
            </span>
          </>
        )
        const label = `${t('Level')} ${n}: ${t(levelTitle(game, n))}${p ? ` · ${t('cleared')}` : !open ? ` · ${t('locked')}` : ''}`
        return <li key={n}>{open ? <Link to={`/app/play/${game}/${n}`} className={cls} aria-label={label}>{inner}</Link> : <span className={cls} aria-label={label} aria-disabled="true">{inner}</span>}</li>
      })}
    </ol>
  )
}
