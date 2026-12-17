// Run with: npm run test:studio
import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'

const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] } })
after(() => vite.close())
const studio = await vite.ssrLoadModule('/src/services/studio.ts')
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
  assert.equal(o.color, '#ffffff'); assert.equal(o.size, 0.2); assert.equal(o.y, 0.05)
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
