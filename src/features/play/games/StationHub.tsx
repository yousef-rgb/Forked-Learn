import { Link } from 'react-router-dom'
import { Check, Lock, Map } from 'lucide-react'
import '../../../styles/codeverse.css'
import { useI18n } from '../../../i18n'
import { ButtonLink, Card, ProgressBar } from '../../../components/ui'
import { STATION_MISSIONS } from '../gameplay/station'
import { GAMES } from '../games/registry'
import { usePlay } from '../store/PlayProvider'
import { LANDMARKS, gateProgress, landmarkUnlocked } from '../world/regions'
import { useWorldLocal } from '../world/useWorldLocal'
import { SKILL_LABEL, type SkillId } from '../mission/skills'

const OPS = LANDMARKS.find((l) => l.id === 'station-ops')!

/** Station Ops: optional field missions in the Python Frontier where the player's code runs real station systems. */
export default function StationHub() {
  const { t } = useI18n()
  const { summary } = usePlay()
  const [local] = useWorldLocal()
  const open = landmarkUnlocked(summary, OPS)
  const gp = gateProgress(summary, OPS.gate!)
  const finished = STATION_MISSIONS.filter((m) => local.practice.includes(`so-${m.id}`)).length
  return (
    <div className="page">
      <header className="pcard pcard--pad">
        <span className="eyebrow">{t('Python Frontier')} · {t('Optional')}</span>
        <h1 className="page__title">{t('Station Ops')}</h1>
        <p className="muted">{t('Field missions where your Python or JavaScript really runs the station: your program reads the sensors and sends commands, and you watch what it did. These are practice: no XP, saved on this device only.')}</p>
        <div className="row" style={{ flexWrap: 'wrap' }}><Link to="/app/play?region=python-frontier" className="pl-world-link"><Map size={16} aria-hidden="true" />{t('World map')}</Link></div>
      </header>
      {!open ? (
        <Card as="section" aria-label={t('Locked')}>
          <h2><Lock size={18} /> {t('Station Ops is locked')}</h2>
          <p>{t('To unlock: clear {n} levels of {game}.', { n: gp.goal, game: t(GAMES['code-breaker'].title) })}</p>
          <ProgressBar value={(gp.value / gp.goal) * 100} label={t('Unlock progress')} />
          <p className="muted mono">{gp.value} / {gp.goal}</p>
          <ButtonLink to="/app/play/code-breaker" variant="primary">{t('Go to Code Breaker')}</ButtonLink>
        </Card>
      ) : (
        <>
          <p className="muted mono">{finished} / {STATION_MISSIONS.length} {t('practice missions finished on this device')}</p>
          <ul className="cv-list">
            {STATION_MISSIONS.map((m) => {
              const done = local.practice.includes(`so-${m.id}`)
              return (
                <li key={m.id}>
                  <Card hover className="cv-region-card">
                    <span className="eyebrow">{t('Mission')} {m.no}{done ? ' · ✓' : ''}</span>
                    <h3>{t(m.title)}</h3>
                    <p className="muted">{m.task}</p>
                    <div className="cv-chip-row">{[...new Set(m.skills)].map((s) => <span key={s} className="chip">{t(SKILL_LABEL[s as SkillId])}</span>)}</div>
                    <ButtonLink to={`/app/play/field/${m.id}`} variant="primary" icon={done ? <Check size={16} /> : undefined}>{done ? t('Play again') : t('Start mission')}</ButtonLink>
                  </Card>
                </li>
              )
            })}
          </ul>
        </>
      )}
    </div>
  )
}
