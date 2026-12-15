import { Lock } from 'lucide-react'
import { useI18n } from '../../../i18n'
import { Card, PixelIcon, ProgressBar } from '../../../components/ui'
import { achievementState } from '../engine/progress'
import { usePlay } from '../store/PlayProvider'

export function AchievementWall({ limit }: { limit?: number }) {
  const { t, locale } = useI18n()
  const { summary } = usePlay()
  const list = achievementState(summary).sort((a, b) => Number(!!b.at) - Number(!!a.at))
  return (
    <ul className="pl-ach">
      {(limit ? list.slice(0, limit) : list).map(({ def, at, value, goal }) => (
        <li key={def.id}>
          <Card pad className={`pl-ach__item ${at ? 'is-on' : ''}`}>
            <div className="pl-ach__icon">{at ? <PixelIcon name={def.icon} size={36} /> : <Lock size={22} aria-hidden="true" />}</div>
            <div>
              <strong>{t(def.title)}</strong>
              <p className="muted">{t(def.description)}</p>
              {at ? <span className="chip chip--done">✓ {new Date(at).toLocaleDateString(locale)}</span> : (<><ProgressBar value={(value / goal) * 100} small label={t(def.title)} /><span className="muted mono">{value} / {goal}</span></>)}
            </div>
          </Card>
        </li>
      ))}
    </ul>
  )
}
