import { useState, useSyncExternalStore } from 'react'
import { Download, MoreVertical, PlusSquare, Share } from 'lucide-react'
import { Button, Modal } from './ui'
import { useI18n } from '../i18n'
import { getInstallKind, isIOS, promptInstall, subscribeInstall } from '../services/pwaInstall'

/** "Install app" button: native prompt on Android/desktop, step-by-step help on iPhone/iPad, hidden once installed. */
export function InstallApp({ variant = 'default', size = 'sm', iconOnly = false, className = '' }: { variant?: 'default' | 'primary' | 'ink' | 'ghost'; size?: 'sm' | 'md' | 'lg'; iconOnly?: boolean; className?: string }) {
  const { t } = useI18n()
  const kind = useSyncExternalStore(subscribeInstall, getInstallKind, () => 'manual' as const)
  const [help, setHelp] = useState(false)
  if (kind === 'installed') return null

  const click = async () => {
    if (kind === 'prompt') { await promptInstall(); return }
    setHelp(true)
  }
  const label = t('Install app')
  const ios = kind === 'ios' || isIOS()

  return (
    <>
      {iconOnly
        ? <button type="button" className={`icon-btn ${className}`} onClick={() => void click()} aria-label={label} title={label}><Download size={18} /></button>
        : <Button variant={variant} size={size} className={className} icon={<Download size={16} />} onClick={() => void click()}>{label}</Button>}
      <Modal open={help} onClose={() => setHelp(false)} title={t('Install Forked Learn on your phone')}>
        <div className="pwa-help">
          <p className="muted">{t('Add Forked Learn to your home screen to open it like a real app: full screen, its own icon, and it works offline.')}</p>
          {ios ? (
            <ol className="pwa-help__steps">
              <li><Share size={18} aria-hidden="true" /><span>{t('Open this page in Safari, then tap the Share button.')}</span></li>
              <li><PlusSquare size={18} aria-hidden="true" /><span>{t('Scroll down and tap “Add to Home Screen”.')}</span></li>
              <li><Download size={18} aria-hidden="true" /><span>{t('Tap “Add”. The Forked Learn icon appears on your home screen.')}</span></li>
            </ol>
          ) : (
            <ol className="pwa-help__steps">
              <li><MoreVertical size={18} aria-hidden="true" /><span>{t('Open the browser menu (⋮ or the share button).')}</span></li>
              <li><PlusSquare size={18} aria-hidden="true" /><span>{t('Tap “Install app” or “Add to Home screen”.')}</span></li>
              <li><Download size={18} aria-hidden="true" /><span>{t('Confirm. The Forked Learn icon appears on your home screen.')}</span></li>
            </ol>
          )}
          <p className="muted pwa-help__note">{t('Tip: on Android use Chrome, on iPhone use Safari.')}</p>
          <Button variant="primary" onClick={() => setHelp(false)}>{t('Got it')}</Button>
        </div>
      </Modal>
    </>
  )
}
