import { useEffect, useRef } from 'react'
import { EditorState, StateEffect, StateField } from '@codemirror/state'
import { Decoration, EditorView, drawSelection, highlightActiveLine, highlightActiveLineGutter, keymap, lineNumbers, type DecorationSet } from '@codemirror/view'
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { HighlightStyle, bracketMatching, indentOnInput, indentUnit, syntaxHighlighting } from '@codemirror/language'
import { autocompletion, closeBrackets, closeBracketsKeymap, completionKeymap, type CompletionContext, type Completion } from '@codemirror/autocomplete'
import { tags as tg } from '@lezer/highlight'
import { python } from '@codemirror/lang-python'
import { javascript } from '@codemirror/lang-javascript'
import type { Lang } from '../engine/validate'

const theme = EditorView.theme({
  '&': { color: '#e8eefc', backgroundColor: 'var(--code-bg)', height: '100%', fontSize: '0.92rem' },
  '&.cm-focused': { outline: '3px solid var(--primary)' },
  '.cm-scroller': { fontFamily: 'var(--font-code, var(--font-mono))', lineHeight: '1.65', overflow: 'auto' },
  '.cm-content': { caretColor: '#fff', padding: '12px 0' },
  '.cm-cursor': { borderLeftColor: '#fff', borderLeftWidth: '2px' },
  '.cm-gutters': { backgroundColor: 'transparent', color: '#5f6b8c', border: 'none', borderInlineEnd: '2px solid #1b2440' },
  '.cm-activeLine': { backgroundColor: 'rgba(140,182,255,0.08)' },
  '.cm-activeLineGutter': { backgroundColor: 'rgba(140,182,255,0.12)', color: '#9fb0d6' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': { backgroundColor: 'rgba(1,95,255,0.45)' },
  '.cm-matchingBracket': { backgroundColor: 'rgba(249,171,0,0.3)', outline: '1px solid #f9ab00' },
  '.cm-tooltip.cm-tooltip-autocomplete': { backgroundColor: '#101a36', border: '2px solid #35d0ff' },
  '.cm-tooltip-autocomplete ul li[aria-selected]': { backgroundColor: '#1d3d86', color: '#fff' },
  '.cm-tooltip-autocomplete ul': { fontFamily: 'var(--font-code, var(--font-mono))' },
  '.cm-completionDetail': { color: '#9fb0d6' },
  '.cm-error-line': { backgroundColor: 'rgba(219,58,47,0.30)', boxShadow: 'inset 4px 0 0 #ff7a70' },
}, { dark: true })

const highlight = HighlightStyle.define([
  { tag: [tg.keyword, tg.controlKeyword, tg.operatorKeyword, tg.definitionKeyword, tg.moduleKeyword], color: '#8cb6ff', fontWeight: '700' },
  { tag: [tg.string, tg.special(tg.string), tg.regexp], color: '#8fdc9d' },
  { tag: [tg.number, tg.bool, tg.null, tg.atom], color: '#ffcf6b' },
  { tag: [tg.comment, tg.lineComment, tg.blockComment], color: '#7b88a8', fontStyle: 'italic' },
  { tag: [tg.function(tg.variableName), tg.function(tg.propertyName), tg.definition(tg.variableName)], color: '#ffb4a8' },
  { tag: [tg.operator, tg.punctuation], color: '#9fb0d6' },
])

/** Marks one line as the error line; any edit clears the mark. */
const setErrorLine = StateEffect.define<number | null>()
const errorField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(deco, tr) {
    let next = tr.docChanged ? Decoration.none : deco
    for (const e of tr.effects) {
      if (!e.is(setErrorLine)) continue
      next = Decoration.none
      if (e.value && e.value >= 1 && e.value <= tr.state.doc.lines) next = Decoration.set([Decoration.line({ class: 'cm-error-line' }).range(tr.state.doc.line(e.value).from)])
    }
    return next
  },
  provide: (f) => EditorView.decorations.from(f),
})

/** Extra completions for the game's own API (e.g. the station commands). The language's normal completions stay on as well. */
export interface ApiCompletion { label: string; detail: string; info: string }
const apiSource = (list: ApiCompletion[]) => (ctx: CompletionContext) => {
  const w = ctx.matchBefore(/[\w.]*/)
  if (!w || (w.from === w.to && !ctx.explicit)) return null
  const options: Completion[] = list.map((c) => ({ label: c.label, detail: c.detail, info: c.info, type: 'function', boost: 5 }))
  return { from: w.from, options, validFor: /^[\w.]*$/ }
}

export function PlayEditor({ value, lang, onChange, onRun, errorLine, label, api }: { value: string; lang: Lang; onChange: (v: string) => void; onRun: () => void; errorLine: number | null; label: string; api?: ApiCompletion[] }) {
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView | null>(null)
  const cb = useRef({ onChange, onRun })
  useEffect(() => { cb.current = { onChange, onRun } })

  useEffect(() => {
    if (!host.current) return
    const v = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: value,
        extensions: [
          lineNumbers(), highlightActiveLineGutter(), highlightActiveLine(), drawSelection(), history(), indentOnInput(), bracketMatching(), closeBrackets(),
          indentUnit.of('    '), EditorState.tabSize.of(4), syntaxHighlighting(highlight), theme, errorField, lang === 'python' ? python() : javascript(),
          autocompletion({ icons: false, maxRenderedOptions: 12 }), ...(api ? [EditorState.languageData.of(() => [{ autocomplete: apiSource(api) }])] : []),
          EditorView.contentAttributes.of({ 'aria-label': label, spellcheck: 'false', autocapitalize: 'off', autocorrect: 'off' }),
          keymap.of([{ key: 'Mod-Enter', run: () => { cb.current.onRun(); return true } }, indentWithTab, ...closeBracketsKeymap, ...completionKeymap, ...defaultKeymap, ...historyKeymap]),
          EditorView.updateListener.of((u) => { if (u.docChanged) cb.current.onChange(u.state.doc.toString()) }),
        ],
      }),
    })
    view.current = v
    return () => { v.destroy(); view.current = null }
  // The editor is created once per mount: `value` is only the initial text, later changes are pushed by the effect below.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang])

  useEffect(() => {
    const v = view.current
    if (v && v.state.doc.toString() !== value) v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: value } })
  }, [value])
  useEffect(() => { view.current?.dispatch({ effects: setErrorLine.of(errorLine) }) }, [errorLine])

  return <div className="pl-editor" ref={host} dir="ltr" />
}
