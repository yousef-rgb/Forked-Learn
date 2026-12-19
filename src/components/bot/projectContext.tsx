import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { collectProjects, type Project } from '../../utils/project'
import type { BuildView } from '../../utils/autoContinue'

/**
 * Projects of the open conversation. `resolve` returns a project merged with every earlier project of the same name (the AI updates a
 * project by sending only the changed files). The user's own edits are kept in this browser, per conversation; an edit is dropped
 * automatically when the AI later rewrites the same file, so a newer answer is never hidden by an old edit.
 */
interface Edit { base: string; text: string }
type Edits = Record<string, Record<string, Edit>>
interface Ctx {
  resolve: (id: string) => Project | undefined
  edits: Edits
  setEdit: (projectKey: string, path: string, base: string, text: string) => void
  resetEdit: (projectKey: string, path: string) => void
  /** Asks the AI to finish a cut-off project: a hidden continue turn that grows message `msgId` (undefined while a reply is already being written). */
  onContinue?: (projectName: string, msgId: string) => void
  /** Progress of the project build that grows message `msgId`; undefined when none ran in this session. */
  build?: (msgId: string) => BuildView | undefined
  /** Stops the running build (and any in-flight request). */
  onStopBuild?: () => void
  /** Every project of the conversation, merged, with the message that holds its newest block. */
  projects: ProjectEntry[]
}
export interface ProjectEntry { key: string; name: string; msgId: string; /** id for ProjectCard / resolve */ id: string; project: Project }
const C = createContext<Ctx | null>(null)
export const useProjects = () => useContext(C)

const storeKey = (convId: string) => `forkedai:project-edits:${convId}`
const MAX_STORED = 600_000
const load = (convId: string): Edits => { try { return JSON.parse(localStorage.getItem(storeKey(convId)) ?? '{}') as Edits } catch { return {} } }
const save = (convId: string, e: Edits) => { try { const s = JSON.stringify(e); if (s.length < MAX_STORED) localStorage.setItem(storeKey(convId), s) } catch { /* private mode / quota: edits stay in memory */ } }

interface ProviderProps {
  convId: string; messages: { id: string; role: string; text?: string }[]; children: ReactNode
  onContinue?: (projectName: string, msgId: string) => void
  builds?: Record<string, BuildView>; onStopBuild?: () => void
}
export function ProjectsProvider({ convId, messages, onContinue, builds, onStopBuild, children }: ProviderProps) {
  const [edits, setEdits] = useState<Edits>(() => load(convId))
  useEffect(() => { setEdits(load(convId)) }, [convId])
  const projects = useMemo(() => collectProjects(messages), [messages])
  const resolve = useCallback((id: string) => projects.get(id), [projects])
  const build = useCallback((msgId: string) => builds?.[msgId], [builds])
  const entries = useMemo<ProjectEntry[]>(() => {
    const last = new Map<string, ProjectEntry>() // collectProjects keeps message order, so the last block of a name is its newest, fully merged state
    for (const [id, project] of projects) {
      if (project.source !== 'tagged') continue
      last.set(project.key, { key: project.key, name: project.name, msgId: id.slice(0, id.lastIndexOf('#')), id, project })
    }
    return [...last.values()]
  }, [projects])
  const setEdit = useCallback((key: string, path: string, base: string, text: string) => {
    setEdits((prev) => { const next = { ...prev, [key]: { ...prev[key], [path]: { base, text } } }; save(convId, next); return next })
  }, [convId])
  const resetEdit = useCallback((key: string, path: string) => {
    setEdits((prev) => { const rest = { ...prev[key] }; delete rest[path]; const next = { ...prev, [key]: rest }; save(convId, next); return next })
  }, [convId])
  const value = useMemo(() => ({ resolve, edits, setEdit, resetEdit, onContinue, build, onStopBuild, projects: entries }), [resolve, edits, setEdit, resetEdit, onContinue, build, onStopBuild, entries])
  return <C.Provider value={value}>{children}</C.Provider>
}
