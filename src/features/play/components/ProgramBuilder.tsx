import { ArrowUp, GitBranch, Hand, Minus, Plus, RefreshCw, Repeat, RotateCcw, RotateCw, X } from 'lucide-react'
import type { KeyboardEvent, ReactNode } from 'react'
import { useI18n } from '../../../i18n'
import { addCommand, countBlocks, makeCommand, patchCommand, removeCommand, zoneList, type Cmd, type CmdKind, type Cond, type GridLevel, type Path, type Zone } from '../engine/grid'

const same = (a: Path | null, b: Path) => !!a && a.length === b.length && a.every((x, i) => x === b[i])
export const COND_LABEL: Record<Cond, string> = { clear: 'path ahead is clear', wall: 'wall ahead', item: 'item here', goal: 'on the goal', notgoal: 'not on the goal' }
const KIND: Record<CmdKind, { label: string; icon: ReactNode; key?: string }> = {
  F: { label: 'Move forward', icon: <ArrowUp size={18} />, key: 'ArrowUp' },
  L: { label: 'Turn left', icon: <RotateCcw size={18} />, key: 'ArrowLeft' },
  R: { label: 'Turn right', icon: <RotateCw size={18} />, key: 'ArrowRight' },
  C: { label: 'Collect', icon: <Hand size={18} />, key: 'c' },
  REP: { label: 'Repeat', icon: <Repeat size={18} /> },
  IF: { label: 'If / else', icon: <GitBranch size={18} /> },
  WHILE: { label: 'While', icon: <RefreshCw size={18} /> },
}
export const KEY_TO_KIND: Record<string, CmdKind> = { ArrowUp: 'F', ArrowLeft: 'L', ArrowRight: 'R', c: 'C', C: 'C' }

interface Props {
  level: GridLevel
  program: Cmd[]
  onChange: (p: Cmd[]) => void
  zone: Zone
  onZone: (z: Zone) => void
  /** the command being executed right now (animation highlight) */
  activePath: Path | null
  locked: boolean
  /** Ctrl/Cmd + Enter */
  onRun: () => void
}

export function ProgramBuilder({ level, program, onChange, zone, onZone, activePath, locked, onRun }: Props) {
  const { t } = useI18n()
  const used = countBlocks(program)
  const full = level.slots !== null && used >= level.slots

  const commit = (next: Cmd[], nextZone: Zone = zone) => {
    onChange(next)
    onZone(zoneList(next, nextZone) ? nextZone : [])
  }
  const add = (kind: CmdKind) => {
    if (locked || full) return
    const target = zoneList(program, zone) ? zone : []
    const idx = (zoneList(program, target) ?? program).length
    const next = addCommand(program, target, makeCommand(kind, level.conds))
    // adding a container moves the cursor inside it, so the next tap fills it
    commit(next, kind === 'REP' || kind === 'WHILE' ? [...target, idx, 'body'] : kind === 'IF' ? [...target, idx, 'then'] : target)
  }

  /** Keyboard: arrows add Move/Turn, C adds Collect, Backspace removes the last command of the active block, Ctrl/Cmd+Enter runs. */
  const onKey = (e: KeyboardEvent<HTMLElement>) => {
    if ((e.target as HTMLElement).tagName === 'SELECT' || e.altKey) return
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); onRun(); return }
    if (e.ctrlKey || e.metaKey) return
    const kind = KEY_TO_KIND[e.key]
    if (kind && level.allow.includes(kind)) { e.preventDefault(); add(kind); return }
    if (e.key === 'Backspace' && !locked) {
      const target = zoneList(program, zone) ? zone : []
      const len = (zoneList(program, target) ?? []).length
      if (len > 0) { e.preventDefault(); commit(removeCommand(program, [...target, len - 1]), target) }
    }
  }

  const renderList = (cmds: Cmd[], z: Zone): ReactNode => {
    const active = same(zone, z) || (zone.length === 0 && z.length === 0)
    return (
      <ol className={`pl-seq ${active ? 'is-target' : ''}`}>
        {cmds.map((c, i) => <li key={i}>{renderBlock(c, [...z, i])}</li>)}
        <li>
          <button type="button" className={`pl-slot ${active ? 'is-target' : ''}`} onClick={() => onZone(z)} disabled={locked} aria-pressed={active}
            aria-label={z.length ? t('Add commands inside this block') : t('Add commands to the end of the program')}>
            {active ? <><Plus size={14} /> {t('New commands go here')}</> : t('Add here')}
          </button>
        </li>
      </ol>
    )
  }

  const condSelect = (path: Path, c: Cond) => (
    <select className="pl-select" value={c} disabled={locked} aria-label={t('Condition')} onChange={(e) => commit(patchCommand(program, path, { c: e.target.value as Cond }))}>
      {level.conds.map((x) => <option key={x} value={x}>{t(COND_LABEL[x])}</option>)}
    </select>
  )
  const remove = (path: Path) => (
    <button type="button" className="pl-x" onClick={() => commit(removeCommand(program, path))} disabled={locked} aria-label={t('Remove block')}><X size={14} /></button>
  )

  const renderBlock = (c: Cmd, path: Path): ReactNode => {
    const run = same(activePath, path) ? 'is-running' : ''
    if (c.t === 'REP') {
      return (
        <div className="pl-block pl-block--rep">
          <div className="pl-block__head">
            <Repeat size={16} /> <span>{t('Repeat')}</span>
            <button type="button" className="pl-step" disabled={locked || c.n <= 1} onClick={() => commit(patchCommand(program, path, { n: c.n - 1 }))} aria-label={t('Fewer times')}><Minus size={12} /></button>
            <strong className="mono" aria-live="polite">{c.n}</strong>
            <button type="button" className="pl-step" disabled={locked || c.n >= 99} onClick={() => commit(patchCommand(program, path, { n: c.n + 1 }))} aria-label={t('More times')}><Plus size={12} /></button>
            <span>{t('times')}</span>{remove(path)}
          </div>
          {renderList(c.body, [...path, 'body'])}
        </div>
      )
    }
    if (c.t === 'WHILE') {
      return (
        <div className="pl-block pl-block--while">
          <div className="pl-block__head"><RefreshCw size={16} /> <span>{t('While')}</span>{condSelect(path, c.c)}{remove(path)}</div>
          {renderList(c.body, [...path, 'body'])}
        </div>
      )
    }
    if (c.t === 'IF') {
      return (
        <div className="pl-block pl-block--if">
          <div className="pl-block__head"><GitBranch size={16} /> <span>{t('If')}</span>{condSelect(path, c.c)}{remove(path)}</div>
          {renderList(c.then, [...path, 'then'])}
          <div className="pl-block__else">{t('Else')}</div>
          {renderList(c.else, [...path, 'else'])}
        </div>
      )
    }
    return <div className={`pl-block pl-block--cmd ${run}`}>{KIND[c.t].icon}<span>{t(KIND[c.t].label)}</span>{remove(path)}</div>
  }

  return (
    <section className="pl-builder" aria-label={t('Your program')} onKeyDown={onKey}>
      <div className="pl-palette" role="group" aria-label={t('Commands')}>
        {level.allow.map((k) => (
          <button key={k} type="button" className="pl-cmd" disabled={locked || full} onClick={() => add(k)} aria-keyshortcuts={KIND[k].key} title={KIND[k].key ? `${t(KIND[k].label)} (${KIND[k].key === 'c' ? 'C' : KIND[k].key})` : t(KIND[k].label)}>
            {KIND[k].icon}<span>{t(KIND[k].label)}</span>
          </button>
        ))}
      </div>
      <div className="pl-meter mono" role="status" aria-live="polite">
        {level.slots === null ? t('{n} blocks', { n: used }) : t('{n} / {max} blocks', { n: used, max: level.slots })}
        {full && <strong> · {t('Block limit reached')}</strong>}
      </div>
      <div className="pl-program" role="group" aria-label={t('Program')}>
        {program.length === 0 && <p className="muted pl-empty">{t('Tap a command above to start building your program.')}</p>}
        {renderList(program, [])}
      </div>
    </section>
  )
}
