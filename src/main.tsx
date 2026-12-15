import { Component, StrictMode, type ErrorInfo, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/global.css'
import './styles/layouts.css'
import './styles/landing.css'
import './styles/app.css'
import './styles/bot.css'
import './styles/viewers.css'
import './styles/lab.css'
import './styles/masar.css'
import './styles/play.css'
import './styles/certificate.css'
import './styles/fonts.css'
import './styles/rtl.css'
import './styles/mobile.css'
import { isSupabaseConfigured } from './lib/supabaseClient'
import './services/pwaInstall'

/**
 * After a new deploy, a tab that was opened earlier still points at old hashed chunk names that no longer exist
 * ("Failed to fetch dynamically imported module"). Reload once to pick up the new build; the guard stops reload loops.
 */
const RELOAD_KEY = 'fl.chunk-reload'
export function isChunkError(e: unknown) {
  const m = e instanceof Error ? e.message : String(e)
  return /dynamically imported module|Importing a module script failed|error loading dynamically imported module|Failed to load module script/i.test(m)
}
export function reloadForNewBuild(): boolean {
  try {
    const last = Number(sessionStorage.getItem(RELOAD_KEY) || 0)
    if (Date.now() - last < 15000) return false
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()))
  } catch { /* storage unavailable: still try once */ }
  window.location.reload()
  return true
}
window.addEventListener('vite:preloadError', (e) => { e.preventDefault(); reloadForNewBuild() })

/** Fades out the boot loader from index.html once the app has painted (kept visible for a minimum time so it never flashes). */
const MIN_LOADER_MS = 600
let loaderHidden = false
function hideBootLoader() {
  if (loaderHidden) return
  loaderHidden = true
  const el = document.getElementById('boot-loader')
  if (!el) return
  const wait = Math.max(0, MIN_LOADER_MS - performance.now())
  window.setTimeout(() => {
    el.classList.add('is-ready')
    window.setTimeout(() => {
      el.classList.add('is-leaving')
      window.setTimeout(() => el.classList.add('is-gone'), 560)
    }, 280)
  }, wait)
}
// Safety net: never trap the user behind the loader.
window.setTimeout(hideBootLoader, 8000)

class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Unhandled UI error:', error, info.componentStack)
    if (isChunkError(error)) reloadForNewBuild()
  }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="container" style={{ padding: '96px 24px', textAlign: 'center', display: 'grid', gap: 16, justifyItems: 'center' }} role="alert">
        <h1>Something went wrong</h1>
        <p className="muted">The page hit an unexpected error. Your saved progress is safe.</p>
        <button className="btn btn--primary" onClick={() => window.location.assign('/app')}>Reload the app</button>
      </div>
    )
  }
}

function ConfigMissing() {
  return (
    <div className="container" style={{ padding: '96px 24px', display: 'grid', gap: 12, maxWidth: 640 }} role="alert">
      <h1>Forked Learn is not configured</h1>
      <p className="muted">
        This build has no Supabase settings. Set <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_PUBLISHABLE_KEY</code> in
        your environment (Vercel → Project → Settings → Environment Variables, or a local <code>.env</code> file), then rebuild.
      </p>
    </div>
  )
}

const root = createRoot(document.getElementById('root')!)

if (!isSupabaseConfigured) {
  root.render(<ConfigMissing />)
  hideBootLoader()
} else {
  void import('./App').then(({ default: App }) =>
    {
      root.render(
        <StrictMode>
          <ErrorBoundary>
            <App />
          </ErrorBoundary>
        </StrictMode>,
      )
      requestAnimationFrame(() => requestAnimationFrame(hideBootLoader))
    },
  )
}

// PWA: register the service worker in production builds only (keeps `npm run dev` free of stale caches).
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((err) => console.warn('Service worker registration failed:', err))
  })
}
