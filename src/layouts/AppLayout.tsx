import { useEffect, useRef, useState } from 'react'
import { NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { Hammer, Bell, Bot, Cloud, Gamepad2, Home, Library, LogOut, Map as MapIcon, PanelLeftClose, PanelLeftOpen, PanelRightClose, PanelRightOpen, Settings, SquareTerminal, Trophy, User as UserIcon, Wand2, Zap } from 'lucide-react'
import { Logo } from './MarketingLayout'
import { ThemeToggle } from '../components/ThemeToggle'
import { LangToggle } from '../components/LangToggle'
import { InstallApp } from '../components/InstallApp'
import { useI18n } from '../i18n'
import { RewardsHost } from '../components/RewardsHost'
import { Button, CountUp, EmptyState, PixelIcon, ProgressBar, Skeleton } from '../components/ui'
import { Character } from '../components/Character'
import { useAuth } from '../store/auth'
import { useGame } from '../store/game'
import { useMasar } from '../store/masar'
import { useToast } from '../store/toast'
import { submitXp } from '../services/leaderboard'

const NAV = [
  { to: '/app', label: 'Dashboard', icon: Home, end: true },
  { to: '/app/assistant', label: 'AI Bot', icon: Bot },
  { to: '/app/build', label: 'AI Builder', icon: Hammer },
  { to: '/app/code', label: 'Code Lab', icon: SquareTerminal },
  { to: '/app/play', label: 'Play Area', icon: Gamepad2 },
  { to: '/app/quests', label: 'Quest Map', icon: MapIcon },
  { to: '/app/masar', label: 'Masar Neonz', icon: Zap },
  { to: '/app/leaderboard', label: 'Leaderboard', icon: Trophy },
  { to: '/app/studio', label: 'Image Studio', icon: Wand2 },
  { to: '/app/resources', label: 'Resources', icon: Library },
  { to: '/app/profile', label: 'Profile', icon: UserIcon },
  { to: '/app/settings', label: 'Settings', icon: Settings },
]

function useOutside<T extends HTMLElement>(close: () => void) {
  const ref = useRef<T>(null)
  useEffect(() => {
    const on = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) close() }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
    document.addEventListener('mousedown', on); document.addEventListener('keydown', key)
    return () => { document.removeEventListener('mousedown', on); document.removeEventListener('keydown', key) }
  }, [close])
  return ref
}

function Notifications() {
  const { t, locale } = useI18n()
  const { state, markAllRead } = useGame()
  const [open, setOpen] = useState(false)
  const ref = useOutside<HTMLDivElement>(() => setOpen(false))
  const unread = state.notifications.filter((n) => !n.read).length
  return (
    <div className="pop-wrap" ref={ref}>
      <button className="icon-btn" onClick={() => setOpen((o) => !o)} aria-label={unread ? t('Notifications, {n} unread', { n: unread }) : t('Notifications')} aria-expanded={open}>
        <Bell size={18} />{unread > 0 && <span className="dot-badge">{unread}</span>}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div className="popover pcard" initial={{ opacity: 0, y: -8, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -4, scale: 0.98 }} transition={{ type: 'spring', stiffness: 460, damping: 34 }} style={{ transformOrigin: 'top right' }} role="dialog" aria-label={t('Notifications')}>
            <div className="popover__head"><strong>{t('Notifications')}</strong><button className="linkbtn" onClick={markAllRead} disabled={!unread}>{t('Mark all read')}</button></div>
            {state.notifications.length === 0 ? <p className="muted" style={{ padding: 16 }}>{t('Nothing yet. Finish a lesson to earn your first notification.')}</p> : (
              <ul className="notes">
                {state.notifications.slice(0, 8).map((n) => (
                  <li key={n.id} className={n.read ? '' : 'unread'}><strong>{t(n.title)}</strong><span>{t(n.body)}</span><time className="mono">{new Date(n.at).toLocaleDateString(locale)}</time></li>
                ))}
              </ul>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function SyncBadge() {
  const { t } = useI18n()
  const { sync: gameSync } = useGame()
  const { sync: masarSync } = useMasar()
  // One badge for the whole account: the worst state of the two stores wins.
  const sync = [gameSync, masarSync].find((x) => x === 'error') ?? [gameSync, masarSync].find((x) => x === 'saving') ?? [gameSync, masarSync].find((x) => x === 'loading') ?? 'saved'
  const text = t(sync === 'saving' ? 'Saving…' : sync === 'error' ? 'Offline · retrying' : sync === 'loading' ? 'Loading…' : 'Saved')
  return (
    <span className={`sync mono sync--${sync}`} role="status" aria-live="polite" title={t('Your progress is saved to your account')}>
      <Cloud size={14} aria-hidden="true" /> <span className="sync__t">{text}</span>
    </span>
  )
}

function ProfileMenu() {
  const { t } = useI18n()
  const { user, logout } = useAuth()
  const { flushAndClear: flushGame } = useGame()
  const { flushAndClear: flushMasar } = useMasar()
  const nav = useNavigate()
  const { toast } = useToast()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const ref = useOutside<HTMLDivElement>(() => setOpen(false))
  if (!user) return null

  const signOut = async () => {
    setOpen(false)
    if (busy) return
    setBusy(true)
    try {
      // Save pending progress first; the local copy is only wiped once the cloud has it.
      const saved = (await Promise.all([flushGame(), flushMasar()])).every(Boolean)
      await logout()
      toast(saved
        ? { kind: 'info', title: t('Signed out'), body: t('Your progress is saved to your account.') }
        : { kind: 'info', title: t('Signed out'), body: t('Some progress could not sync yet. It stays on this device and will upload next time you log in.') })
      nav('/')
    } catch (err) {
      toast({ kind: 'error', title: t('Could not sign out'), body: err instanceof Error ? err.message : t('Please try again.') })
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="pop-wrap" ref={ref}>
      <button className="avatar-btn" onClick={() => setOpen((o) => !o)} aria-label={t('Profile menu')} aria-expanded={open}>
        <span className="avatar">{user.name.charAt(0).toUpperCase()}</span>
      </button>
      <AnimatePresence>
        {open && (
          <motion.div className="popover popover--menu pcard" initial={{ opacity: 0, y: -8, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -4, scale: 0.98 }} transition={{ type: 'spring', stiffness: 460, damping: 34 }} style={{ transformOrigin: 'top right' }}>
            <div className="popover__who"><strong>{user.name}</strong><span className="muted">@{user.username}</span></div>
            <button className="menuitem" onClick={() => { setOpen(false); nav('/app/profile') }}><UserIcon size={16} /> {t('Profile')}</button>
            <button className="menuitem" onClick={() => { setOpen(false); nav('/app/settings') }}><Settings size={16} /> {t('Settings')}</button>
            <button className="menuitem" onClick={signOut} disabled={busy}><LogOut size={16} /> {t('Log out')}</button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

const SIDEBAR_KEY = 'forked.sidebar.collapsed'

/** Desktop only: hides the sidebar so the page uses the full width. The choice is remembered on this device. */
function useSidebarCollapsed() {
  const [collapsed, setCollapsed] = useState(() => { try { return localStorage.getItem(SIDEBAR_KEY) === '1' } catch { return false } })
  const toggle = () => setCollapsed((c) => { const n = !c; try { localStorage.setItem(SIDEBAR_KEY, n ? '1' : '0') } catch { /* storage blocked: still works for this visit */ } return n })
  return [collapsed, toggle] as const
}

export function AppLayout() {
  const { t, lang } = useI18n()
  const [collapsed, toggleSidebar] = useSidebarCollapsed()
  const { status, user } = useAuth()
  const { xp, level, ready, loadError, retryLoad } = useGame()
  // Keep the leaderboard row fresh a few seconds after XP changes.
  useEffect(() => { if (!ready) return; const id = window.setTimeout(() => void submitXp(xp), 4000); return () => window.clearTimeout(id) }, [xp, ready])
  const loc = useLocation()
  useEffect(() => { window.scrollTo({ top: 0, left: 0, behavior: 'instant' }) }, [loc.pathname]) // `scroll-behavior: smooth` would otherwise glide the old page upward
  // Never redirect while the session is still being restored (OAuth return, page refresh).
  if (status === 'loading') return <div className="container" style={{ padding: '48px 24px', display: 'grid', gap: 16 }} role="status" aria-label={t('Loading your account')}><Skeleton h={40} w="50%" /><Skeleton h={140} /><Skeleton h={140} /></div>
  if (status === 'unauthenticated' || !user) return <Navigate to="/login" replace state={{ from: loc.pathname + loc.search }} />
  if (user.phone === null) return <Navigate to="/onboarding/phone" replace state={{ from: loc.pathname + loc.search }} />

  const lessonView = loc.pathname.startsWith('/app/lesson') || /^\/app\/masar\/[^/]+\/(?!certificate)[^/]+/.test(loc.pathname)
  const toolView = loc.pathname.startsWith('/app/assistant') || loc.pathname.startsWith('/app/studio') || loc.pathname.startsWith('/app/build') || loc.pathname.startsWith('/app/code')
  // Pages read progress from the game store; hold them back until THIS user's progress has loaded.
  const body = loadError
    ? <EmptyState icon="flag" title={t('Could not load your progress')} text={t('We could not reach the server, so we did not want to show you an empty account. Check your connection and try again.')} action={<Button variant="primary" onClick={retryLoad}>{t('Try again')}</Button>} />
    : !ready
      ? <div style={{ display: 'grid', gap: 16 }} role="status" aria-label={t('Loading your progress')}><Skeleton h={40} w="50%" /><Skeleton h={140} /><Skeleton h={140} /></div>
      : <Outlet />
  return (
    <div className={`shell ${lessonView ? 'shell--lesson' : ''} ${toolView ? 'shell--tool' : ''} ${collapsed ? 'shell--wide' : ''}`}>
      <a className="skip-link" href="#app-main">{t('Skip to content')}</a>
      <aside className="side" id="app-sidebar" aria-label={t('Main navigation')}>
        <Logo to="/app" />
        <nav className="side__nav">
          {NAV.map((n) => <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => `side__link ${isActive ? 'is-active' : ''}`}><n.icon size={18} />{t(n.label)}</NavLink>)}
        </nav>
        <div className="side__xp pcard">
          <div className="row" style={{ justifyContent: 'space-between' }}><span className="chip chip--blue">{t('LV')} {level.level}</span><span className="mono" style={{ fontSize: '0.8rem' }}><CountUp value={xp} /> XP</span></div>
          <div className="row" style={{ gap: 10 }}><Character stage={level.level - 1} size={44} label /><strong style={{ fontFamily: 'var(--font-heading)', fontSize: '1.15rem' }}>{t(level.rank)}</strong></div>
          <ProgressBar value={level.pct} small label={t('Progress to next rank')} />
          <span className="muted" style={{ fontSize: '0.78rem' }}>{level.nextRank ? t('{xp} XP to {rank}', { xp: level.toNext, rank: t(level.nextRank) }) : t('Max rank reached')}</span>
        </div>
        <div className="side__grass" aria-hidden="true"><img src="/pixel/mascot.png" alt="" width={72} className="pixelated" /></div>
      </aside>

      <div className="shell__main">
        <header className="topbar">
          <button type="button" className="icon-btn topbar__side" onClick={toggleSidebar} aria-controls="app-sidebar" aria-expanded={!collapsed}
            aria-label={collapsed ? t('Show sidebar') : t('Hide sidebar')} title={collapsed ? t('Show sidebar') : t('Hide sidebar')}>
            {lang === 'ar' ? (collapsed ? <PanelRightOpen size={18} /> : <PanelRightClose size={18} />) : (collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />)}
          </button>
          <div className="topbar__brand"><Logo to="/app" /></div>
          <div className="topbar__spacer" />
          <div className="topbar__xp mono"><PixelIcon name="star" size={18} /> <CountUp value={xp} /> XP</div>
          <SyncBadge />
          <InstallApp iconOnly />
          <LangToggle />
          <ThemeToggle />
          <Notifications />
          <ProfileMenu />
        </header>
        <main id="app-main" className="shell__content">
          <motion.div key={loc.pathname} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}>
            {body}
          </motion.div>
        </main>
        <div className="shell__grass grass" aria-hidden="true" />
      </div>

      <nav className="tabbar" aria-label={t('Mobile navigation')}>
        {NAV.slice(0, 7).map((n) => <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => `tabbar__link ${isActive ? 'is-active' : ''}`}><n.icon size={20} /><span>{t(n.label === 'Quest Map' ? 'Quests' : n.label === 'Dashboard' ? 'Home' : n.label === 'Masar Neonz' ? 'Masar' : n.label === 'AI Bot' ? 'Bot' : n.label === 'Play Area' ? 'Play' : n.label)}</span></NavLink>)}
      </nav>
      <RewardsHost />
    </div>
  )
}
