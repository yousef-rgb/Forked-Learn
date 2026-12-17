import { lessonById, questById } from '../data/curriculum'
import { pathVideo } from '../data/masar/map'
import { parseMasarLessonId } from '../store/engine'
import { useI18n } from '../i18n'

/** Title, chapter and address of any completed lesson, whether it is a quest level or a Masar Neonz video lesson. */
export function useLessonInfo() {
  const { t, lang } = useI18n()
  return (id: string) => {
    const video = parseMasarLessonId(id)
    if (video) {
      const v = pathVideo(video.track, video.order)
      return v ? { title: v.title[lang], sub: t(questById(v.quest)!.title), to: `/app/masar/${v.track}/${v.order}` } : null
    }
    const l = lessonById(id)
    return l ? { title: t(l.title), sub: t(questById(l.questId)?.title ?? ''), to: `/app/lesson/${id}` } : null
  }
}
