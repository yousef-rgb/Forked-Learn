import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Check, ChevronDown, ChevronUp, Copy, Download, FileCode2, SquareTerminal } from 'lucide-react'
import { highlightCode } from '../../utils/highlight'
import { languageFamily } from '../../utils/fileTypes'
import { useI18n } from '../../i18n'
import { downloadText } from '../../utils/download'
import { guessFileName, lineCount } from '../../utils/codeFiles'

const RUNNABLE: Record<string, 'python' | 'javascript'> = { py: 'python', python: 'python', js: 'javascript', javascript: 'javascript', mjs: 'javascript', node: 'javascript' }
/** Longer than this and a finished block folds into a compact card (the Download / Copy buttons stay in reach). */
const FOLD_AFTER = 14

interface Props { lang: string; info: string; code: string; index: number; /** the answer is still being written */ live: boolean }

/**
 * A code block the AI wrote, shown as a file card: name + language + line count, with Download / Copy / Run always on the header.
 * While it is being written it is a small live window (so the chat does not grow while you read); when it is finished a long block
 * folds up, and the header stays pinned while you scroll inside it, so you never have to scroll the chat to find the buttons.
 */
export function CodeCard({ lang, info, code, index, live }: Props) {
  const { t } = useI18n()
  const nav = useNavigate()
  const [copied, setCopied] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const body = useRef<HTMLDivElement>(null)
  const family = languageFamily(lang)
  const runnable = RUNNABLE[lang.toLowerCase()]
  const lines = lineCount(code)
  const name = guessFileName(lang, code, index, info)
  const folded = !live && lines > FOLD_AFTER && !expanded

  // follow the newest line while the code is being written
  useEffect(() => { const el = body.current; if (live && el) el.scrollTop = el.scrollHeight }, [code, live])

  const copy = async () => { try { await navigator.clipboard.writeText(code); setCopied(true); window.setTimeout(() => setCopied(false), 1500) } catch { /* clipboard blocked */ } }

  return (
    <div className={`codeblock md-fence cc ${live ? 'is-live is-open' : ''} ${folded ? 'is-folded' : ''}`} dir="ltr">
      <div className="codeblock__bar cc__bar">
        <span className="cc__name" title={name}>
          {live ? <span className="spinner cc__spin" aria-hidden="true" /> : <FileCode2 size={14} />}
          <b>{name}</b>
          <small>{live ? t('Writing code…') : `${lang || 'code'} · ${lines} ${t('lines')}`}</small>
        </span>
        <span className="md-fence__tools">
          {runnable && !live && <button type="button" className="linkbtn md-fence__btn" onClick={() => nav('/app/code', { state: { code, lang: runnable, run: true } })} aria-label={t('Run in Code Lab')}><SquareTerminal size={14} /> <span>{t('Run')}</span></button>}
          <button type="button" className="linkbtn md-fence__btn" onClick={copy} aria-label={t('Copy code')}>{copied ? <Check size={14} /> : <Copy size={14} />} <span>{copied ? t('Copied') : t('Copy')}</span></button>
          {!live && <button type="button" className="linkbtn md-fence__btn cc__dl" onClick={() => downloadText(code, name)} aria-label={t('Download {name}', { name })}><Download size={14} /> <span>{t('Download')}</span></button>}
          {!live && lines > FOLD_AFTER && <button type="button" className="linkbtn md-fence__btn" onClick={() => setExpanded((v) => !v)} aria-expanded={expanded} aria-label={expanded ? t('Fold code') : t('Show all code')}>{expanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}</button>}
        </span>
      </div>
      <div className="cc__body" ref={body}>
        <pre><code dangerouslySetInnerHTML={{ __html: highlightCode(code, family) }} /></pre>
        {folded && <button type="button" className="cc__more" onClick={() => setExpanded(true)}>{t('Show all {n} lines', { n: lines })} <ChevronDown size={14} /></button>}
      </div>
    </div>
  )
}
