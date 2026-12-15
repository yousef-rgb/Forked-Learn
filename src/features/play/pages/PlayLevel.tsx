import { lazy, useEffect } from 'react'
import { Navigate, useParams } from 'react-router-dom'
import { useToast } from '../../../store/toast'
import { useI18n } from '../../../i18n'
import { isUnlocked } from '../engine/progress'
import { GAMES, isGameId, parseLevel } from '../games/registry'
import { usePlay } from '../store/PlayProvider'

// each game screen is its own chunk; the Python runtime is fetched only when a Python level opens
const GridGame = lazy(() => import('../games/GridGame'))
const CodeGame = lazy(() => import('../games/CodeGame'))

/** A direct link to a level that is still locked: explain once, then go back to the level list. */
function Locked({ game }: { game: string }) {
  const { toast } = useToast()
  const { t } = useI18n()
  useEffect(() => { toast({ kind: 'info', title: t('Level locked'), body: t('Clear the previous level to unlock this one.') }) }, [toast, t])
  return <Navigate to={`/app/play/${game}`} replace />
}

export default function PlayLevel() {
  const { game, level } = useParams()
  const { summary } = usePlay()
  const n = parseLevel(level)
  if (!isGameId(game) || n === null) return <Navigate to={isGameId(game) ? `/app/play/${game}` : '/app/play'} replace />
  if (!isUnlocked(summary, game, n)) return <Locked game={game} />
  const kind = GAMES[game].kind
  // the key resets all level state when the level changes
  return kind === 'grid'
    ? <GridGame key={`${game}-${n}`} game={game as 'logic-quest' | 'robot-run'} levelNo={n} />
    : <CodeGame key={`${game}-${n}`} game={game as 'code-breaker' | 'bug-hunter'} levelNo={n} />
}
