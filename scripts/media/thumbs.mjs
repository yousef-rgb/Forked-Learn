// 640 px-wide thumbnails for every screenshot (public/screenshots/thumbs/…), used as `thumbnailUrl` and for small screens.
//   npm run media:thumbs     (needs ffmpeg)
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const dir = path.resolve('public/screenshots')
const out = path.join(dir, 'thumbs')
fs.mkdirSync(out, { recursive: true })
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.jpg'))) {
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', path.join(dir, f), '-vf', 'scale=640:-2:flags=lanczos', '-q:v', '4', path.join(out, f)], { stdio: 'inherit' })
  console.log('thumb', f)
}
