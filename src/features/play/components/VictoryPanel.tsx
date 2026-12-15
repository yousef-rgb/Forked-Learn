import { ArrowRight, List, RefreshCw, Trophy } from 'lucide-react'
import { useI18n } from '../../../i18n'
import { Button } from '../../../components/ui'
import { ACHIEVEMENTS } from '../config'
import type { SubmitOutcome } from '../store/PlayProvider'
import { Stars } from './Stars'

interface Props {
  outcome: SubmitOutcome | null
  submitting: boolean
  stars: number | null
  explain: string
  hasNext: boolean
  onNext: () => void
  onReplay: () => void
  onLevels: () => void
  onRetrySend: () => void
}

/** Shown after a win. Rewards come from the server's answer, never from the browser's own arithmetic. */
export function VictoryPanel({ outcome, submitting, stars, explain, hasNext, onNext, onReplay, onLevels, onRetrySend }: Props) {
  const { t } = useI18n()
  const done = outcome?.kind === 'done' ? outcome.result : null
  return (
    <section className="pl-victory pcard pcard--pad" aria-live="polite" role="status">
      <div className="pl-victory__head">
        <Trophy size={28} />
        <div>
          <h2>{done?.firstClear === false ? t('Cleared again!') : t('Level cleared!')}</h2>
          {stars ? <Stars value={stars} label={t('{n} of 3 stars', { n: stars })} /> : null}
        </div>
      </div>
      <p className="pl-victory__learn"><strong>{t('What you learned')}</strong> {explain}</p>

      {submitting && <p className="muted">{t('Saving your reward…')}</p>}
      {done && (
        <div className="pl-xp">
          {done.lines.length === 0 ? <p className="muted">{t('No new XP: you already earned the rewards for this level. Try the next one!')}</p> : (
            <ul className="pl-xp__list">
              {done.lines.map((l) => <li key={l.key}><span>{t(l.label)}</span><strong className="mono">+{l.xp} XP</strong></li>)}
              <li className="pl-xp__total"><span>{t('Total')}</span><strong className="mono">+{done.xpGained} XP</strong></li>
            </ul>
          )}
          {done.newAchievements.map((id) => { const a = ACHIEVEMENTS.find((x) => x.id === id); return a ? <p key={id} className="chip chip--done">★ {t('Achievement unlocked')}: {t(a.title)}</p> : null })}
        </div>
      )}
      {outcome?.kind === 'queued' && <p className="pl-note">{t('You are offline. Your result is saved on this device and will be sent automatically when you are back online.')}</p>}
      {outcome?.kind === 'error' && (
        <div className="pl-note pl-note--err" role="alert">
          <p>{outcome.error.kind === 'not-installed' ? t('The Play Area database is not set up yet. Ask the site owner to run the Play Area SQL migration.') : outcome.error.kind === 'auth' ? t('Please sign in again to save your reward.') : t('We could not save your reward. Your solution is still correct.')}</p>
          {outcome.error.kind !== 'not-installed' && <Button size="sm" onClick={onRetrySend} icon={<RefreshCw size={14} />}>{t('Try again')}</Button>}
        </div>
      )}

      <div className="pl-victory__actions">
        {hasNext && <Button variant="primary" onClick={onNext} icon={<ArrowRight size={16} />}>{t('Next level')}</Button>}
        <Button onClick={onReplay} icon={<RefreshCw size={16} />}>{t('Play again')}</Button>
        <Button variant="ghost" onClick={onLevels} icon={<List size={16} />}>{t('All levels')}</Button>
      </div>
    </section>
  )
}
