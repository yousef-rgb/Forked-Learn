import { Link } from 'react-router-dom'
import { Check, Gem, Lock } from 'lucide-react'
import '../../../styles/codeverse.css'
import { Button, Card, ProgressBar } from '../../../components/ui'
import { GAMES } from '../games/registry'
import type { PlaySummary } from '../types'
import { LANDMARKS, REGION_LIST, SHARDS, STATE_TEXT, gateProgress, landmarkUnlocked, regionProgress, shardVisible } from './regions'
import type { Selection } from './WorldScene'

type T = (key: string, vars?: Record<string, string | number>) => string
/** The same world as a plain list: regions, optional locations and discoveries. For players who cannot comfortably use the visual map. */
export function RegionList({ summary, collected, t, onSelect, onCollect }: { summary: PlaySummary; collected: ReadonlySet<string>; t: T; onSelect: (s: Selection) => void; onCollect: (id: string) => void }) {
  return (
    <div className="cv-listview">
      <h2 className="pl-h2">{t('Regions')}</h2>
      <ul className="cv-list">
        {REGION_LIST.map((def) => {
          const p = regionProgress(summary, def)
          return (
            <li key={def.id}>
              <Card className="cv-region-card">
                <span className="eyebrow">{t(GAMES[def.game].title)}</span>
                <h3>{t(def.name)}</h3>
                <p className="muted">{t(def.tagline)}</p>
                <span className={`cv-state is-${p.state}`}>{t(STATE_TEXT[p.state])}</span>
                <ProgressBar value={p.pct} label={t('{done} of {total} levels cleared', { done: p.cleared, total: p.total })} />
                <p className="muted mono">{t('{done} of {total} levels cleared', { done: p.cleared, total: p.total })}</p>
                <Button variant="primary" onClick={() => onSelect({ kind: 'region', id: def.id })}>{t('Open {name}', { name: t(def.name) })}</Button>
              </Card>
            </li>
          )
        })}
      </ul>
      <h2 className="pl-h2">{t('Optional locations')}</h2>
      <ul className="cv-list">
        {LANDMARKS.map((l) => {
          const open = landmarkUnlocked(summary, l)
          const gp = l.gate ? gateProgress(summary, l.gate) : null
          return (
            <li key={l.id}>
              <Card className="cv-region-card">
                <h3>{open ? null : <Lock size={16} />} {t(l.name)}</h3>
                <p className="muted">{t(l.blurb)}</p>
                {gp && !open && <p className="mono">{t('To unlock: clear {n} levels of {game}.', { n: gp.goal, game: t(GAMES[l.gate!.game].title) })} ({gp.value}/{gp.goal})</p>}
                <Button onClick={() => onSelect({ kind: 'landmark', id: l.id })}>{t('Open {name}', { name: t(l.name) })}</Button>
                {open && l.route && <Link className="pl-world-link" to={l.route}>{t('Visit')}</Link>}
              </Card>
            </li>
          )
        })}
      </ul>
      <h2 className="pl-h2">{t('Discoveries')}</h2>
      <ul className="cv-list">
        {SHARDS.filter((s) => shardVisible(summary, s)).map((s) => (
          <li key={s.id}>
            <Card className="cv-region-card">
              <h3><Gem size={16} /> {t(s.name)}</h3>
              {collected.has(s.id) ? <span className="chip chip--done"><Check size={14} /> {t('Shard collected')}</span> : <Button onClick={() => onCollect(s.id)}>{t('Collect {name}', { name: t(s.name) })}</Button>}
            </Card>
          </li>
        ))}
      </ul>
    </div>
  )
}
