import { useCallback, useEffect, useRef, useState } from 'react'
import { Play, Volume2 } from 'lucide-react'
import { Reveal } from './ui'
import { useI18n } from '../i18n'

/** Window event the hero "Watch the film" button fires. */
export const PLAY_FILM_EVENT = 'forked:play-film'

type Quality = 'hd' | 'sd'
const SRC: Record<Quality, string> = { hd: '/media/forked-learn-film-1080.mp4', sd: '/media/forked-learn-film-720.mp4' }
const POSTER = '/media/forked-learn-film-poster.jpg'

/** Phones and data-saver users start on the lighter 720p file; everyone can switch. */
function initialQuality(): Quality {
  try {
    const c = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
    return window.matchMedia('(max-width: 768px)').matches || c?.saveData ? 'sd' : 'hd'
  } catch { return 'hd' }
}

/**
 * The brand film (1080p / 720p, H.264 + AAC 48 kHz, BT.709, fast-start). Nothing is downloaded until the visitor
 * presses play (preload="none" until then, only the poster loads), so it never slows the first paint. It has sound, so it is
 * never autoplayed; it pauses when scrolled out of view. The picture is never cropped (object-fit: contain), and the
 * visitor can switch 720p / 1080p without losing their place.
 */
export function FilmSection() {
  const { t } = useI18n()
  const ref = useRef<HTMLVideoElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const resume = useRef<{ at: number; play: boolean } | null>(null)
  const [started, setStarted] = useState(false)
  const [quality, setQuality] = useState<Quality>(initialQuality)

  const play = useCallback(() => {
    setStarted(true)
    const v = ref.current
    if (!v) return
    v.controls = true
    void v.play().catch(() => { /* blocked or interrupted: the native controls stay visible */ })
  }, [])

  // The hero button scrolls here and starts the film.
  useEffect(() => {
    const on = () => {
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      box.current?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' })
      play()
    }
    window.addEventListener(PLAY_FILM_EVENT, on)
    return () => window.removeEventListener(PLAY_FILM_EVENT, on)
  }, [play])

  // Pause when the visitor scrolls away.
  useEffect(() => {
    const el = box.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(([e]) => { if (!e.isIntersecting) ref.current?.pause() }, { threshold: 0.15 })
    io.observe(el)
    return () => io.disconnect()
  }, [])

  const pick = (q: Quality) => {
    if (q === quality) return
    const v = ref.current
    resume.current = v && started ? { at: v.currentTime, play: !v.paused && !v.ended } : null
    setQuality(q)
  }

  // After a quality switch, jump back to where the visitor was and keep playing if they were.
  const onLoadedMetadata = () => {
    const v = ref.current
    const r = resume.current
    resume.current = null
    if (!v || !r) return
    try { v.currentTime = r.at } catch { /* ignore */ }
    if (r.play) void v.play().catch(() => undefined)
  }

  return (
    <section className="section film" id="film" aria-labelledby="film-title">
      <div className="container">
        <Reveal className="film__head">
          <span className="eyebrow"><Play size={16} /> {t('Watch the film')}</span>
          <h2 id="film-title">{t('Learn differently. In 25 seconds.')}</h2>
          <p>{t('See what Forked Learn is about, in Arabic and English.')}</p>
        </Reveal>
        <Reveal delay={0.08}>
          <div className="film__wrap">
            <div className={`film__frame pcard ${started ? 'is-playing' : ''}`} ref={box}>
              <video
                key={quality}
                ref={ref}
                className="film__video"
                src={SRC[quality]}
                poster={POSTER}
                preload={started ? 'auto' : 'none'}
                playsInline
                controls={started}
                controlsList="nodownload noplaybackrate"
                onLoadedMetadata={onLoadedMetadata}
                onPlay={() => setStarted(true)}
                onError={() => { if (quality === 'hd') { resume.current = null; setQuality('sd') } }}
                onEnded={() => { setStarted(false); if (ref.current) { ref.current.controls = false; ref.current.load() } }}
                aria-label={t('Forked Learn brand film')}
              >
                {/* Text tracks for accessibility and for engines that read them. Off by default: the film already has Arabic subtitles burned in. */}
                <track kind="captions" srcLang="en" label="English" src="/media/forked-learn-film.en.vtt" />
                <track kind="captions" srcLang="ar" label="العربية" src="/media/forked-learn-film.ar.vtt" />
              </video>
              {!started && (
                <button type="button" className="film__play" onClick={play} aria-label={t('Play the film')}>
                  <span className="film__btn"><Play size={34} fill="currentColor" /></span>
                  <span className="film__meta mono">0:25</span>
                </button>
              )}
            </div>
            <div className="film__bar">
              <span className="film__hint"><Volume2 size={16} aria-hidden="true" /> {t('Best with sound on')}</span>
              <div className="seg seg--sm" role="group" aria-label={t('Video quality')} dir="ltr">
                <button type="button" className={quality === 'sd' ? 'is-on' : ''} aria-pressed={quality === 'sd'} onClick={() => pick('sd')}>720p</button>
                <button type="button" className={quality === 'hd' ? 'is-on' : ''} aria-pressed={quality === 'hd'} onClick={() => pick('hd')}>1080p</button>
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  )
}
