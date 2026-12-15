import { useCallback, useEffect, useState } from 'react'
import { getLessons, loadTrack, type MasarLesson, type TrackId } from '../../data/masar'
import { useI18n } from '../../i18n'

/**
 * Lessons of one track in the CURRENT interface language. Both languages are loaded together, so after the first load a
 * language switch re-renders synchronously (same frame as the rest of the app) instead of showing a loader.
 */
export function useTrackLessons(track: TrackId | undefined): { lessons: MasarLesson[] | null; failed: boolean; retry: () => void } {
  const { lang } = useI18n()
  const [, bump] = useState(0)
  const [failed, setFailed] = useState(false)
  const [nonce, setNonce] = useState(0)
  useEffect(() => {
    if (!track) return
    let alive = true
    setFailed(false)
    loadTrack(track).then(() => { if (alive) bump((n) => n + 1) }, () => { if (alive) setFailed(true) })
    return () => { alive = false }
  }, [track, nonce])
  const retry = useCallback(() => setNonce((n) => n + 1), [])
  return { lessons: track ? getLessons(track, lang) : null, failed, retry }
}
