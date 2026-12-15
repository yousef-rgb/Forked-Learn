import '../../../styles/codeverse.css'
import { BUG_CATEGORIES } from '../mission/catalog'

type T = (key: string, vars?: Record<string, string | number>) => string
interface Props { t: T; answer: string; ran: boolean; picked: string | null; onPick: (c: string) => void; edited: boolean; tested: boolean; passed: boolean }

/**
 * Bug Hunter's investigation: run it, form a hypothesis, edit, test, restore. The hypothesis does not gate anything and never touches XP;
 * it makes the player decide WHAT KIND of bug they are looking at before they hunt for the line, and the red line marker in the editor only
 * appears once they have committed to one.
 */
export function Investigation({ t, answer, ran, picked, onPick, edited, tested, passed }: Props) {
  const done = [ran, picked !== null, edited, tested, passed]
  const now = done.findIndex((d) => !d)
  const names = ['Run it', 'Form a hypothesis', 'Edit the code', 'Test the fix', 'Restore the system']
  return (
    <section className="cv-invest pcard pcard--pad" aria-label={t('Investigation')}>
      <h3 style={{ margin: 0 }}>{t('Investigation')}</h3>
      <ol className="cv-steps">{names.map((n, i) => <li key={n} className={done[i] ? 'is-done' : i === now ? 'is-now' : ''} aria-current={i === now ? 'step' : undefined}>{t(n)}</li>)}</ol>
      {!ran && <p className="muted">{t('Start by running the broken program and reading what it says.')}</p>}
      {ran && (
        <>
          <p><strong>{t('What kind of bug do you think this is?')}</strong></p>
          <div className="cv-choices" role="group" aria-label={t('Bug categories')}>
            {BUG_CATEGORIES.map((c) => {
              const state = picked === c ? (c === answer ? 'is-right' : 'is-wrong') : ''
              return <button key={c} type="button" className={`cv-choice ${state}`} aria-pressed={picked === c} disabled={picked === answer} onClick={() => onPick(c)}>{t(c)}</button>
            })}
          </div>
          {picked !== null && <p role="status">{picked === answer ? t('Good call. Now find where it happens: the faulty line is marked in the editor.') : t('Not quite. Read the output again, then try another idea.')}</p>}
        </>
      )}
    </section>
  )
}
