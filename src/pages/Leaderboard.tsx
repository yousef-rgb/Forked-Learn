import { useCallback, useEffect, useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { Button, Card, EmptyState, PixelIcon, Skeleton } from '../components/ui'
import { Character } from '../components/Character'
import { fetchBoard, setHidden, submitXp, type Board } from '../services/leaderboard'
import { useAuth } from '../store/auth'
import { useGame } from '../store/game'
import { useI18n } from '../i18n'

export default function Leaderboard() {
  const { t } = useI18n()
  const { userId } = useAuth()
  const { xp, ready, level } = useGame()
  const [board, setBoard] = useState<Board | null | undefined>(undefined)

  const load = useCallback(async () => {
    if (!userId) return
    await submitXp(xp)
    setBoard(await fetchBoard(userId))
  }, [userId, xp])
  useEffect(() => { if (ready) void load() }, [ready, load])

  const toggle = async () => { if (board?.me && (await setHidden(!board.me.hidden))) void load() }

  return (
    <div className="page">
      <header className="page__head">
        <div><p className="muted">{t('Top learners by total XP')}</p><h1 className="page__title">{t('Leaderboard')}</h1></div>
        <Card pad={false} className="head-rank"><Character stage={level.level - 1} size={44} label /><div><strong>{xp.toLocaleString()} XP</strong><span className="muted mono" style={{ fontSize: '0.78rem' }}>{board?.me?.rank ? `#${board.me.rank}` : t(level.rank)}</span></div></Card>
      </header>
      {board === undefined ? <><Skeleton h={60} /><Skeleton h={60} /><Skeleton h={60} /></> : board === null ? (
        <EmptyState icon="trophy" title={t('Leaderboard unavailable')} text={t('We could not load the leaderboard. Check your connection and try again.')} action={<Button variant="primary" onClick={() => void load()}>{t('Try again')}</Button>} />
      ) : (
        <>
          {board.top.length === 0 ? <EmptyState icon="trophy" title={t('No one is on the board yet')} text={t('Clear a lesson to take the first place.')} /> : (
            <ol className="mz-lessons">
              {board.top.map((e, i) => (
                <li key={e.userId}>
                  <Card pad={false} accent={e.userId === userId ? 'blue' : undefined} className="mz-lesson">
                    <div className="mz-lesson__link" style={{ cursor: 'default' }}>
                      <span className="mz-lesson__n mono">{i < 3 ? <PixelIcon name="trophy" size={22} /> : i + 1}</span>
                      <span className="mz-lesson__t"><strong>{e.name}{e.userId === userId ? ` (${t('You')})` : ''}</strong></span>
                      <span className="mz-lesson__m"><span className="chip chip--warn mono">{e.xp.toLocaleString()} XP</span></span>
                    </div>
                  </Card>
                </li>
              ))}
            </ol>
          )}
          {board.me && (
            <Card className="tool">
              <div><strong>{board.me.hidden ? t('You are hidden from the leaderboard.') : t('Only your first name and XP are shown.')}</strong></div>
              <Button size="sm" icon={board.me.hidden ? <Eye size={16} /> : <EyeOff size={16} />} onClick={() => void toggle()}>{board.me.hidden ? t('Show me') : t('Hide me')}</Button>
            </Card>
          )}
        </>
      )}
    </div>
  )
}
