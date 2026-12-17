// The link between Masar Neonz video lessons and Quest Map chapters. Run with: npm run test:paths
import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createServer } from 'vite'

const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] } })
after(() => vite.close())
const load = (p) => vite.ssrLoadModule(p)
const [map, path, engine, cur, masar] = await Promise.all(['/src/data/masar/map.ts', '/src/store/path.ts', '/src/store/engine.ts', '/src/data/curriculum.ts', '/src/data/masar/index.ts'].map(load))

const at = (s) => `2026-01-0${s}T00:00:00.000Z`
const state = (ids, day = 1) => ({ ...engine.emptyState(), completedLessons: Object.fromEntries(ids.map((id) => [id, { at: at(day), perfect: false }])) })

test('every video lesson belongs to a quest of the same subject, and the titles match the content', () => {
  for (const track of masar.TRACKS) {
    const videos = map.PATH_VIDEOS.filter((v) => v.track === track.id)
    assert.equal(videos.length, track.lessons, track.id)
    for (const v of videos) assert.equal(cur.questById(v.quest)?.course, track.id, `${track.id} ${v.order}`)
    for (const lang of ['ar', 'en']) {
      const raw = JSON.parse(fs.readFileSync(`src/data/masar/content/${track.id}.${lang}.json`, 'utf8'))
      for (const l of Array.isArray(raw) ? raw : raw.lessons) assert.equal(map.pathVideo(track.id, l.order).title[lang], l.title, `${track.id}.${lang} ${l.order}`)
    }
  }
})

test('the next step walks a path chapter by chapter: videos first, then the levels', () => {
  const first = path.nextStep(state([]), 'python')
  assert.equal(first.kind, 'video'); assert.equal(first.video.order, 1)
  // q-py1 needs the Introduction to CS quest first.
  const intro = cur.questById('q-cs1').lessonIds
  const watched = state(['masar:python:1', 'masar:python:2', ...intro])
  const level = path.nextStep(watched, 'python')
  assert.equal(level.kind, 'level'); assert.equal(level.quest.id, 'q-py1')
  const cleared = state(['masar:python:1', 'masar:python:2', ...intro, ...cur.questById('q-py1').lessonIds])
  assert.equal(path.nextStep(cleared, 'python').video.order, 3)
})

test('locked levels never stall a path: keep watching, then go unlock them', () => {
  const locked = path.nextStep(state(['masar:python:1', 'masar:python:2']), 'python')
  assert.equal(locked.kind, 'video'); assert.equal(locked.video.order, 3)
  const videos = map.PATH_VIDEOS.filter((v) => v.track === 'python').map((v) => `masar:python:${v.order}`)
  const unlock = path.nextStep(state(videos), 'python')
  assert.equal(unlock.course, 'cs'); assert.equal(unlock.quest.id, 'q-cs1')
})

test('a finished path has no next step', () => {
  const all = state([...map.PATH_VIDEOS.filter((v) => v.track === 'js').map((v) => `masar:js:${v.order}`), ...cur.questsOfCourse('js').flatMap((q) => q.lessonIds)])
  assert.equal(path.nextStep(all, 'js'), null) // no quest of another path is needed once every level is done
  assert.equal(path.pathProgress(all, 'js').pct, 100)
})

test('progress counts both halves of a path', () => {
  const p = path.pathProgress(state(['masar:cs:1', cur.questById('q-cs1').lessonIds[0]]), 'cs')
  assert.equal(p.videos.done, 1); assert.equal(p.levels.done, 1); assert.equal(p.done, 2); assert.equal(p.total, p.videos.total + p.levels.total)
})

test('watching a video starts its quest, but never unlocks a locked one', () => {
  assert.equal(engine.questStatus(state(['masar:cs:1']), cur.questById('q-cs1')), 'in-progress')
  assert.equal(engine.questStatus(state(['masar:python:1']), cur.questById('q-py1')), 'locked')
})

test('resume follows the path touched last', () => {
  const s = state(['masar:cs:1'], 1)
  s.completedLessons['masar:js:1'] = { at: at(2), perfect: false }
  assert.equal(path.resumeStep(s).course, 'js')
  assert.equal(path.resumeStep(state([])).course, 'cs')
})

test('Python and JavaScript badges count video lessons too', () => {
  const ids = engine.unlockedAchievementIds(state(['masar:python:1', 'masar:python:2', 'masar:python:3', 'masar:js:1']))
  assert.ok(ids.includes('python-explorer')); assert.ok(!ids.includes('js-explorer'))
})

test('every translated string used by the linked pages has an Arabic version', async () => {
  const { translate } = await load('/src/i18n/index.tsx').catch(() => load('/src/i18n/index.ts'))
  if (!translate) return
  const files = ['src/components/PathSteps.tsx', 'src/components/PracticeCard.tsx', 'src/components/masar/PathCurriculum.tsx', 'src/pages/QuestMap.tsx', 'src/pages/masar/MasarTrack.tsx', 'src/pages/masar/MasarHome.tsx', 'src/pages/Dashboard.tsx', 'src/pages/Lesson.tsx', 'src/pages/Profile.tsx']
  const keys = new Set(files.flatMap((f) => [...fs.readFileSync(f, 'utf8').matchAll(/\bt\('((?:[^'\\]|\\.)+)'/g)].map((m) => m[1].replace(/\\'/g, "'"))))
  const same = new Set(['Forked AI', 'XP', '+25 XP', 'Python', 'JavaScript'])
  const missing = [...keys].filter((k) => !same.has(k) && translate('ar', k) === k)
  assert.deepEqual(missing, [])
})
