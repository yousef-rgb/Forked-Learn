import { useI18n } from '../../../i18n'
import { EmptyState } from '../../../components/ui'
import { GAMES, levelTitle } from '../games/registry'
import { usePlay } from '../store/PlayProvider'

export function ActivityList({ limit = 6 }: { limit?: number }) {
  const { t, locale } = useI18n()
  const { summary } = usePlay()
  if (summary.activity.length === 0) return <EmptyState icon="flag" title={t('No activity yet')} text={t('Clear a level and it will show up here with the XP you earned.')} />
  return (
    <ul className="pl-activity">
      {summary.activity.slice(0, limit).map((a, i) => (
        <li key={`${a.at}-${i}`}>
          <span><strong>{t(levelTitle(a.game, a.level))}</strong> <span className="muted">· {t(GAMES[a.game].title)} {a.level}</span></span>
          <span className="mono">{a.xp > 0 ? `+${a.xp} XP` : t('replay')}</span>
          <time className="muted mono" dateTime={a.at}>{new Date(a.at).toLocaleDateString(locale, { month: 'short', day: 'numeric' })}</time>
        </li>
      ))}
    </ul>
  )
}
