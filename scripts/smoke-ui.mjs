// Server-renders the Codeverse UI with realistic progress, in English and Arabic, and checks the markup. Not a browser test:
// it proves the components render without crashing, never leak NaN/undefined, link only to real routes and have Arabic text.
//   npm run test:ui
import fs from 'node:fs'
import { createRequire } from 'node:module'
import module from 'node:module'
import os from 'node:os'
import path from 'node:path'
import assert from 'node:assert/strict'
import { createServer } from 'vite'

const req = createRequire(path.resolve('package.json'))
const React = req('react')
const { renderToStaticMarkup } = req('react-dom/server')
const vite = await createServer({ root: process.cwd(), server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ar-'))
fs.writeFileSync(path.join(tmp, 'ar.mjs'), module.stripTypeScriptTypes(fs.readFileSync('src/i18n/ar.ts', 'utf8')))
const { AR } = await import(path.join(tmp, 'ar.mjs'))
const L = (p) => vite.ssrLoadModule(`/src/features/play/${p}`)
const { MemoryRouter } = req('react-router-dom')
const [scene, panel, list, passport, stationScene, sysPanel, invest, regions, station, cfg, frameMod] = await Promise.all([L('world/WorldScene.tsx'), L('world/RegionPanel.tsx'), L('world/RegionList.tsx'), L('world/Passport.tsx'), L('components/StationScene.tsx'), L('components/SystemPanel.tsx'), L('components/Investigation.tsx'), L('world/regions.ts'), L('gameplay/station.ts'), L('config.ts'), L('components/EditorFrame.tsx')])

const interp = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (_m, k) => String(v[k])) : s)
const tEn = (k, v) => interp(k, v)
const tAr = (k, v) => interp(AR[k] ?? k, v)
const P = (game, level, extra = {}) => ({ game, level, firstClearedAt: '2026-11-20T10:00:00Z', bestStars: 3, attempts: 1, perfect: true, ...extra })
const rep = (g, n) => Array.from({ length: n }, (_, i) => P(g, i + 1))
const summaries = {
  fresh: { progress: [], achievements: [], totalXp: 0, activity: [], days: [], dailiesDone: 0, dailyClaimedToday: false },
  mid: { progress: [...rep('logic-quest', 8), ...rep('code-breaker', 3), ...rep('bug-hunter', 5, { perfect: false }), ...rep('robot-run', 1)], achievements: [{ id: 'first-mission', at: 'x' }], totalXp: 900, activity: [], days: ['2026-11-23', '2026-11-24'], dailiesDone: 2, dailyClaimedToday: false },
  full: { progress: cfg.GAME_ORDER.flatMap((g) => rep(g, 8)), achievements: [], totalXp: 5000, activity: [], days: [], dailiesDone: 9, dailyClaimedToday: true },
}
const routes = [/^\/app\/play(\?region=[a-z-]+)?$/, /^\/app\/play\/(logic-quest|code-breaker|bug-hunter|robot-run)(\/[1-8])?$/, /^\/app\/play\/field(\/[a-z-]+)?$/, /^\/app\/play\/arcade\/byte-factory$/]
const bad = /NaN|undefined|\[object|Infinity/
let checks = 0
const ok = (cond, msg) => { checks++; assert.ok(cond, msg) }
const render = (el) => renderToStaticMarkup(React.createElement(MemoryRouter, null, el))
const level = { level: 3, title: 'Apprentice', pct: 40 }
const beacon = regions.BEACONS[1]

for (const [name, summary] of Object.entries(summaries)) {
  for (const [lang, t] of [['en', tEn], ['ar', tAr]]) {
    const tag = `${name}/${lang}`
    const sceneHtml = render(React.createElement(scene.WorldScene, { summary, selected: null, collected: new Set(['shard-comet']), beacon, playerRegion: regions.currentRegion(summary), daily: regions.dailyRegion('2026-11-24'), t, onSelect() {}, onCollect() {} }))
    ok(!bad.test(sceneHtml), `${tag}: scene leaks ${sceneHtml.match(bad)}`)
    ok((sceneHtml.match(/role="button"/g) ?? []).length >= 4 + 5, `${tag}: islands and landmarks are focusable buttons`)
    ok(/tabindex="0"/.test(sceneHtml) && /aria-label=/.test(sceneHtml), `${tag}: keyboard and screen reader hooks`)
    ok(sceneHtml.includes(tAr('Codeverse Core')) || lang === 'en', `${tag}: localised core`)
    const states = regions.REGION_LIST.map((r) => regions.regionState(summary, r))
    for (const s of states) ok(sceneHtml.includes(`is-${s}`), `${tag}: island state ${s} is drawn`)
    for (const sel of [...regions.REGION_LIST.map((r) => ({ kind: 'region', id: r.id })), ...regions.LANDMARKS.map((l) => ({ kind: 'landmark', id: l.id }))]) {
      const html = render(React.createElement(panel.RegionPanel, { summary, selection: sel, collected: new Set(), daily: regions.dailyRegion('2026-11-24'), t, onClose() {}, onCollect() {} }))
      ok(!bad.test(html), `${tag}/${sel.id}: panel leaks ${html.match(bad)}`)
      for (const m of html.matchAll(/href="([^"]+)"/g)) { const h = m[1].replace(/&amp;/g, '&'); ok(routes.some((r) => r.test(h)), `${tag}/${sel.id}: link ${h} is a real route`) }
    }
    const listHtml = render(React.createElement(list.RegionList, { summary, collected: new Set(), t, onSelect() {}, onCollect() {} }))
    ok(!bad.test(listHtml) && listHtml.includes('<ul'), `${tag}: accessible list view`)
    ok((listHtml.match(/<button/g) ?? []).length >= 4 + 5, `${tag}: every list item has a real action`)
    const pass = render(React.createElement(passport.Passport, { t, name: 'Sara', summary, level, playXp: 120, learningXp: 300, shards: 3, beacon, practiceDone: 2, onBeacon() {} }))
    ok(!bad.test(pass), `${tag}: passport leaks ${pass.match(bad)}`)
    ok((pass.match(/<li class="cv-skill"/g) ?? []).length === 4 + 9, `${tag}: 4 regions + 9 skills`)
    if (lang === 'ar') {
      const text = (h) => h.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/g, ' ')
      for (const [what, h] of [['passport', pass], ['list', listHtml]]) {
        const eng = [...text(h).matchAll(/[A-Za-z]{4,}(?: [A-Za-z]{3,})+/g)].map((m) => m[0]).filter((s) => !/Python|JavaScript|Code Breaker|Logic Quest|Robot Run|Codeverse|Forked/.test(s))
        ok(eng.length === 0, `${tag}: untranslated English left in ${what}: ${eng.slice(0, 4).join(' | ')}`)
      }
    }
  }
}

// station scenes: every scene renders every frame of a real simulation
for (const m of station.STATION_MISSIONS) {
  const snap = m.snapshot(7)
  const events = { 'reactor-restart': snap.cells.map((c) => ({ k: 'activateCell', id: c.id })), 'overload-guard': snap.cells.map((c) => ({ k: 'activateCell', id: c.id })), 'airlock-control': snap.doors.map((d) => ({ k: 'openDoor', id: d.id })), 'sensor-sweep': [{ k: 'sendMessage', text: 'max:1' }], 'supply-run': Object.keys(snap.minimum).map((item) => ({ k: 'restock', item, qty: 3 })) }[m.id]
  const sim = station.simulate(snap, events)
  for (const f of sim.frames) { const h = render(React.createElement(stationScene.StationScene, { scene: m.scene, snap, frame: f, t: tEn })); ok(!bad.test(h) && h.includes('<svg'), `${m.id} frame ${f.n}`) }
  const lastAr = render(React.createElement(stationScene.StationScene, { scene: m.scene, snap, frame: sim.final, t: tAr }))
  ok(!/>[A-Za-z ]{6,}</.test(lastAr.replace(/<text[^>]*>#?\d+[^<]*</g, '<')) || m.scene === 'supply' || m.scene === 'sensors', `${m.id}: scene text is localised`)
}
for (const kind of ['station', 'city']) for (const cases of [['idle', 'idle', 'idle'], ['pass', 'fail', 'idle'], ['pass', 'pass', 'pass']]) { const h = render(React.createElement(sysPanel.SystemPanel, { kind, cases, t: tAr })); ok(!bad.test(h) && h.includes('role="status"'), `system panel ${kind} ${cases}`) }
for (const picked of [null, 'Loop Error', 'Syntax Error']) for (const ran of [false, true]) { const h = render(React.createElement(invest.Investigation, { t: tAr, answer: 'Syntax Error', ran, picked, onPick() {}, edited: false, tested: false, passed: false })); ok(!bad.test(h) && h.includes('cv-steps'), 'investigation') }
ok(render(React.createElement(frameMod.EditorFrame, { label: 'Resize' }, 'x')).includes('role="separator"'), 'editor frame handle is an accessible separator')

console.log(`UI smoke: ${checks} checks passed`)
await vite.close()
fs.rmSync(tmp, { recursive: true, force: true })
