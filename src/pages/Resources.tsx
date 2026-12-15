import { Resources } from '../components/Resources'
import { RESOURCES } from '../data/resources'
import { useI18n } from '../i18n'

/** Dashboard page: hand-picked free resources. Lives inside the app so the landing page stays focused. */
export default function ResourcesPage() {
  const { t } = useI18n()
  return (
    <div className="page">
      <header className="page__head">
        <div>
          <p className="muted">{t('Hand-picked courses, books and practice sites for university students and anyone studying code. Every one of them is free to start.')}</p>
          <h1 className="page__title">{t('The {n} best free ways to learn programming.', { n: RESOURCES.length })}</h1>
        </div>
      </header>
      <Resources />
    </div>
  )
}
