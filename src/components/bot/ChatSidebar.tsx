import { useMemo } from 'react'
import { MessageSquare, Plus, Trash2 } from 'lucide-react'
import { useI18n } from '../../i18n'
import type { Conv } from '../../services/chatStore'

interface Props {
  convs: Conv[]; activeId: string; loading: boolean
  onOpen: (id: string) => void; onNew: () => void; onDelete: (id: string) => void
}

const DAY = 24 * 60 * 60 * 1000

/** Conversation list, like the AI assistants people already know: New chat on top, then Today / Yesterday / Previous 7 days / Older. */
export function ChatSidebar({ convs, activeId, loading, onOpen, onNew, onDelete }: Props) {
  const { t } = useI18n()
  const isDraft = !convs.some((c) => c.id === activeId)
  const groups = useMemo(() => {
    const d = new Date(); d.setHours(0, 0, 0, 0)
    const today = d.getTime()
    const out: { label: string; items: Conv[] }[] = [{ label: 'Today', items: [] }, { label: 'Yesterday', items: [] }, { label: 'Previous 7 days', items: [] }, { label: 'Older', items: [] }]
    for (const c of convs) out[c.updatedAt >= today ? 0 : c.updatedAt >= today - DAY ? 1 : c.updatedAt >= today - 7 * DAY ? 2 : 3].items.push(c)
    return out.filter((g) => g.items.length)
  }, [convs])

  return (
    <nav className="cside" aria-label={t('Conversations')}>
      <button type="button" className="btn btn--primary btn--sm cside__new" onClick={onNew}><Plus size={16} /> {t('New chat')}</button>
      <div className="cside__scroll">
        {isDraft && <div className="cside__draft" aria-current="true"><MessageSquare size={14} /> <span>{t('New chat')}</span></div>}
        {loading && <p className="cside__hint"><span className="spinner" aria-hidden="true" /> {t('Loading your chats…')}</p>}
        {!loading && convs.length === 0 && !isDraft && <p className="cside__hint">{t('Your conversations will appear here.')}</p>}
        {groups.map((g) => (
          <section key={g.label} className="cside__group" aria-label={t(g.label)}>
            <h4>{t(g.label)}</h4>
            <ul>
              {g.items.map((c) => (
                <li key={c.id} className={`cside__item ${c.id === activeId ? 'is-on' : ''}`}>
                  <button type="button" className="cside__open" onClick={() => onOpen(c.id)} title={c.title} aria-current={c.id === activeId ? 'true' : undefined}>
                    <MessageSquare size={14} aria-hidden="true" /><span dir="auto">{c.title === 'New chat' ? t('New chat') : c.title}</span>
                  </button>
                  <button type="button" className="cside__del" onClick={() => onDelete(c.id)} aria-label={t('Delete conversation')} title={t('Delete conversation')}><Trash2 size={14} /></button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </nav>
  )
}
