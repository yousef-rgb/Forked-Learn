import { Flame } from 'lucide-react'
import '../../../styles/codeverse.css'
import { Card, ProgressBar } from '../../../components/ui'
import { ACHIEVEMENTS, type playerLevel } from '../config'
import { playStreak } from '../engine/progress'
import { SKILL_LABEL } from '../mission/skills'
import { computeMastery, TIER_NAME } from '../progression/mastery'
import { Sprite } from '../components/Sprite'
import type { PlaySummary } from '../types'
import { BEACONS, REGION_LIST, SHARDS, regionProgress, worldCompletion, type Beacon } from './regions'

type T = (key: string, vars?: Record<string, string | number>) => string
interface Props {
  t: T
  name: string
  summary: PlaySummary
  level: ReturnType<typeof playerLevel>
  playXp: number
  learningXp: number
  shards: number
  beacon: Beacon
  practiceDone: number
  onBeacon: (id: string) => void
}

/** The player's passport: identity, world completion, region progress, skill mastery (verified results only), collectibles and daily activity. */
export function Passport({ t, name, summary, level, playXp, learningXp, shards, beacon, practiceDone, onBeacon }: Props) {
  const mastery = computeMastery(summary)
  const streak = playStreak(summary.days)
  return (
    <Card className="cv-passport" as="section" aria-label={t('Player passport')}>
      <div className="cv-id">
        <div className="cv-id__row">
          <div className="cv-avatar" aria-hidden="true"><svg viewBox="0 0 24 24" width="48" height="48"><Sprite name="hero" x={0} y={0} size={24} /></svg></div>
          <div>
            <h2 className="pl-h2" style={{ margin: 0 }}>{name}</h2>
            <span className="chip chip--blue">{t('LV')} {level.level} · {t(level.title)}</span>
          </div>
        </div>
        <ProgressBar value={level.pct} label={t('Progress to the next level')} />
        <dl className="cv-stats">
          <div><dt>{t('Play XP')}</dt><dd>{playXp.toLocaleString()}</dd></div>
          <div><dt>{t('Learning XP')}</dt><dd>{learningXp.toLocaleString()}</dd></div>
          <div><dt>{t('World completion')}</dt><dd>{worldCompletion(summary)}%</dd></div>
          <div><dt>{t('Achievements')}</dt><dd>{summary.achievements.length} / {ACHIEVEMENTS.length}</dd></div>
          <div><dt>{t('Daily challenges')}</dt><dd>{summary.dailiesDone}</dd></div>
          <div><dt>{t('Day streak')}</dt><dd><Flame size={14} aria-hidden="true" /> {streak}</dd></div>
        </dl>
        <h3 className="pl-h2" style={{ fontSize: '1rem' }}>{t('Regions')}</h3>
        <ul className="cv-skills">
          {REGION_LIST.map((r) => { const p = regionProgress(summary, r); return <li key={r.id} className="cv-skill"><b>{t(r.name)}</b><ProgressBar small value={p.pct} label={t(r.name)} /><small>{p.cleared}/{p.total}</small></li> })}
        </ul>
      </div>
      <div className="cv-id">
        <h3 className="pl-h2" style={{ fontSize: '1rem', margin: 0 }}>{t('Skill mastery')}</h3>
        <p className="cv-fine">{t('Mastery comes only from levels you cleared, and how cleanly you cleared them. XP, time and bonus games never change it.')}</p>
        <ul className="cv-skills">
          {mastery.map((m) => (
            <li key={m.skill} className="cv-skill">
              <b>{t(SKILL_LABEL[m.skill])}</b>
              <ProgressBar small value={m.pct} done={m.tier === 4} label={`${t(SKILL_LABEL[m.skill])}: ${t(TIER_NAME[m.tier])}`} />
              <small>{t(TIER_NAME[m.tier])} · {m.cleared}/{m.total}</small>
            </li>
          ))}
        </ul>
        <p className="cv-fine">{t('Practice missions finished on this device: {n}. They are not counted as verified mastery.', { n: practiceDone })}</p>
        <h3 className="pl-h2" style={{ fontSize: '1rem', margin: 0 }}>{t('Collectibles')}: {shards} / {SHARDS.length}</h3>
        <div className="cv-beacons" role="group" aria-label={t('Choose your map beacon')}>
          {BEACONS.map((b) => (
            <button key={b.id} type="button" className="cv-beacon" aria-pressed={beacon.id === b.id} disabled={shards < b.need} onClick={() => onBeacon(b.id)}>
              <i style={{ background: b.color }} aria-hidden="true" />{t(b.name)}{shards < b.need ? ` · ${b.need} ${t('shards')}` : ''}
            </button>
          ))}
        </div>
        <p className="cv-fine">{t('Shards are cosmetic and saved on this device only. They never replace achievements.')}</p>
      </div>
    </Card>
  )
}
