import { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { Check, Gem, Lock, Play, X } from 'lucide-react'
import '../../../styles/codeverse.css'
import { ButtonLink, Button, ProgressBar } from '../../../components/ui'
import { clearedLevels, isUnlocked, nextLevel } from '../engine/progress'
import { GAMES } from '../games/registry'
import { missionsOfGame } from '../mission/catalog'
import { SKILL_LABEL, type SkillId } from '../mission/skills'
import type { PlaySummary } from '../types'
import { LANDMARKS, REGIONS, STATE_TEXT, gateProgress, landmarkUnlocked, regionProgress, regionOfLandmark, type RegionState } from './regions'
import type { Selection } from './WorldScene'
import type { RegionId } from '../mission/types'

type T = (key: string, vars?: Record<string, string | number>) => string
interface Props {
  summary: PlaySummary
  selection: NonNullable<Selection>
  collected: ReadonlySet<string>
  daily: { region: RegionId; level: number }
  t: T
  onClose: () => void
  onCollect: (id: string) => void
}

const Dots = ({ n }: { n: number }) => <span className="cv-dots" aria-hidden="true">{[1, 2, 3, 4, 5].map((i) => <span key={i} className={`cv-dot ${i <= n ? 'is-on' : ''}`} />)}</span>

/** Details of the selected region or landmark: progress, a preview of every mission, and the ways in. */
export function RegionPanel({ summary, selection, collected, daily, t, onClose, onCollect }: Props) {
  const head = useRef<HTMLHeadingElement>(null)
  useEffect(() => { head.current?.focus({ preventScroll: true }) }, [selection])

  if (selection.kind === 'landmark') {
    const l = LANDMARKS.find((x) => x.id === selection.id)!
    const open = landmarkUnlocked(summary, l)
    const gp = l.gate ? gateProgress(summary, l.gate) : null
    const owner = regionOfLandmark(l)
    return (
      <section className="pcard pcard--pad cv-panel" aria-labelledby="cv-panel-title">
        <div className="cv-panel__head">
          <div><span className="eyebrow">{t('Optional location')}</span><h2 id="cv-panel-title" ref={head} tabIndex={-1}>{t(l.name)}</h2></div>
          <button type="button" className="cv-close" onClick={onClose} aria-label={t('Close')}><X size={18} /></button>
        </div>
        <div className="cv-chip-row">
          <span className={`cv-state ${open ? 'is-in-progress' : 'is-locked'}`}>{open ? t('Open') : t('Locked')}</span>
          {owner && <span className="chip">{t(owner.name)}</span>}
        </div>
        <p>{t(l.blurb)}</p>
        {gp && !open && (
          <>
            <p><Lock size={14} /> {t('To unlock: clear {n} levels of {game}.', { n: gp.goal, game: t(GAMES[l.gate!.game].title) })}</p>
            <ProgressBar value={(gp.value / gp.goal) * 100} label={t('Unlock progress')} />
            <p className="muted mono">{gp.value} / {gp.goal}</p>
          </>
        )}
        <div className="cv-actions">
          {open && l.route && <ButtonLink to={l.route} variant="primary" icon={<Play size={16} />}>{t('Visit')}</ButtonLink>}
          {open && l.shard && (collected.has(l.shard)
            ? <span className="chip chip--done"><Check size={14} /> {t('Shard collected')}</span>
            : <Button variant="primary" icon={<Gem size={16} />} onClick={() => onCollect(l.shard!)}>{t('Collect the shard')}</Button>)}
        </div>
        {l.id === 'byte-factory' && <p className="cv-fine">{t('Bonus area. It never gives learning XP or skill mastery.')}</p>}
        {l.id === 'station-ops' && <p className="cv-fine">{t('Practice missions pay no XP and are saved on this device only.')}</p>}
      </section>
    )
  }

  const def = REGIONS[selection.id]
  const game = GAMES[def.game]
  const prog = regionProgress(summary, def)
  const done = clearedLevels(summary, def.game)
  const missions = missionsOfGame(def.game)
  const skills = [...new Set(missions.flatMap((m) => m.skills))] as SkillId[]
  const after = def.after ? REGIONS[def.after] : null
  const afterNote = after && prog.cleared === 0 && regionProgress(summary, after).state !== 'completed' && regionProgress(summary, after).state !== 'mastered'
  const stateText: Record<RegionState, string> = STATE_TEXT

  return (
    <section className="pcard pcard--pad cv-panel" aria-labelledby="cv-panel-title">
      <div className="cv-panel__head">
        <div><span className="eyebrow">{t(game.title)}</span><h2 id="cv-panel-title" ref={head} tabIndex={-1}>{t(def.name)}</h2></div>
        <button type="button" className="cv-close" onClick={onClose} aria-label={t('Close')}><X size={18} /></button>
      </div>
      <p>{t(def.tagline)}</p>
      <div className="cv-chip-row">
        <span className={`cv-state is-${prog.state}`}>{t(stateText[prog.state])}</span>
        {daily.region === def.id && <span className="chip chip--yellow">{t('DAILY')} · {t('Level')} {daily.level}</span>}
        {skills.map((s) => <span key={s} className="chip">{t(SKILL_LABEL[s])}</span>)}
      </div>
      <ProgressBar value={prog.pct} label={t('{done} of {total} levels cleared', { done: prog.cleared, total: prog.total })} />
      <p className="muted mono">{t('{done} of {total} levels cleared', { done: prog.cleared, total: prog.total })} · {prog.mastered} {t('mastered')}</p>
      {afterNote && <p className="cv-fine">{t('Best played after {name}, but every region is open.', { name: t(after!.name) })}</p>}
      <ol className="cv-missions" aria-label={t('Missions')}>
        {missions.map((m) => {
          const cleared = done.has(m.level!)
          const open = isUnlocked(summary, def.game, m.level!)
          const inner = (
            <>
              <span aria-hidden="true">{cleared ? <Check size={18} /> : open ? m.level : <Lock size={16} />}</span>
              <span><strong>{t(m.title)}</strong><small>{m.skills.slice(0, 3).map((s) => t(SKILL_LABEL[s])).join(' · ')}</small></span>
              <Dots n={m.difficulty} />
            </>
          )
          const label = `${t('Level')} ${m.level}: ${t(m.title)}${cleared ? ` (${t('cleared')})` : open ? '' : ` (${t('Locked')})`}`
          return <li key={m.id}>{open
            ? <Link className={`cv-mission ${cleared ? 'is-done' : ''}`} to={`/app/play/${def.game}/${m.level}`} aria-label={label}>{inner}</Link>
            : <div className="cv-mission is-locked" aria-label={label}>{inner}</div>}</li>
        })}
      </ol>
      <div className="cv-actions">
        <ButtonLink to={`/app/play/${def.game}/${nextLevel(summary, def.game)}`} variant="primary" icon={<Play size={16} />}>{prog.cleared === 0 ? t('Enter {name}', { name: t(def.name) }) : prog.cleared >= prog.total ? t('Replay a level') : t('Continue')}</ButtonLink>
        <ButtonLink to={`/app/play/${def.game}`}>{t('All levels')}</ButtonLink>
      </div>
    </section>
  )
}
