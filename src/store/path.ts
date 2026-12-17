/**
 * One path = the Masar Neonz video lessons plus the Quest Map chapters of the same subject.
 * Every page (map, path, dashboard, profile) reads progress and "what's next" from here, so they always agree.
 */
import { LESSONS, questById, questsOfCourse } from '../data/curriculum'
import { PATH_VIDEOS, videosOfQuest, type PathVideo } from '../data/masar/map'
import type { CourseId, Quest } from '../types'
import { isPlayable, lessonDone, masarLessonId, parseMasarLessonId, questFullyDone, questStatus, type GameState } from './engine'

export const PATH_IDS: CourseId[] = ['cs', 'python', 'js']
export const WORLD_OF_PATH: Record<CourseId, string> = { cs: 'w1', python: 'w2', js: 'w3' }

export const videoDone = (s: GameState, v: PathVideo) => lessonDone(s, masarLessonId(v.track, v.order))

const count = (done: number, total: number) => ({ done, total, pct: total ? Math.round((done / total) * 100) : 0 })

/** Video lessons and quest levels of one path, counted separately and together. */
export const pathProgress = (s: GameState, course: CourseId) => {
  const videos = PATH_VIDEOS.filter((v) => v.track === course)
  const levels = questsOfCourse(course).flatMap((q) => q.lessonIds)
  const v = count(videos.filter((x) => videoDone(s, x)).length, videos.length)
  const l = count(levels.filter((id) => lessonDone(s, id)).length, levels.length)
  return { videos: v, levels: l, ...count(v.done + l.done, v.total + l.total) }
}

export const allPathsProgress = (s: GameState) => {
  const all = PATH_IDS.map((c) => pathProgress(s, c))
  return count(all.reduce((n, p) => n + p.done, 0), all.reduce((n, p) => n + p.total, 0))
}

/** Videos and levels of one chapter. */
export const chapterProgress = (s: GameState, q: Quest) => {
  const videos = videosOfQuest(q.id)
  return count(videos.filter((v) => videoDone(s, v)).length + q.lessonIds.filter((id) => lessonDone(s, id)).length, videos.length + q.lessonIds.length)
}

export type PathStep =
  | { kind: 'video'; course: CourseId; quest: Quest; video: PathVideo }
  | { kind: 'level'; course: CourseId; quest: Quest; lessonId: string }

/** The next thing to do in a path: chapter by chapter, watch its videos, then clear its levels. */
export const nextStep = (s: GameState, course: CourseId): PathStep | null => {
  for (const quest of questsOfCourse(course)) {
    const video = videosOfQuest(quest.id).find((v) => !videoDone(s, v))
    if (video) return { kind: 'video', course, quest, video }
    if (!isPlayable(questStatus(s, quest))) continue
    const lessonId = quest.lessonIds.find((id) => !lessonDone(s, id))
    if (lessonId) return { kind: 'level', course, quest, lessonId }
  }
  // Only locked levels are left: the way forward is the quest that unlocks them (it may sit in another path).
  for (const quest of questsOfCourse(course)) {
    if (quest.soon || questStatus(s, quest) !== 'locked' || questFullyDone(s, quest)) continue
    const need = quest.prereqs.map((id) => questById(id)!).find((p) => !p.soon && p.course && p.course !== course && !questFullyDone(s, p))
    if (need?.course) return nextStep(s, need.course)
  }
  return null
}

const courseOfLesson = (id: string): CourseId | undefined => {
  const video = parseMasarLessonId(id)
  if (video) return PATH_IDS.find((c) => c === video.track)
  const lesson = LESSONS.find((l) => l.id === id)
  return lesson ? questById(lesson.questId)?.course : undefined
}

/** Where to continue: the path the learner touched last, otherwise the first one with something left. */
export const resumeStep = (s: GameState): PathStep | null => {
  const recent = Object.entries(s.completedLessons).sort((a, b) => b[1].at.localeCompare(a[1].at)).map(([id]) => courseOfLesson(id))
  for (const course of [...recent, ...PATH_IDS]) {
    const step = course && nextStep(s, course)
    if (step) return step
  }
  return null
}
