import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeft, Lightbulb, Map, Pause, Play, RefreshCw, List } from 'lucide-react'
import { useI18n } from '../../../i18n'
import { Button, Modal } from '../../../components/ui'
import type { GameMeta } from '../games/registry'
import { REGION_OF_GAME } from '../mission/types'
import '../../../styles/codeverse.css'

interface Props {
  meta: GameMeta
  levelNo: number
  title: string
  topic: string
  goal: string
  intro: string
  hints: string[]
  hintsUsed: number
  onHint: () => void
  cleared: boolean
  tipsHidden: boolean
  onToggleTips: (hide: boolean) => void
  paused: boolean
  onPause: () => void
  onResume: () => void
  onRestart: () => void
  onLevels: () => void
  children: ReactNode
}

/** Frame shared by every game: header, collapsible brief, progressive hints and the pause menu. */
export function LevelShell(p: Props) {
  const { t } = useI18n()
  const [briefOpen, setBriefOpen] = useState(!p.cleared && !p.tipsHidden)
  const shown = Math.min(p.hintsUsed, p.hints.length)
  const canHint = shown < p.hints.length
  return (
    <div className="pl-level">
      <header className="pl-level__head">
        <span className="row" style={{ gap: 14, flexWrap: 'wrap' }}>
          <Link to={`/app/play/${p.meta.id}`} className="pl-back"><ChevronLeft size={16} />{t(p.meta.title)}</Link>
          <Link to={`/app/play?region=${REGION_OF_GAME[p.meta.id]}`} className="pl-world-link"><Map size={16} aria-hidden="true" />{t('World map')}</Link>
        </span>
        <div className="pl-level__title">
          <span className="chip chip--blue">{t('Level')} {p.levelNo} / 8</span>
          <h1>{t(p.title)}</h1>
          <span className="chip chip--soft">{t(p.topic)}</span>
        </div>
        <div className="pl-level__tools">
          <Button size="sm" onClick={p.onHint} disabled={!canHint} icon={<Lightbulb size={16} />} aria-label={t('Show a hint')}>{canHint ? t('Hint {n}/{max}', { n: shown + 1, max: p.hints.length }) : t('No more hints')}</Button>
          <Button size="sm" variant="ghost" onClick={p.onPause} icon={<Pause size={16} />} aria-label={t('Pause')}>{t('Pause')}</Button>
        </div>
      </header>

      <div className="pl-brief pcard pcard--tint">
        <p className="pl-brief__goal"><strong>{t('Goal')}:</strong> {p.goal}</p>
        {briefOpen && (
          <div className="pl-brief__more">
            <p>{p.intro}</p>
            {p.levelNo === 1 && <ul>{p.meta.howTo.map((h) => <li key={h}>{t(h)}</li>)}</ul>}
          </div>
        )}
        <div className="pl-brief__bar">
          <button type="button" className="linkbtn" onClick={() => setBriefOpen((o) => !o)} aria-expanded={briefOpen}>{briefOpen ? t('Hide tips') : t('Show tips')}</button>
          {p.cleared && <button type="button" className="linkbtn" onClick={() => { p.onToggleTips(!p.tipsHidden); setBriefOpen(false) }}>{p.tipsHidden ? t('Always show tips') : t('Skip tips from now on')}</button>}
        </div>
      </div>

      {shown > 0 && (
        <ol className="pl-hints" aria-live="polite">
          {p.hints.slice(0, shown).map((h, i) => <li key={i}><Lightbulb size={14} /> <span>{h}</span></li>)}
        </ol>
      )}

      {p.children}

      <Modal open={p.paused} onClose={p.onResume} title={t('Paused')}>
        <div className="pl-pause">
          <p className="muted">{t('Take a breath. Your program and code are saved on this device.')}</p>
          <ul className="pl-pause__how">{p.meta.howTo.map((h) => <li key={h}>{t(h)}</li>)}</ul>
          <div className="pl-pause__actions">
            <Button variant="primary" onClick={p.onResume} icon={<Play size={16} />}>{t('Resume')}</Button>
            <Button onClick={() => { p.onRestart(); p.onResume() }} icon={<RefreshCw size={16} />}>{t('Restart level')}</Button>
            <Button variant="ghost" onClick={p.onLevels} icon={<List size={16} />}>{t('All levels')}</Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
