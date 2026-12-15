import { useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import '../../../styles/codeverse.css'

const KEY = 'forked.play.editorHeight'
const MIN = 200, MAX = 720
const read = () => { try { const v = Number(localStorage.getItem(KEY)); return v >= MIN && v <= MAX ? v : null } catch { return null } }

/** Lets the player resize the editor (drag the handle, or focus it and use the arrow keys). The size is remembered on this device. */
export function EditorFrame({ children, label }: { children: ReactNode; label: string }) {
  const [h, setH] = useState<number | null>(read)
  const drag = useRef<{ y: number; h: number } | null>(null)
  const set = (v: number) => { const n = Math.round(Math.min(MAX, Math.max(MIN, v))); setH(n); try { localStorage.setItem(KEY, String(n)) } catch { /* not remembered */ } }
  const current = (el: HTMLElement) => h ?? (el.parentElement?.querySelector('.pl-editor')?.clientHeight ?? 340)
  const down = (e: PointerEvent<HTMLDivElement>) => { drag.current = { y: e.clientY, h: current(e.currentTarget) }; e.currentTarget.setPointerCapture(e.pointerId) }
  const move = (e: PointerEvent<HTMLDivElement>) => { if (drag.current) set(drag.current.h + e.clientY - drag.current.y) }
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 80 : 24
    if (e.key === 'ArrowDown') { e.preventDefault(); set(current(e.currentTarget) + step) } else if (e.key === 'ArrowUp') { e.preventDefault(); set(current(e.currentTarget) - step) }
  }
  return (
    <div style={h ? ({ '--pl-editor-h': `${h}px` } as React.CSSProperties) : undefined}>
      {children}
      <div className="pl-resize" role="separator" aria-orientation="horizontal" aria-label={label} aria-valuemin={MIN} aria-valuemax={MAX} aria-valuenow={h ?? undefined} tabIndex={0}
        onPointerDown={down} onPointerMove={move} onPointerUp={() => { drag.current = null }} onPointerCancel={() => { drag.current = null }} onKeyDown={key} />
    </div>
  )
}
