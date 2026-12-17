import { Map as MapIcon } from 'lucide-react'
import { questById } from '../data/curriculum'
import { pathVideo } from '../data/masar/map'
import { isPlayable, lessonDone, nextLessonOf, questStatus } from '../store/engine'
import { useGame } from '../store/game'
import { useI18n } from '../i18n'
import { ButtonLink, Card, PixelIcon, StatusChip } from './ui'

/** Shown under a video lesson: the Quest Map chapter where the same topic is practised. */
export function PracticeCard({ track, order }: { track: string; order: number }) {
  const { t } = useI18n()
  const { state, start } = useGame()
  const video = pathVideo(track, order)
  const quest = video && questById(video.quest)
  if (!quest) return null
  const status = questStatus(state, quest)
  const open = isPlayable(status) && quest.lessonIds.some((id) => !lessonDone(state, id))
  return (
    <Card accent="blue" className="practice">
      <PixelIcon name={quest.icon} size={44} />
      <div className="practice__t">
        <span className="eyebrow">{t('Practise it in the Quest Map')}</span>
        <strong>{t(quest.title)}</strong>
        <span><StatusChip status={status} /></span>
      </div>
      <div className="row" style={{ flexWrap: 'wrap' }}>
        {open && <ButtonLink to={`/app/lesson/${nextLessonOf(state, quest)}`} onClick={() => start(quest.id)} variant="primary" size="sm">{t('Practise now')}</ButtonLink>}
        <ButtonLink to={`/app/quests?quest=${quest.id}`} size="sm" icon={<MapIcon size={16} />}>{t('View on the Quest Map')}</ButtonLink>
      </div>
    </Card>
  )
}
