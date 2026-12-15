import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, Bug, Rocket, RotateCcw } from 'lucide-react'
import { Card } from '../../../components/ui'
import { useI18n } from '../../../i18n'
import { useAuth } from '../../../store/auth'
import './arcade.css'

/**
 * BYTE FACTORY: a button-mashing idle game. No coding needed, it is pure fun.
 * Mash the big button, hire helpers, squash bugs, then DEPLOY for permanent stars. Saved in this browser only.
 */
type Lang = 'en' | 'ar'
interface Upgrade { id: string; icon: string; base: number; growth: number; click?: number; rate?: number; name: Record<Lang, string>; desc: Record<Lang, string> }

const UPGRADES: Upgrade[] = [
  { id: 'keyboard', icon: '⌨️', base: 20, growth: 1.4, click: 1, name: { en: 'Better keyboard', ar: 'كيبورد أفضل' }, desc: { en: '+1 byte per press', ar: '+1 بايت لكل ضغطة' } },
  { id: 'intern', icon: '🧑‍💻', base: 50, growth: 1.15, rate: 1, name: { en: 'Intern', ar: 'متدرب' }, desc: { en: '+1 byte every second', ar: '+1 بايت كل ثانية' } },
  { id: 'coffee', icon: '☕', base: 300, growth: 1.15, rate: 6, name: { en: 'Coffee machine', ar: 'ماكينة قهوة' }, desc: { en: '+6 bytes every second', ar: '+6 بايت كل ثانية' } },
  { id: 'macros', icon: '🎹', base: 600, growth: 1.45, click: 8, name: { en: 'Macro pad', ar: 'لوحة ماكرو' }, desc: { en: '+8 bytes per press', ar: '+8 بايت لكل ضغطة' } },
  { id: 'server', icon: '🖥️', base: 2200, growth: 1.15, rate: 30, name: { en: 'Server rack', ar: 'سيرفر' }, desc: { en: '+30 bytes every second', ar: '+30 بايت كل ثانية' } },
  { id: 'ai', icon: '🤖', base: 16000, growth: 1.15, rate: 180, name: { en: 'Robot teammate', ar: 'زميل روبوت' }, desc: { en: '+180 bytes every second', ar: '+180 بايت كل ثانية' } },
  { id: 'quantum', icon: '🌌', base: 130000, growth: 1.15, rate: 1200, name: { en: 'Quantum cloud', ar: 'سحابة كمّية' }, desc: { en: '+1,200 bytes every second', ar: '+1,200 بايت كل ثانية' } },
]
const TITLES: { at: number; en: string; ar: string }[] = [
  { at: 0, en: 'Curious intern', ar: 'متدرب فضولي' }, { at: 1e3, en: 'Junior dev', ar: 'مطوّر مبتدئ' }, { at: 3e4, en: 'Mid-level dev', ar: 'مطوّر متوسط' },
  { at: 1e6, en: 'Senior dev', ar: 'مطوّر خبير' }, { at: 1e8, en: 'Tech lead', ar: 'قائد تقني' }, { at: 1e10, en: 'CTO', ar: 'مدير تقني' }, { at: 1e12, en: 'Legend', ar: 'أسطورة' },
]
const UI = {
  title: { en: 'Byte Factory', ar: 'مصنع البايت' },
  sub: { en: 'Mash the button. Hire helpers. Squash bugs. Ship it.', ar: 'اضغط الزرار. وظّف مساعدين. اقضِ على الأخطاء. ثم انشر.' },
  back: { en: 'All games', ar: 'كل الألعاب' }, bytes: { en: 'bytes', ar: 'بايت' }, perSec: { en: 'per second', ar: 'في الثانية' }, perPress: { en: 'per press', ar: 'لكل ضغطة' },
  stars: { en: 'Stars', ar: 'النجوم' }, hype: { en: 'Hype', ar: 'الحماس' }, press: { en: 'PRESS', ar: 'اضغط' }, shop: { en: 'Upgrades', ar: 'التطويرات' },
  bug: { en: 'A bug! Squash it!', ar: 'خطأ برمجي! اقضِ عليه!' }, squashed: { en: 'Bugs squashed', ar: 'أخطاء تم القضاء عليها' }, bugBonus: { en: 'Bug squashed', ar: 'تم سحق الخطأ' },
  deploy: { en: 'Deploy', ar: 'انشر' }, deployText: { en: 'Ship your app: reset this run and earn permanent stars (+10% to everything each).', ar: 'انشر تطبيقك: تبدأ من جديد وتكسب نجومًا دائمة (+10% لكل شيء مع كل نجمة).' },
  deployLock: { en: 'Reach {n} bytes in one run to deploy.', ar: 'اجمع {n} بايت في جولة واحدة لتتمكن من النشر.' }, deployed: { en: 'Deployed! +{n} star(s)', ar: 'تم النشر! +{n} نجمة' },
  away: { en: 'While you were away you earned {n} bytes.', ar: 'أثناء غيابك كسبت {n} بايت.' }, owned: { en: 'owned', ar: 'لديك' },
  reset: { en: 'Erase everything', ar: 'امسح كل شيء' }, sure: { en: 'Press again to erase', ar: 'اضغط مرة أخرى للمسح' },
  note: { en: 'Just for fun: this game does not give XP. Your progress is saved in this browser.', ar: 'للمتعة فقط: هذه اللعبة لا تمنح نقاط خبرة، ويُحفظ تقدّمك في هذا المتصفح.' },
  total: { en: 'All-time bytes', ar: 'إجمالي البايتات' },
}
const DEPLOY_AT = 100_000
const HYPE_STEP = 9
const HYPE_DECAY = 28

interface Save { bytes: number; run: number; total: number; owned: Record<string, number>; stars: number; bugs: number; presses: number; savedAt: number }
const fresh = (): Save => ({ bytes: 0, run: 0, total: 0, owned: {}, stars: 0, bugs: 0, presses: 0, savedAt: Date.now() })
const cost = (u: Upgrade, n: number) => Math.ceil(u.base * Math.pow(u.growth, n))
const starMult = (stars: number) => 1 + stars * 0.1
const rateOf = (s: Save) => UPGRADES.reduce((n, u) => n + (u.rate ?? 0) * (s.owned[u.id] ?? 0), 0) * starMult(s.stars)
const clickOf = (s: Save) => (1 + UPGRADES.reduce((n, u) => n + (u.click ?? 0) * (s.owned[u.id] ?? 0), 0)) * starMult(s.stars)
const hypeMult = (hype: number) => 1 + Math.floor(hype / 25) * 0.5

function load(key: string): Save {
  try {
    const raw = JSON.parse(localStorage.getItem(key) ?? 'null') as Partial<Save> | null
    if (!raw || typeof raw !== 'object') return fresh()
    const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0)
    const owned: Record<string, number> = {}
    for (const u of UPGRADES) owned[u.id] = Math.floor(num((raw.owned as Record<string, unknown> | undefined)?.[u.id]))
    return { bytes: num(raw.bytes), run: num(raw.run), total: num(raw.total), owned, stars: Math.floor(num(raw.stars)), bugs: Math.floor(num(raw.bugs)), presses: Math.floor(num(raw.presses)), savedAt: num(raw.savedAt) || Date.now() }
  } catch { return fresh() }
}

export default function ByteFactory() {
  const { lang } = useI18n()
  const L: Lang = lang === 'ar' ? 'ar' : 'en'
  const { userId } = useAuth()
  const key = `fl-byte-factory-v1:${userId ?? 'guest'}`
  const s = useRef<Save>(fresh())
  const hype = useRef(0)
  const [, setTick] = useState(0)
  const [pops, setPops] = useState<{ id: number; x: number; text: string }[]>([])
  const [bug, setBug] = useState<{ id: number; x: number; y: number } | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [confirm, setConfirm] = useState(false)
  const popId = useRef(0)
  const nextBug = useRef(Date.now() + 10_000)
  const bugEnds = useRef(0)

  const fmt = useCallback((n: number) => new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: n < 1000 ? (n < 10 ? 1 : 0) : 2 }).format(n), [])
  const fill = (text: string, n: number | string) => text.replace('{n}', String(n))

  // load + offline earnings
  useEffect(() => {
    const saved = load(key)
    const away = Math.min(7200, (Date.now() - saved.savedAt) / 1000)
    if (away > 60 && rateOf(saved) > 0) {
      const gain = rateOf(saved) * away * 0.5
      saved.bytes += gain; saved.run += gain; saved.total += gain
      setMsg(fill(UI.away[L], fmt(gain)))
    }
    s.current = saved
    setTick((x) => x + 1)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  const persist = useCallback(() => { s.current.savedAt = Date.now(); try { localStorage.setItem(key, JSON.stringify(s.current)) } catch { /* storage full or blocked: the game still works */ } }, [key])

  // game loop
  useEffect(() => {
    let last = performance.now()
    const iv = window.setInterval(() => {
      const now = performance.now(); const dt = Math.min(1, (now - last) / 1000); last = now
      const gain = rateOf(s.current) * dt
      s.current.bytes += gain; s.current.run += gain; s.current.total += gain
      hype.current = Math.max(0, hype.current - HYPE_DECAY * dt)
      const t = Date.now()
      if (!bug && t >= nextBug.current) { setBug({ id: t, x: 8 + Math.random() * 78, y: 10 + Math.random() * 70 }); bugEnds.current = t + 4500 }
      if (bug && t >= bugEnds.current) { setBug(null); nextBug.current = t + 8000 + Math.random() * 10000 }
      setTick((x) => x + 1)
    }, 100)
    const save = window.setInterval(persist, 5000)
    window.addEventListener('beforeunload', persist)
    return () => { window.clearInterval(iv); window.clearInterval(save); window.removeEventListener('beforeunload', persist); persist() }
  }, [bug, persist])

  const press = () => {
    hype.current = Math.min(100, hype.current + HYPE_STEP)
    const gain = clickOf(s.current) * hypeMult(hype.current)
    s.current.bytes += gain; s.current.run += gain; s.current.total += gain; s.current.presses++
    const id = ++popId.current
    setPops((p) => [...p.slice(-8), { id, x: 30 + Math.random() * 40, text: `+${fmt(gain)}` }])
    window.setTimeout(() => setPops((p) => p.filter((x) => x.id !== id)), 800)
    setTick((x) => x + 1)
  }
  const squash = () => {
    const gain = Math.max(50, rateOf(s.current) * 30)
    s.current.bytes += gain; s.current.run += gain; s.current.total += gain; s.current.bugs++
    setMsg(`${UI.bugBonus[L]}: +${fmt(gain)} ${UI.bytes[L]}`)
    setBug(null); nextBug.current = Date.now() + 8000 + Math.random() * 10000
  }
  const buy = (u: Upgrade) => {
    const c = cost(u, s.current.owned[u.id] ?? 0)
    if (s.current.bytes < c) return
    s.current.bytes -= c; s.current.owned[u.id] = (s.current.owned[u.id] ?? 0) + 1
    setTick((x) => x + 1)
  }
  const deploy = () => {
    if (s.current.run < DEPLOY_AT) return
    const gain = Math.max(1, Math.floor(Math.sqrt(s.current.run / DEPLOY_AT)))
    s.current = { ...fresh(), stars: s.current.stars + gain, total: s.current.total, bugs: s.current.bugs, presses: s.current.presses }
    hype.current = 0; setMsg(fill(UI.deployed[L], gain)); persist(); setTick((x) => x + 1)
  }
  const erase = () => {
    if (!confirm) { setConfirm(true); window.setTimeout(() => setConfirm(false), 3000); return }
    s.current = fresh(); hype.current = 0; setConfirm(false); setMsg(null); persist(); setTick((x) => x + 1)
  }

  const st = s.current
  const title = [...TITLES].reverse().find((x) => st.total >= x.at) ?? TITLES[0]
  const canDeploy = st.run >= DEPLOY_AT
  const mult = hypeMult(hype.current)

  return (
    <div className="page bf">
      <header className="page__head">
        <div>
          <Link to="/app/play/games" className="muted bf__back"><ArrowLeft size={14} /> {UI.back[L]}</Link>
          <h1 className="page__title">{UI.title[L]}</h1>
          <p className="muted">{UI.sub[L]}</p>
        </div>
        <Card pad={false} className="head-rank"><div><strong>{title[L]}</strong><span className="muted mono" style={{ fontSize: '0.78rem' }}>{UI.total[L]}: {fmt(st.total)}</span></div></Card>
      </header>

      {msg && <button type="button" className="bf__msg" onClick={() => setMsg(null)} aria-live="polite">{msg}</button>}

      <div className="bf__grid">
        <Card className="bf__stage">
          <div className="bf__stats mono">
            <div><b>{fmt(st.bytes)}</b><span>{UI.bytes[L]}</span></div>
            <div><b>{fmt(rateOf(st))}</b><span>{UI.perSec[L]}</span></div>
            <div><b>{fmt(clickOf(st) * mult)}</b><span>{UI.perPress[L]}</span></div>
            <div><b>★ {st.stars}</b><span>{UI.stars[L]}</span></div>
          </div>
          <div className="bf__arena">
            {pops.map((p) => <span key={p.id} className="bf__pop mono" style={{ left: `${p.x}%` }} aria-hidden="true">{p.text}</span>)}
            {bug && <button type="button" className="bf__bug" style={{ left: `${bug.x}%`, top: `${bug.y}%` }} onClick={squash} aria-label={UI.bug[L]}><Bug size={26} /></button>}
            <button type="button" className="bf__big" onClick={press} aria-label={UI.press[L]}><span>{UI.press[L]}</span></button>
          </div>
          <div className="bf__hype" aria-label={UI.hype[L]}>
            <span className="mono">{UI.hype[L]} ×{mult.toFixed(1)}</span>
            <div className="bf__hypebar"><i style={{ width: `${hype.current}%` }} /></div>
          </div>
          <p className="muted bf__note">{UI.note[L]}</p>
        </Card>

        <div className="bf__side">
          <Card>
            <h3>{UI.shop[L]}</h3>
            <ul className="bf__shop">
              {UPGRADES.map((u) => {
                const n = st.owned[u.id] ?? 0; const c = cost(u, n); const ok = st.bytes >= c
                return (
                  <li key={u.id}>
                    <button type="button" className={`bf__item ${ok ? 'is-ok' : ''}`} disabled={!ok} onClick={() => buy(u)}>
                      <span className="bf__ico" aria-hidden="true">{u.icon}</span>
                      <span className="bf__txt"><strong>{u.name[L]}</strong><small>{u.desc[L]} · {UI.owned[L]} {n}</small></span>
                      <span className="bf__cost mono">{fmt(c)}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </Card>
          <Card tint>
            <h3><Rocket size={16} aria-hidden="true" /> {UI.deploy[L]}</h3>
            <p className="muted">{UI.deployText[L]}</p>
            <button type="button" className="btn btn--primary" disabled={!canDeploy} onClick={deploy}>{canDeploy ? `${UI.deploy[L]} (+${Math.max(1, Math.floor(Math.sqrt(st.run / DEPLOY_AT)))} ★)` : fill(UI.deployLock[L], fmt(DEPLOY_AT))}</button>
            <p className="muted mono" style={{ fontSize: '0.8rem' }}>{UI.squashed[L]}: {st.bugs}</p>
            <button type="button" className="btn btn--sm" onClick={erase}><RotateCcw size={14} /> {confirm ? UI.sure[L] : UI.reset[L]}</button>
          </Card>
        </div>
      </div>
    </div>
  )
}
