// Loads src/seo/media.json and turns it into absolute URLs with real file sizes. Fails the build when a listed file is
// missing, so a broken image can never reach the sitemap.
import fs from 'node:fs'
import path from 'node:path'

const PUB = path.resolve('public')
const onDisk = (p) => path.join(PUB, p.replace(/^\//, ''))

/** Pixel size of a JPEG or PNG without any dependency. */
export function imageSize(file) {
  const b = fs.readFileSync(file)
  if (b[0] === 0x89 && b[1] === 0x50) return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), type: 'image/png' }
  if (b[0] === 0xff && b[1] === 0xd8) {
    let i = 2
    while (i < b.length) {
      if (b[i] !== 0xff) { i++; continue }
      const m = b[i + 1]
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7), type: 'image/jpeg' }
      i += 2 + b.readUInt16BE(i + 2)
    }
  }
  throw new Error(`imageSize: unsupported or corrupt image ${file}`)
}

export function requireFile(p) {
  if (!fs.existsSync(onDisk(p))) throw new Error(`media: file listed but missing: public${p}`)
  return onDisk(p)
}

/** "00:02.400" → 2.4 */
const secs = (t) => t.split(':').reduce((a, x) => a * 60 + parseFloat(x), 0)

export function parseVtt(text) {
  const cues = []
  for (const block of text.split(/\n{2,}/)) {
    const m = /(\d+:)?(\d\d:\d\d\.\d+)\s+-->\s+(\d+:)?(\d\d:\d\d\.\d+)\n([\s\S]+)/.exec(block.trim())
    if (m) cues.push({ start: secs((m[1] || '') + m[2]), end: secs((m[3] || '') + m[4]), text: m[5].replace(/\n/g, ' ').trim() })
  }
  return cues
}

export const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

export function loadMedia(origin, readJson) {
  const reg = readJson('src/seo/media.json')
  const abs = (p) => origin + p

  const sizeOf = (p) => imageSize(requireFile(p))
  const brandSize = sizeOf(reg.brandImage.file)
  const brand = { url: abs(reg.brandImage.file), ...brandSize, alt: reg.brandImage.alt }

  const screenshots = reg.screenshots.map((s) => {
    const file = `/screenshots/${s.id}.${s.lang}.jpg`
    const thumb = `/screenshots/thumbs/${s.id}.${s.lang}.jpg`
    const a = sizeOf(file)
    const t = sizeOf(thumb)
    return { ...s, file, thumb, url: abs(file), thumbUrl: abs(thumb), w: a.w, h: a.h, tw: t.w, th: t.h, type: a.type }
  })

  const f = reg.film
  for (const p of [f.files.hd, f.files.sd, f.poster, f.thumb, f.captions.en, f.captions.ar]) requireFile(p)
  const poster = sizeOf(f.poster)
  const thumb = sizeOf(f.thumb)
  const chapters = f.chapters.map((c) => {
    const file = `/media/film/${c.id}.jpg`
    const s = sizeOf(file)
    return { ...c, file, url: abs(file), w: s.w, h: s.h }
  })
  const captions = {}
  for (const l of ['en', 'ar']) captions[l] = parseVtt(fs.readFileSync(onDisk(f.captions[l]), 'utf8'))
  const film = {
    ...f, chapters, captions: { ...f.captions, cues: captions },
    urls: { hd: abs(f.files.hd), sd: abs(f.files.sd), poster: abs(f.poster), thumb: abs(f.thumb), en: abs(f.captions.en), ar: abs(f.captions.ar) },
    posterSize: poster, thumbSize: thumb,
    bytes: fs.statSync(onDisk(f.files.hd)).size,
    durationISO: `PT${Math.floor(f.duration / 60) ? Math.floor(f.duration / 60) + 'M' : ''}${f.duration % 60}S`,
  }
  return { brand, screenshots, film }
}
