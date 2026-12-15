import { useState } from 'react'
import { ExternalLink, Play } from 'lucide-react'
import type { MasarVideo } from '../../data/masar'
import { useI18n } from '../../i18n'

/**
 * One lesson video. The parent gives it the video for the CURRENT language and `key`s it by video id, so switching the
 * interface language swaps in the other language's video and always returns to the (cheap) thumbnail state.
 * Nothing is loaded from YouTube until the learner presses play (privacy-enhanced nocookie embed).
 */
export function LessonVideo({ video }: { video: MasarVideo | null }) {
  const { t, lang } = useI18n()
  const [playing, setPlaying] = useState(false)
  if (!video) return <p className="mz-novideo muted">{t('There isn’t a video for this lesson yet.')}</p>
  return (
    <div className="mz-video pcard">
      <div className="mz-video__frame">
        {playing ? (
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${video.videoId}?autoplay=1&rel=0&playsinline=1`}
            title={video.title}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
          />
        ) : (
          <button type="button" className="mz-video__launch" onClick={() => setPlaying(true)} aria-label={`${t('Watch the lesson')}: ${video.title}`}>
            <img src={`https://i.ytimg.com/vi/${video.videoId}/hqdefault.jpg`} alt="" loading="lazy" width={480} height={360} onError={(e) => { e.currentTarget.style.display = 'none' }} />
            <span className="mz-video__play" aria-hidden="true"><Play size={26} fill="currentColor" /></span>
          </button>
        )}
      </div>
      <div className="mz-video__meta">
        <div className="mz-video__text">
          <strong dir="auto">{video.title}</strong>
          <span className="muted" dir="auto">{video.channel}{video.durationMin ? ` · ${video.durationMin} ${t('min')}` : ''}</span>
        </div>
        <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
          <span className="chip chip--soft" title={t('The video follows the interface language.')}>{lang === 'ar' ? t('Arabic video') : t('English video')}</span>
          <a className="btn btn--sm" href={video.sourceUrl ?? `https://www.youtube.com/watch?v=${video.videoId}`} target="_blank" rel="noopener noreferrer">{t('Watch on YouTube')} <ExternalLink size={14} aria-hidden="true" /></a>
        </div>
      </div>
      <p className="muted mz-video__note">{t('Video shared by its creator and streamed from YouTube.')}</p>
    </div>
  )
}
