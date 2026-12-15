// Video thumbnails: a 16:9 poster at 1280×720, plus one still per chapter of the brand film (used by VideoObject / Clip
// markup, the video sitemap and the /film page). Needs ffmpeg + the 1080p file in public/media.
//
//   npm run media:film
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const media = JSON.parse(fs.readFileSync('src/seo/media.json', 'utf8'))
const src = path.resolve('public', media.film.files.hd.replace(/^\//, ''))
const out = path.resolve('public/media/film')
fs.mkdirSync(out, { recursive: true })

const ff = (args) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { stdio: 'inherit' })
for (const c of media.film.chapters) {
  const file = path.join(out, `${c.id}.jpg`)
  // -ss before -i = fast seek; scale to 1280×720 with a high-quality scaler; q:v 3 ≈ visually lossless JPEG.
  ff(['-ss', String(c.thumbAt ?? c.t + 0.8), '-i', src, '-frames:v', '1', '-vf', 'scale=1280:720:flags=lanczos', '-q:v', '3', file])
  console.log('still', path.relative('.', file))
}
// Main thumbnail: the existing 1920×1080 poster, resized (a smaller file loads faster in video results).
ff(['-i', path.resolve('public/media/forked-learn-film-poster.jpg'), '-vf', 'scale=1280:720:flags=lanczos', '-q:v', '3', path.resolve('public/media/forked-learn-film-thumb-720.jpg')])
console.log('thumb public/media/forked-learn-film-thumb-720.jpg')
