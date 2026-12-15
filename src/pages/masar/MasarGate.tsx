import type { ReactNode } from 'react'
import { Button, EmptyState, Skeleton } from '../../components/ui'
import { useMasar } from '../../store/masar'
import { useI18n } from '../../i18n'

/** Holds Masar pages back until THIS user's Masar progress has loaded, so a page never shows (or saves over) an empty account. */
export function MasarGate({ children }: { children: ReactNode }) {
  const { t } = useI18n()
  const { ready, loadError, retryLoad } = useMasar()
  if (loadError) return <div className="page"><EmptyState icon="flag" title={t('Could not load your progress')} text={t('We could not reach the server, so we did not want to show you an empty account. Check your connection and try again.')} action={<Button variant="primary" onClick={retryLoad}>{t('Try again')}</Button>} /></div>
  if (!ready) return <div className="page" role="status" aria-label={t('Loading your progress')}><Skeleton h={40} w="50%" /><Skeleton h={140} /><Skeleton h={140} /></div>
  return <>{children}</>
}

export const LessonsSkeleton = () => <div className="page" role="status" aria-label="Loading"><Skeleton h={40} w="50%" /><Skeleton h={90} /><Skeleton h={90} /><Skeleton h={90} /></div>
