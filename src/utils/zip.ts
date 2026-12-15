/** Minimal ZIP writer (STORE method, UTF-8 names, Unix permissions). Enough for project export; no dependency. */
const TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0 } return t })()
export function crc32(data: Uint8Array): number { let c = 0xffffffff; for (let i = 0; i < data.length; i++) c = TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }

export interface ZipEntry { path: string; data: Uint8Array | string }

const enc = new TextEncoder()
const u16 = (v: number) => [v & 0xff, (v >>> 8) & 0xff]
const u32 = (v: number) => [v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff]

export function createZipBytes(entries: ZipEntry[], now = new Date()): Uint8Array {
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1)
  const date = (Math.max(0, now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()
  const parts: Uint8Array[] = []
  const central: number[][] = []
  let offset = 0
  for (const e of entries) {
    const name = enc.encode(e.path)
    const data = typeof e.data === 'string' ? enc.encode(e.data) : e.data
    const crc = crc32(data)
    const local = Uint8Array.from([...u32(0x04034b50), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(time), ...u16(date), ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(name.length), ...u16(0)])
    parts.push(local, name, data)
    central.push([...u32(0x02014b50), ...u16((3 << 8) | 20), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(time), ...u16(date), ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(name.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32((0o100644 << 16) >>> 0), ...u32(offset), ...name])
    offset += local.length + name.length + data.length
  }
  const cd = Uint8Array.from(central.flat())
  const end = Uint8Array.from([...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(entries.length), ...u16(entries.length), ...u32(cd.length), ...u32(offset), ...u16(0)])
  const out = new Uint8Array(offset + cd.length + end.length)
  let p = 0
  for (const part of [...parts, cd, end]) { out.set(part, p); p += part.length }
  return out
}

export const createZip = (entries: ZipEntry[]): Blob => new Blob([createZipBytes(entries) as BlobPart], { type: 'application/zip' })

/** Reads a ZIP (STORE or DEFLATE) with the browser's DecompressionStream. Hard caps protect against decompression bombs. */
export async function readZipEntries(bytes: Uint8Array, opts: { maxEntryBytes?: number; maxTotalBytes?: number } = {}): Promise<Map<string, Uint8Array>> {
  const maxEntry = opts.maxEntryBytes ?? 40 * 1024 * 1024, maxTotal = opts.maxTotalBytes ?? 120 * 1024 * 1024
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let eocd = -1
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break }
  if (eocd < 0) throw new Error('not a zip')
  const count = dv.getUint16(eocd + 10, true)
  let p = dv.getUint32(eocd + 16, true), total = 0
  const out = new Map<string, Uint8Array>()
  const dec = new TextDecoder()
  for (let n = 0; n < count && p + 46 <= bytes.length && dv.getUint32(p, true) === 0x02014b50; n++) {
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), usize = dv.getUint32(p + 24, true)
    const nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lho = dv.getUint32(p + 42, true)
    const name = dec.decode(bytes.subarray(p + 46, p + 46 + nl))
    p += 46 + nl + el + cl
    if (name.endsWith('/') || name.includes('..') || name.startsWith('/')) continue // directories, and ZIP-slip names, are never read
    if (usize > maxEntry || (total += usize) > maxTotal) throw new Error('zip too large once unpacked')
    const start = lho + 30 + dv.getUint16(lho + 26, true) + dv.getUint16(lho + 28, true)
    const raw = bytes.subarray(start, start + csize)
    if (method === 0) { out.set(name, raw); continue }
    if (method !== 8) continue
    const stream = new Blob([raw as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
    const buf = new Uint8Array(await new Response(stream).arrayBuffer())
    if (buf.length > maxEntry) throw new Error('zip entry too large')
    out.set(name, buf)
  }
  return out
}
