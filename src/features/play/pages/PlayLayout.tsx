import { NavLink, Outlet, useMatch } from 'react-router-dom'
import { Gamepad2 } from 'lucide-react'
import { useI18n } from '../../../i18n'
import { Button, EmptyState, Skeleton } from '../../../components/ui'
import { PlayProvider, usePlay } from '../store/PlayProvider'

const TABS = [
  { to: '/app/play', label: 'World', end: true },
  { to: '/app/play/dashboard', label: 'Dashboard' },
  { to: '/app/play/games', label: 'Games' },
  { to: '/app/play/achievements', label: 'Achievements' },
  { to: '/app/play/progress', label: 'Progress' },
]

function Shell() {
  const { t } = useI18n()
  const { status, error, refresh, pending } = usePlay()
  const inLevel = useMatch('/app/play/:game/:level') !== null // while playing there is no menu to distract
  const body = status === 'loading'
    ? <div style={{ display: 'grid', gap: 16 }} role="status" aria-label={t('Loading the Play Area')}><Skeleton h={160} /><Skeleton h={220} /></div>
    : status === 'error'
      ? error === 'not-installed'
        ? <EmptyState icon="flag" title={t('The Play Area is not set up yet')} text={t('The database part of the Play Area has not been installed. The site owner needs to run supabase/migrations/20261121_play_area.sql once in the Supabase SQL editor.')} />
        : <EmptyState icon="flag" title={t('Could not load the Play Area')} text={error === 'network' ? t('We could not reach the server. Check your connection and try again.') : t('Something went wrong while loading your progress. Please try again.')} action={<Button variant="primary" onClick={() => void refresh()}>{t('Try again')}</Button>} />
      : <Outlet />
  return (
    <div className="play">
      {!inLevel && (
        <nav className="pl-tabs" aria-label={t('Play Area sections')}>
          <span className="pl-tabs__brand"><Gamepad2 size={18} aria-hidden="true" /> FORKED ARCADE</span>
          {TABS.map((x) => <NavLink key={x.to} to={x.to} end={x.end} className={({ isActive }) => `pl-tab ${isActive ? 'is-active' : ''}`}>{t(x.label)}</NavLink>)}
        </nav>
      )}
      {pending > 0 && <p className="pl-note" role="status">{t('{n} result(s) are saved on this device and will upload when you are online.', { n: pending })}</p>}
      {body}
    </div>
  )
}

export default function PlayLayout() {
  return <PlayProvider><Shell /></PlayProvider>
}
