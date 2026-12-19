import { useCallback, useMemo, useState } from 'react'
import { Code2, Eye, Hammer, Plus, Square } from 'lucide-react'
import { Button } from '../components/ui'
import { ProjectsProvider, useProjects } from '../components/bot/projectContext'
import { ProjectCard } from '../components/bot/ProjectCard'
import { ProjectPreview, canPreview } from '../components/bot/ProjectPreview'
import { BuildStatus } from '../components/bot/BuildStatus'
import { useAuth } from '../store/auth'
import { useToast } from '../store/toast'
import { useBot, type SendOpts } from '../store/useBot'
import { useI18n } from '../i18n'
import { stripProjects } from '../utils/project'

type Bot = ReturnType<typeof useBot>
const IDEAS = [
  'A professional portfolio website for a front-end developer: hero, about, skills, projects with details, experience timeline, testimonials, contact form, dark/light mode',
  'A SaaS landing page with pricing, features, FAQ, testimonials and a sign-up form',
  'A restaurant website with an animated menu, gallery, table booking form and map section',
  'A personal blog with article pages, categories, search and a newsletter form',
]
const OPTS: SendOpts = { mode: 'chat', width: 1024, height: 1024, enhance: false, quality: 'balanced' }

/** AI Builder: a workspace made for creating whole projects (prompt → plan → files → live preview), separate from the chat. */
export default function ProjectStudio() {
  const { user, userId } = useAuth()
  const { toast } = useToast()
  const { t } = useI18n()
  const notify = useCallback((title: string, body?: string) => toast({ kind: 'error', title: t(title), body: body ? t(body) : undefined }), [toast, t])
  const bot = useBot(userId, (user?.email ?? 'guest').toLowerCase(), notify, { alwaysBuild: true })
  const { resumeBuild, cancelChat } = bot
  const onContinue = useCallback((_n: string, msgId: string) => { resumeBuild(msgId) }, [resumeBuild])
  return (
    <ProjectsProvider convId={bot.activeId} messages={bot.msgs} onContinue={bot.chatBusy ? undefined : onContinue} builds={bot.builds} onStopBuild={cancelChat}>
      <div className="toolpage"><Studio bot={bot} /></div>
    </ProjectsProvider>
  )
}

function Studio({ bot }: { bot: Bot }) {
  const { t } = useI18n()
  const ctx = useProjects()
  const [text, setText] = useState('')
  const [tab, setTab] = useState<'preview' | 'code'>('preview')
  const entry = ctx?.projects.at(-1)
  const live = bot.chatBusy || bot.building
  const requests = useMemo(() => bot.msgs.filter((m) => m.role === 'user' && m.text?.trim()).map((m) => ({ id: m.id, text: m.text!.trim() })), [bot.msgs])
  const lastAi = useMemo(() => [...bot.msgs].reverse().find((m) => m.role === 'ai'), [bot.msgs])
  const notes = lastAi?.text ? stripProjects(lastAi.text).trim().slice(0, 700) : ''
  const edits = entry ? ctx?.edits[entry.key] : undefined
  const files = useMemo(() => (entry?.project.files ?? []).map((f) => { const e = edits?.[f.path]; return e && e.base === f.content ? { ...f, content: e.text } : f }), [entry, edits])
  const hasProject = !!entry
  const previewable = canPreview(files)

  const submit = async () => {
    const msg = text.trim()
    if (!msg || (bot.chatBusy && !bot.building)) return
    const ok = await bot.send(msg, [], OPTS)
    if (ok) { setText(''); setTab('preview') }
  }
  const onKey = (e: React.KeyboardEvent) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.nativeEvent.isComposing) { e.preventDefault(); void submit() } }
  const recent = bot.convs.slice(0, 12)

  return (
    <div className="bd">
      <section className="bd-side" aria-label={t('Describe your project')}>
        <header className="bd-head">
          <span className="bd-title"><Hammer size={18} aria-hidden="true" /> <b>{t('AI Builder')}</b></span>
          <span className="bd-tools">
            {recent.length > 1 && (
              <select className="input bd-select" aria-label={t('Open a project')} value={bot.activeId} onChange={(e) => void bot.openConversation(e.target.value)}>
                {!recent.some((c) => c.id === bot.activeId) && <option value={bot.activeId}>{t('New project')}</option>}
                {recent.map((c) => <option key={c.id} value={c.id}>{c.title || t('Untitled')}</option>)}
              </select>
            )}
            <button type="button" className="icon-btn" onClick={() => bot.newChat()} disabled={bot.chatBusy && !bot.building} aria-label={t('New project')} title={t('New project')}><Plus size={17} /></button>
          </span>
        </header>
        {requests.length > 0 && (
          <ol className="bd-reqs" aria-label={t('Your requests')}>{requests.map((r) => <li key={r.id} dir="auto">{r.text.length > 180 ? `${r.text.slice(0, 180)}…` : r.text}</li>)}</ol>
        )}
        {entry && <BuildStatus project={entry.project} msgId={entry.msgId} live={live} />}
        {notes && !live && <p className="bd-notes" dir="auto">{notes}</p>}
        {!hasProject && !live && (
          <div className="bd-ideas">
            <small>{t('Try an idea')}</small>
            {IDEAS.map((i) => <button key={i} type="button" className="bd-idea" onClick={() => setText(i)} dir="auto">{t(i)}</button>)}
          </div>
        )}
        <div className="bd-compose">
          <textarea className="input" dir="auto" rows={5} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={onKey} maxLength={8000}
            placeholder={hasProject ? t('Describe a change: "make the hero bigger", "add a pricing page"…') : t('Describe the project you want. The more detail, the better the result.')} aria-label={t('Describe your project')} />
          <div className="bd-actions">
            <small>{t('Ctrl + Enter to send')}</small>
            {bot.chatBusy
              ? <Button variant="ink" onClick={bot.cancelChat} icon={<Square size={14} fill="currentColor" />}>{t('Stop')}</Button>
              : <Button variant="primary" onClick={() => void submit()} disabled={!text.trim()} icon={<Hammer size={16} />}>{hasProject ? t('Apply change') : t('Build project')}</Button>}
          </div>
        </div>
      </section>

      <section className="bd-main" aria-label={t('Project workspace')}>
        <div className="bd-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={tab === 'preview'} className={tab === 'preview' ? 'is-on' : ''} onClick={() => setTab('preview')}><Eye size={15} /> {t('Preview')}</button>
          <button type="button" role="tab" aria-selected={tab === 'code'} className={tab === 'code' ? 'is-on' : ''} onClick={() => setTab('code')}><Code2 size={15} /> {t('Code')}{files.length > 0 ? ` (${files.length})` : ''}</button>
        </div>
        <div className="bd-pane">
          {!entry
            ? <div className="bd-empty"><Hammer size={34} aria-hidden="true" /><b>{live ? t('Planning your project…') : t('Your project will appear here')}</b><p>{t('A live preview and all the files show up as they are written.')}</p></div>
            : tab === 'code'
              ? <ProjectCard id={entry.id} project={entry.project} live={live} />
              : previewable
                ? <ProjectPreview files={files} busy={live} height="calc(100vh - 250px)" />
                : <p className="fv-note bd-msg">{live ? t('The preview appears when the page files are written.') : t('This project has no web page to preview. Open the Code tab or download it.')}</p>}
        </div>
      </section>
    </div>
  )
}
