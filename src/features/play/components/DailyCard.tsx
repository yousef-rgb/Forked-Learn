import { CalendarCheck, Flame } from 'lucide-react'
import { useI18n } from '../../../i18n'
import { ButtonLink, Card } from '../../../components/ui'
import { XP } from '../config'
import { dailyChallenge, utcDay } from '../engine/daily'
import { GAMES, levelTitle } from '../games/registry'
import { usePlay } from '../store/PlayProvider'
import { REGION_OF_GAME } from '../mission/types'

/** Today's challenge comes from the predefined 32-slot table (the same table the server pays against), never from random generation. */
export function DailyCard() {
  const { t } = useI18n()
  const { summary } = usePlay()
  const d = dailyChallenge()
  const claimed = summary.dailyClaimedToday
  return (
    <Card accent="yellow" className="pl-daily">
      <span className="eyebrow">{claimed ? <CalendarCheck size={16} /> : <Flame size={16} />} {t('Daily challenge')}</span>
      <h2>{t(levelTitle(d.game, d.level))}</h2>
      <p className="muted">{t(GAMES[d.game].title)} · {t('Level')} {d.level}</p>
      <p><strong className="mono">+{XP.daily} XP</strong> {t('bonus for clearing it today')}</p>
      {claimed
        ? <p className="chip chip--done">✓ {t('Done for today. A new challenge starts at 00:00 UTC.')}</p>
        : <span className="row" style={{ gap: 8, flexWrap: 'wrap' }}><ButtonLink to={`/app/play/${d.game}/${d.level}`} variant="primary" size="sm">{t('Take the challenge')}</ButtonLink><ButtonLink to={`/app/play?region=${REGION_OF_GAME[d.game]}`} size="sm">{t('Show on the map')}</ButtonLink></span>}
      <span className="muted mono" style={{ fontSize: '0.72rem' }}>{utcDay()} · UTC</span>
    </Card>
  )
}
