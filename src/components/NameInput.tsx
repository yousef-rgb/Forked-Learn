import { useLayoutEffect, useRef, type InputHTMLAttributes } from 'react'
import { NAME_MAX, sanitizeName } from '../utils/name'

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> & {
  value: string
  onValueChange: (v: string) => void
}

/**
 * Text input for a person's name. It silently drops digits and symbols while the person types, keeps the caret exactly where
 * it was (so typing in the middle of the name is not interrupted), never loses focus between letters, and does not touch the
 * text while an IME composition is in progress.
 */
export function NameInput({ value, onValueChange, className = 'input', ...rest }: Props) {
  const ref = useRef<HTMLInputElement>(null)
  const caret = useRef<number | null>(null)
  const composing = useRef(false)

  // After React writes a (possibly filtered) value, put the caret back where the person was typing.
  useLayoutEffect(() => {
    const el = ref.current
    if (el && caret.current !== null && document.activeElement === el) el.setSelectionRange(caret.current, caret.current)
    caret.current = null
  }, [value])

  const commit = (el: HTMLInputElement) => {
    const raw = el.value
    const pos = el.selectionStart ?? raw.length
    const next = sanitizeName(raw)
    // caret = length of the sanitized text before the old caret position
    caret.current = sanitizeName(raw.slice(0, pos)).length
    if (next === value && raw !== next) {
      // Nothing changed after filtering (e.g. a digit was typed): React would not re-render, so restore the DOM text by hand.
      const keep = Math.min(caret.current, next.length)
      el.value = next
      el.setSelectionRange(keep, keep)
      caret.current = null
      return
    }
    onValueChange(next)
  }

  return (
    <input
      {...rest}
      ref={ref}
      className={className}
      type="text"
      inputMode="text"
      autoComplete={rest.autoComplete ?? 'name'}
      autoCapitalize="words"
      spellCheck={false}
      maxLength={NAME_MAX}
      value={value}
      onCompositionStart={() => { composing.current = true }}
      onCompositionEnd={(e) => { composing.current = false; commit(e.currentTarget) }}
      onChange={(e) => { if (composing.current) onValueChange(e.target.value); else commit(e.currentTarget) }}
      onBlur={(e) => { onValueChange(sanitizeName(e.target.value).trim()); rest.onBlur?.(e) }}
    />
  )
}
