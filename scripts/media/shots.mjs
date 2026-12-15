// Product screenshots for the image sitemap, /tour and structured data.
//
//   npm run media:shots        (needs: npm i -D playwright && npx playwright install chromium)
//
// Starts the Vite dev server with PLACEHOLDER Supabase settings, signs in a fictional demo learner by seeding the
// session in localStorage and answering the few Supabase / chat requests with canned data (no real network, no real user),
// then writes JPEGs to public/screenshots/. Run it whenever the UI changes and commit the result.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

let chromium
try { ({ chromium } = await import('playwright')) } catch {
  console.error('playwright is not installed. Run: npm i -D playwright && npx playwright install chromium'); process.exit(1)
}

const OUT = path.resolve('public/screenshots')
const PORT = 5199
const BASE = `http://127.0.0.1:${PORT}`
const SUPA = 'https://demo.supabase.co'
const API = 'https://api.demo.test'
fs.mkdirSync(OUT, { recursive: true })

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
const now = Math.floor(Date.now() / 1000)
const USER = (name, username) => ({ id: '00000000-0000-4000-8000-000000000001', aud: 'authenticated', role: 'authenticated', email: `${username}@example.com`, user_metadata: { name, username }, app_metadata: {}, created_at: new Date().toISOString() })
const jwt = (u) => `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: u.id, role: 'authenticated', aud: 'authenticated', exp: now + 86400 * 30, iat: now })}.demo`

const day = (n) => new Date(Date.now() - n * 86400000).toISOString()
const dkey = (n) => day(n).slice(0, 10)
function progress() {
  const completedLessons = {}
  const activity = {}
  const order = [['cs', 1], ['cs', 2], ['cs', 3], ['python', 1], ['python', 2], ['python', 3], ['python', 4], ['python', 5], ['js', 1]]
  order.forEach(([t, o], i) => { completedLessons[`masar:${t}:${o}`] = { at: day(8 - i), perfect: i % 2 === 0 } })
  // Quest-map lessons (ids from src/data/lessons): the whole of CS quest 1, most of quest 2, the start of Python.
  ;['cs1-1', 'cs1-2', 'cs1-3', 'cs1-4', 'cs1-5', 'cs1-6', 'cs2-1', 'cs2-2', 'cs2-3', 'py1-1', 'py1-2'].forEach((id, i) => { completedLessons[id] = { at: day(9 - (i % 8)), perfect: i % 3 === 0 } })
  for (let i = 0; i < 7; i++) activity[dkey(i)] = { lessons: 1 + (i % 2), perfect: i % 2 ? 0 : 1, minutes: 25 + i * 3, xp: 55 + (i % 3) * 15 }
  return { completedLessons, started: ['masar:python:6'], unlocked: { 'first-lesson': day(8), streak3: day(4) }, dailyClaimed: [], activity, bookmarks: [], notes: {}, exercise: {}, hints: {}, notifications: [] }
}

async function waitFor(url, ms = 60000) {
  const t = Date.now()
  while (Date.now() - t < ms) { try { if ((await fetch(url)).ok) return } catch { /* not up yet */ } await new Promise((r) => setTimeout(r, 400)) }
  throw new Error('dev server did not start')
}

const server = spawn('npx', ['vite', '--port', String(PORT), '--host', '127.0.0.1', '--strictPort'], {
  env: { ...process.env, VITE_SUPABASE_URL: SUPA, VITE_SUPABASE_PUBLISHABLE_KEY: 'demo-publishable-key', VITE_API_BASE_URL: API },
  stdio: 'ignore',
})
const stop = () => { try { server.kill('SIGTERM') } catch { /* gone */ } }
process.on('exit', stop)

const SHOTS = [
  // id, lang, path, viewport, optional action
  ['landing-hero', 'en', '/', 'desktop'],
  ['landing-hero', 'ar', '/ar', 'desktop'],
  ['landing-mobile', 'en', '/', 'mobile'],
  ['landing-paths', 'en', '/#paths', 'desktop'],
  ['dashboard', 'en', '/app', 'desktop', 'auth'],
  ['dashboard', 'ar', '/app', 'desktop', 'auth'],
  ['masar-home', 'en', '/app/masar', 'desktop', 'auth'],
  ['masar-lesson', 'en', '/app/masar/python/2', 'desktop', 'auth'],
  ['quest-map', 'en', '/app/quests', 'desktop', 'auth'],
  ['code-lab', 'en', '/app/code', 'desktop', 'auth', 'runjs'],
  ['ai-assistant', 'en', '/app/assistant', 'desktop', 'auth', 'chat'],
  ['dashboard-mobile', 'en', '/app', 'mobile', 'auth'],
]
const VIEW = { desktop: { width: 1440, height: 900, scale: 1.5 }, mobile: { width: 390, height: 844, scale: 2.5 } }

try {
  await waitFor(BASE)
  const browser = await chromium.launch()
  for (const [id, lang, route, vp, mode, action] of SHOTS) {
    const v = VIEW[vp]
    const ctx = await browser.newContext({ viewport: { width: v.width, height: v.height }, deviceScaleFactor: v.scale, colorScheme: 'light', locale: lang === 'ar' ? 'ar-EG' : 'en-US', isMobile: vp === 'mobile', hasTouch: vp === 'mobile' })
    const user = lang === 'ar' ? USER('ليلى حسن', 'layla') : USER('Alex Morgan', 'alex')
    await ctx.addInitScript(({ lang, user, token, state, auth }) => {
      localStorage.setItem('quest.lang', lang)
      localStorage.setItem('quest.theme', 'light')
      localStorage.setItem('theme', 'light')
      if (auth) {
        localStorage.setItem('sb-demo-auth-token', JSON.stringify({ access_token: token, token_type: 'bearer', expires_in: 2592000, expires_at: Math.floor(Date.now() / 1000) + 2592000, refresh_token: 'demo-refresh', user }))
        localStorage.setItem(`quest.progress.v2.${user.id}`, JSON.stringify({ state, dirty: false }))
        localStorage.setItem('quest.onboarded', '1')
      }
    }, { lang, user, token: jwt(user), state: progress(), auth: mode === 'auth' })
    const page = await ctx.newPage()
    await page.route(`${SUPA}/**`, (route) => {
      const u = route.request().url()
      const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) })
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } })
      if (u.includes('/auth/v1/user')) return json(user)
      if (u.includes('/rest/v1/profiles')) return json({ name: user.user_metadata.name, username: user.user_metadata.username, goal: 'job', level: 'beginner', track: 'python', daily_minutes: 30 })
      if (u.includes('/rest/v1/masar_progress')) return json([['cs', 3], ['python', 5], ['js', 1]].flatMap(([track, n]) => Array.from({ length: n }, (_, i) => ({ track, lesson: i + 1, best: 3, total: 3, done: true }))))
      if (u.includes('/rest/v1/game_states')) return json({ state: progress() })
      return json({})
    })
    await page.route(`${API}/**`, (route) => {
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } })
      return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ success: true, data: { response: lang === 'ar' ? 'الدالة التكرارية هي دالة تستدعي نفسها لحل مشكلة أصغر في كل مرة.' : 'Recursion is when a function calls itself to solve a smaller piece of the same problem, until it reaches a simple base case.\n\n```python\ndef countdown(n):\n    if n == 0:\n        return\n    print(n)\n    countdown(n - 1)\n```' } }) })
    })
    await page.goto(BASE + route, { waitUntil: 'networkidle' }).catch(() => {})
    await page.waitForTimeout(1500)
    await page.waitForFunction(() => !document.querySelector('.skeleton'), null, { timeout: 25000 }).catch(() => {})
    await page.waitForTimeout(1200)
    if (action === 'runjs') {
      // JavaScript runs in a local Web Worker, so the shot needs no network (Python would download Pyodide from a CDN).
      await page.getByRole('radio', { name: 'JavaScript' }).click().catch(() => {})
      await page.waitForTimeout(500)
      await page.locator('.cm-content').first().click().catch(() => {})
      await page.keyboard.press('ControlOrMeta+a')
      await page.keyboard.insertText('// Learn by running real code\nfunction fib(n) {\n  return n < 2 ? n : fib(n - 1) + fib(n - 2)\n}\n\nconst nums = Array.from({ length: 10 }, (_, i) => fib(i))\nconsole.log("Fibonacci:", nums.join(", "))\nconsole.log("Sum:", nums.reduce((a, b) => a + b, 0))\n')
      await page.getByRole('button', { name: /^run/i }).first().click().catch(() => {})
      await page.waitForTimeout(2500)
    }
    if (action === 'chat') {
      const box = page.locator('textarea, input[type=text]').last()
      await box.fill(lang === 'ar' ? 'اشرح الدوال التكرارية ببساطة' : 'Explain recursion like I am new to coding').catch(() => {})
      await box.press('Enter').catch(() => {})
      await page.waitForTimeout(2500)
    }
    if (route.includes('#')) {
      // Scroll in steps so the reveal-on-scroll animations fire before the shot.
      const target = route.slice(route.indexOf('#'))
      const y = await page.evaluate((h) => document.querySelector(h)?.getBoundingClientRect().top + scrollY - 70, target)
      for (let p = 0; p <= y; p += 350) { await page.evaluate((v) => scrollTo(0, v), p); await page.waitForTimeout(120) }
      await page.evaluate((v) => scrollTo(0, v), y)
      await page.waitForTimeout(1800)
    }
    const file = path.join(OUT, `${id}.${lang}.jpg`)
    await page.screenshot({ path: file, type: 'jpeg', quality: 88 })
    console.log('shot', path.relative('.', file), page.url().replace(BASE, ''))
    await ctx.close()
  }
  await browser.close()
} finally { stop() }
