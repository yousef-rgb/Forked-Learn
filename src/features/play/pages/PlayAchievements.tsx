import { useI18n } from '../../../i18n'
import { AchievementWall } from '../components/AchievementWall'
import { usePlay } from '../store/PlayProvider'

export default function PlayAchievements() {
  const { t } = useI18n()
  const { summary } = usePlay()
  return (
    <div className="page">
      <header className="page__head"><div><p className="muted">{t('{n} of 8 unlocked', { n: summary.achievements.length })}</p><h1 className="page__title">{t('Achievements')}</h1></div></header>
      <AchievementWall />
    </div>
  )
}
