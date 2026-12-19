// Run with: npm run test:studio
import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'

const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] } })
after(() => vite.close())
const studio = await vite.ssrLoadModule('/src/services/studio.ts')
const doc = await vite.ssrLoadModule('/src/services/studioDoc.ts')
const director = await vite.ssrLoadModule('/src/services/promptDirector.ts')

test('quoted Arabic is taken out of the picture and written by the site', () => {
  const r = studio.splitArabicText('صمم بوستر لمطعم واكتب عليه "أهلا بيكم"')
  assert.equal(r.overlay, 'أهلا بيكم')
  assert.equal(r.rest, 'صمم بوستر لمطعم')
  assert.ok(!r.prompt.includes('أهلا'))
  assert.equal(studio.splitArabicText('a mosque at night with the text «رمضان كريم»').overlay, 'رمضان كريم')
  assert.equal(studio.splitArabicText('ارسم قطة واكتب عليها عيد سعيد').overlay, 'عيد سعيد')
})

test('writing only, English text and ordinary requests are handled', () => {
  assert.equal(studio.splitArabicText('اكتب عليها "مبروك"').rest, '')
  assert.equal(studio.splitArabicText('a sign saying "OPEN"').overlay, undefined)
  assert.equal(studio.splitArabicText('ارسم قطة على كرسي').overlay, undefined)
})

test('a saved overlay is read back safely', () => {
  assert.equal(studio.readOverlay({ text: '' }), undefined)
  const o = studio.readOverlay({ text: 'أ', color: 'red', size: 9, y: -1 })
  assert.equal(o.color, '#ffffff'); assert.equal(o.size, 0.25); assert.equal(o.y, 0); assert.equal(o.x, 0.5)
})

test('the director looks at the picture, and falls back when the model cannot', async () => {
  const calls = []
  const ask = async (q, withImages) => { calls.push(withImages); return withImages ? 'I cannot see any image in this conversation.' : 'Change the background to a sunny beach.' }
  const r = await director.directPrompt({ text: 'خلي الخلفية بحر', hasRefs: true, canSee: true }, ask)
  assert.deepEqual(calls, [true, false])
  assert.match(r.prompt, /sunny beach/); assert.match(r.prompt, /identical faces/)
})

test('a chosen style reaches the prompt, also in the fallback', async () => {
  const seen = []
  await director.directPrompt({ text: 'a cat', hasRefs: false, style: 'anime art' }, async (q) => { seen.push(q); return 'An anime cat sitting on a chair.' })
  assert.match(seen[0], /anime art/)
  const fb = await director.directPrompt({ text: 'a cat', hasRefs: false, style: 'anime art' }, async () => { throw new Error('down') })
  assert.match(fb.prompt, /anime art/)
})

test('words saved by the first version keep their look', () => {
  const band = studio.readOverlay({ text: 'أ', color: '#0b1020', band: true, y: 0.5, size: 0.08 })
  assert.equal(band.bg, 'band'); assert.equal(band.bgColor, '#ffffff')
  const bare = studio.readOverlay({ text: 'أ', color: '#ffffff', band: false })
  assert.equal(bare.bg, 'none'); assert.ok(bare.outline > 0)
})

test('every ready design survives saving and reading back', () => {
  for (const d of studio.TEXT_DESIGNS) {
    const o = { ...studio.newOverlay('أهلا'), ...d.style }
    assert.deepEqual(studio.readOverlay(JSON.parse(JSON.stringify(o))), o.color2 ? o : { ...o, color2: undefined }, d.id)
  }
})

test('layers: add, update, duplicate, reorder and remove', () => {
  let d = doc.newDoc()
  const a = doc.newText('أ'), b = doc.newSticker('star')
  d = doc.addLayer(doc.addLayer(d, a), b)
  assert.deepEqual(d.layers.map((l) => l.id), [a.id, b.id])
  d = doc.updateLayer(d, a.id, { x: 0.2 })
  assert.equal(d.layers[0].x, 0.2)
  d = doc.moveLayer(d, a.id, 'up')
  assert.deepEqual(d.layers.map((l) => l.id), [b.id, a.id])
  assert.equal(doc.moveLayer(d, a.id, 'up'), d, 'already on top: unchanged')
  const dup = doc.duplicateLayer(d, a.id)
  assert.equal(dup.doc.layers.length, 3); assert.notEqual(dup.id, a.id)
  assert.ok(dup.doc.layers.find((l) => l.id === dup.id).x > 0.2)
  d = doc.removeLayer(dup.doc, a.id)
  assert.equal(d.layers.length, 2)
  let full = doc.newDoc()
  for (let i = 0; i < doc.MAX_LAYERS + 5; i++) full = doc.addLayer(full, doc.newText('x'))
  assert.equal(full.layers.length, doc.MAX_LAYERS)
})

test('history: a drag is one undo step, a new change clears redo', () => {
  let h = doc.startHistory({ n: 0 })
  for (let i = 1; i <= 5; i++) h = doc.record(h, { n: i }, 'g1', 1000 + i)
  assert.equal(h.past.length, 1, 'five moves with one key = one step')
  h = doc.record(h, { n: 9 }, 'g2', 1010)
  assert.equal(h.past.length, 2)
  h = doc.undo(h); assert.equal(h.present.n, 5)
  h = doc.undo(h); assert.equal(h.present.n, 0)
  assert.ok(!doc.canUndo(h) && doc.canRedo(h))
  h = doc.redo(h); assert.equal(h.present.n, 5)
  h = doc.record(h, { n: 7 }); assert.ok(!doc.canRedo(h))
  const same = h.present; assert.equal(doc.record(h, same), h, 'no change records nothing')
  let long = doc.startHistory(0)
  for (let i = 1; i < 200; i++) long = doc.record(long, i)
  assert.equal(long.past.length, doc.HISTORY_LIMIT)
})

test('sizes, snapping and picture sizing', () => {
  for (const s of doc.SIZES) assert.ok(s.w <= doc.MAX_SIDE && s.h <= doc.MAX_SIDE && s.w >= 256 && s.h >= 256, s.id)
  assert.deepEqual(doc.sizeFor(4000, 2000), { w: 1920, h: 960 })
  assert.deepEqual(doc.sizeFor(600, 800), { w: 600, h: 800 })
  assert.deepEqual(doc.snap(0.505), { v: 0.5, hit: true })
  assert.deepEqual(doc.snap(0.6), { v: 0.6, hit: false })
})

test('ready layouts make valid layers in range', () => {
  for (const l of doc.LAYOUTS) {
    const layers = l.make({ title: 'عنوان', subtitle: 'فرعي' })
    assert.ok(layers.length >= 2, l.id)
    assert.equal(new Set(layers.map((x) => x.id)).size, layers.length, 'unique ids')
    for (const x of layers) assert.ok(x.x >= 0 && x.x <= 1 && x.y >= 0 && x.y <= 1 && x.size > 0, l.id)
  }
})

test('a saved design round-trips through JSON, keeping empty text layers and dropping junk', () => {
  const d = doc.newDoc(1080, 1350)
  d.layers = [doc.newText('', { y: 0.4 }), doc.newText('أهلا', { color2: '#e8a100' }), doc.newSticker('heart', { x: 0.3, rotate: 30 }), doc.newSticker('emoji', { glyph: '🔥' })]
  const back = doc.docFromJson(JSON.parse(JSON.stringify(doc.docToJson(d))))
  assert.equal(back.w, 1080); assert.equal(back.h, 1350)
  assert.equal(back.layers.length, 4)
  assert.deepEqual(back.layers.map((l) => l.id), d.layers.map((l) => l.id))
  assert.equal(back.layers[0].text, ''); assert.equal(back.layers[1].text, 'أهلا'); assert.equal(back.layers[1].color2, '#e8a100')
  assert.equal(back.layers[2].shape, 'heart'); assert.equal(back.layers[2].rotate, 30); assert.equal(back.layers[3].glyph, '🔥')
  assert.equal(back.base, undefined)
})

test('reading a saved design never trusts its shape', () => {
  assert.equal(doc.docFromJson(null), undefined)
  assert.equal(doc.docFromJson('x'), undefined)
  const r = doc.docFromJson({ w: 99999, h: 'a', bg: { color: 'red', direction: 'sideways' }, layers: [null, 5, { kind: 'sticker', shape: 'nope' }, { kind: 'sticker', shape: 'star', x: 9, id: 'a b' }, { kind: 'text', text: 'hi', size: 5 }, { kind: 'text', id: 'dup' }, { kind: 'text', id: 'dup', text: 'x' }] })
  assert.equal(r.w, doc.MAX_SIDE); assert.equal(r.h, 1080)
  assert.equal(r.bg.color, '#2563ff'); assert.equal(r.bg.direction, 'diagonal')
  assert.deepEqual(r.layers.map((l) => l.kind), ['sticker', 'text', 'text', 'text'])
  assert.equal(r.layers[0].x, 1); assert.equal(r.layers[1].size, 0.25)
  assert.equal(new Set(r.layers.map((l) => l.id)).size, 4)
  assert.equal(doc.docFromJson({ layers: Array.from({ length: 80 }, () => ({ kind: 'sticker', shape: 'star' })) }).layers.length, doc.MAX_LAYERS)
})

test('a design is named after its first words, and an untouched layout is not worth saving', () => {
  const d = doc.newDoc()
  d.layers = [doc.newText(''), doc.newText('  أهلا   بيكم  '), doc.newText('second')]
  assert.equal(doc.autoTitle(d.layers, 'Untitled'), 'أهلا بيكم')
  assert.equal(doc.autoTitle([doc.newText('')], 'Untitled'), 'Untitled')
  assert.equal(doc.autoTitle([doc.newText('x'.repeat(200))], 'Untitled').length, 80)
  assert.equal(doc.hasContent({ ...d, layers: [doc.newText(''), doc.newText('   ')] }), false)
  assert.equal(doc.hasContent({ ...d, layers: [doc.newSticker('star')] }), true)
  assert.equal(doc.hasContent({ ...d, layers: [doc.newText('hi')] }), true)
  assert.equal(doc.hasContent({ ...d, layers: [], base: {} }), true)
})

test('picture adjustments: neutral by default, saved only when used, read back safely', () => {
  assert.equal(doc.isAdjusted(doc.NEUTRAL), false)
  assert.equal(doc.isAdjusted(undefined), false)
  const d = { ...doc.newDoc(), adjust: { ...doc.NEUTRAL, gray: 100, turns: 1, flipH: true } }
  const json = doc.docToJson(d)
  assert.equal(json.adjust.gray, 100)
  assert.equal(doc.docFromJson(JSON.parse(JSON.stringify(json))).adjust.turns, 1)
  assert.equal('adjust' in doc.docToJson(doc.newDoc()), false, 'an untouched design stores nothing extra, so old designs stay byte-identical')
  assert.equal(doc.docFromJson({ w: 100, h: 100, layers: [] }).adjust, undefined)
  const bad = doc.docFromJson({ w: 100, h: 100, layers: [], adjust: { brightness: 9999, blur: -5, turns: 7, hue: 'x', flipH: 'yes' } })
  assert.equal(bad.adjust.brightness, 200); assert.equal(bad.adjust.blur, 0); assert.equal(bad.adjust.turns, 0); assert.equal(bad.adjust.hue, 0); assert.equal(bad.adjust.flipH, false)
  assert.equal(doc.docFromJson({ w: 100, h: 100, layers: [], adjust: { ...doc.NEUTRAL } }).adjust, undefined, 'a neutral adjustment is dropped')
})

test('css filter string follows the adjustments and scales blur with the canvas', () => {
  assert.equal(doc.cssFilter(doc.NEUTRAL, 1000), 'none')
  assert.equal(doc.cssFilter({ ...doc.NEUTRAL, brightness: 120, gray: 100 }, 1000), 'brightness(120%) grayscale(100%)')
  assert.equal(doc.cssFilter({ ...doc.NEUTRAL, blur: 10 }, 2000), 'blur(20.00px)')
})

test('looks and sizes are well formed', () => {
  assert.ok(doc.LOOKS.length >= 8)
  for (const l of doc.LOOKS) assert.ok(doc.isAdjusted({ ...doc.NEUTRAL, ...l.adjust }), `${l.id} changes something`)
  assert.equal(new Set(doc.LOOKS.map((l) => l.id)).size, doc.LOOKS.length)
  assert.equal(new Set(doc.SIZES.map((s) => s.id)).size, doc.SIZES.length)
  for (const s of doc.SIZES) assert.ok(s.w >= 64 && s.h >= 64 && Math.max(s.w, s.h) <= doc.MAX_SIDE, s.id)
})

test('background removal: tensor and mask maths', async () => {
  const bg = await vite.ssrLoadModule('/src/services/removeBg.ts')
  // two pixels: pure white and black; the tensor is planar (all R, then all G, then all B) and normalised with the ImageNet statistics
  const t = bg.toTensor(new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255]), 2, 1)
  assert.equal(t.length, 6)
  assert.ok(Math.abs(t[0] - (1 - 0.485) / 0.229) < 1e-5); assert.ok(Math.abs(t[1] - (0 - 0.485) / 0.229) < 1e-5)
  assert.ok(Math.abs(t[4] - (1 - 0.406) / 0.225) < 1e-5)
  const m = bg.toMask([-5, 0, 5, 10])
  assert.equal(m[0], 0); assert.equal(m[3], 1); assert.ok(m[1] > 0 && m[1] < m[2] && m[2] < 1)
  assert.deepEqual(Array.from(bg.toMask([3, 3, 3])), [0, 0, 0], 'a flat output (nothing to cut) does not produce NaN')
})
