import { useI18n } from '../../../i18n'
import { GAME_ORDER } from '../config'
import { GameCard } from '../components/GameCard'
import { ButtonLink, Card } from '../../../components/ui'
import { Play } from 'lucide-react'

export default function PlayGames() {
  const { t } = useI18n()
  return (
    <div className="page">
      <header className="page__head"><div><p className="muted">{t('Pick a game. Every game has 8 levels that unlock one after another.')}</p><h1 className="page__title">{t('Games')}</h1></div></header>
      <div className="pl-library">{GAME_ORDER.map((g) => <GameCard key={g} id={g} />)}</div>
      <h2 className="h-sm" style={{ marginTop: 24 }}>{t('Just for fun')}</h2>
      <Card accent="red" className="tool">
        <span style={{ fontSize: '2.4rem' }} aria-hidden="true">🔴</span>
        <div><h3>{t('Byte Factory')}</h3><p className="muted">{t('A button-mashing game: press, hire helpers, squash bugs and deploy. No coding needed. Just fun.')}</p></div>
        <ButtonLink to="/app/play/arcade/byte-factory" variant="primary" icon={<Play size={16} />}>{t('Play')}</ButtonLink>
      </Card>
    </div>
  )
}
