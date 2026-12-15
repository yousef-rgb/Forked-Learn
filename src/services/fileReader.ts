/**
 * Reads the files a user attaches to the AI chat, entirely in the browser.
 *  - Code / text / config / data files are read as text and inlined into the message as fenced blocks, so ANY chat backend
 *    (JSON or multipart) receives their content. Jupyter notebooks are flattened to their code, markdown and text outputs.
 *  - Images are validated, converted to PNG/JPEG when the browser's format is not one every model reads (BMP, AVIF, TIFF, ICO…),
 *    downscaled when huge (max side 2048 px) and sent as real files (multipart) for vision models.
 *  - Documents (PDF, Word, Excel, PowerPoint, OpenDocument, EPUB, RTF) are sent as real files (multipart); the backend turns them into text.
 *  - Data sets, security artefacts (HAR, SARIF, PCAP, certificates…), audio and ZIP archives are sent as real files too: the backend profiles or
 *    summarises them (and hides secrets). Files that would not fit in a serverless request body are marked `viaStorage`: the chat store uploads
 *    them to the user's private Supabase bucket and the backend reads them back from there.
 *  - Videos are described here in the browser (duration, size, a few still frames for vision models); the video itself is never sent.
 * Nothing here talks to the network.
 */
import { SERVER_SIDE_EXT } from '../utils/fileTypes'

export const FILE_LIMITS = {
  maxFiles: 8,
  /** Raw size we will even try to read. */
  maxTextBytes: 2 * 1024 * 1024,
  maxImageBytes: 25 * 1024 * 1024,
  /** What may travel in the request body. Vercel rejects bodies over 4.5 MB, so keep the default below that; raise VITE_MAX_DOC_MB if the backend runs elsewhere. */
  maxDirectBytes: Math.max(1, Number(import.meta.env.VITE_MAX_DOC_MB) || 4) * 1024 * 1024,
  /** Largest file the assistant can read at all (it travels through Supabase Storage). 50 MB is the Supabase free-plan ceiling; keep in step with the backend's MAX_STORED_FILE_BYTES. */
  maxStoredBytes: Math.max(1, Number(import.meta.env.VITE_MAX_STORED_MB) || 50) * 1024 * 1024,
  videoFrames: 4,
  /** Characters inlined per file / across the whole message (keeps the prompt inside the model's context window). */
  maxCharsPerFile: 80_000,
  maxCharsTotal: 200_000,
  maxImageSide: 2048,
} as const

/** extension (lowercase, no dot) → fenced-block language */
const CODE: Record<string, string> = {
  py: 'python', pyw: 'python', pyi: 'python', ipynb: 'python',
  js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'jsx', ts: 'typescript', mts: 'typescript', cts: 'typescript', tsx: 'tsx',
  json: 'json', jsonc: 'json', json5: 'json', html: 'html', htm: 'html', xhtml: 'html', css: 'css', scss: 'scss', sass: 'sass', less: 'less',
  vue: 'vue', svelte: 'svelte', astro: 'astro', md: 'markdown', mdx: 'markdown', txt: 'text', text: 'text', log: 'text', csv: 'csv', tsv: 'tsv',
  xml: 'xml', svg: 'xml', yaml: 'yaml', yml: 'yaml', toml: 'toml', ini: 'ini', cfg: 'ini', conf: 'ini', properties: 'properties', env: 'dotenv',
  sh: 'bash', bash: 'bash', zsh: 'bash', fish: 'bash', bat: 'batch', cmd: 'batch', ps1: 'powershell', sql: 'sql',
  java: 'java', kt: 'kotlin', kts: 'kotlin', scala: 'scala', groovy: 'groovy', gradle: 'groovy', c: 'c', h: 'c', cpp: 'cpp', cc: 'cpp', cxx: 'cpp', hpp: 'cpp', hh: 'cpp',
  cs: 'csharp', go: 'go', rs: 'rust', rb: 'ruby', php: 'php', swift: 'swift', dart: 'dart', lua: 'lua', r: 'r', jl: 'julia', pl: 'perl', pm: 'perl',
  m: 'objectivec', mm: 'objectivec', hs: 'haskell', ex: 'elixir', exs: 'elixir', erl: 'erlang', clj: 'clojure', cljs: 'clojure', ml: 'ocaml', fs: 'fsharp',
  nim: 'nim', zig: 'zig', sol: 'solidity', graphql: 'graphql', gql: 'graphql', proto: 'protobuf', tf: 'hcl', hcl: 'hcl', tex: 'latex',
  glsl: 'glsl', frag: 'glsl', vert: 'glsl', wgsl: 'wgsl', asm: 'asm', s: 'asm', v: 'verilog', sv: 'verilog', vhd: 'vhdl', mk: 'makefile', cmake: 'cmake',
  gitignore: 'text', gitattributes: 'text', editorconfig: 'ini', prettierrc: 'json', eslintrc: 'json', npmrc: 'ini', lock: 'text',
}
/** Files identified by their whole name rather than an extension. */
const NAMED: Record<string, string> = {
  dockerfile: 'dockerfile', makefile: 'makefile', procfile: 'text', gemfile: 'ruby', rakefile: 'ruby', 'cmakelists.txt': 'cmake',
  '.gitignore': 'text', '.gitattributes': 'text', '.env': 'dotenv', '.editorconfig': 'ini', '.prettierrc': 'json', '.eslintrc': 'json', '.npmrc': 'ini',
  license: 'text', readme: 'markdown', 'requirements.txt': 'text',
}
/** Documents the backend can read (the file types Claude.ai accepts, plus PowerPoint / OpenDocument sheets and slides). */
const DOC: Record<string, string> = {
  pdf: 'pdf', docx: 'docx', docm: 'docx', dotx: 'docx', xlsx: 'xlsx', xlsm: 'xlsx', pptx: 'pptx', pptm: 'pptx',
  odt: 'odt', ods: 'ods', odp: 'odp', epub: 'epub', rtf: 'rtf',
}
const DOC_MIME = ['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'application/vnd.oasis.opendocument.text', 'application/vnd.oasis.opendocument.spreadsheet',
  'application/vnd.oasis.opendocument.presentation', 'application/epub+zip', 'application/rtf', 'text/rtf']
/** Old binary Office formats cannot be read; say so instead of failing silently. */
const LEGACY = new Set(['doc', 'xls', 'ppt', 'dot', 'xlt', 'pps', 'pot', 'pages', 'numbers', 'key'])
/** Formats every vision model can read; anything else is converted to PNG/JPEG in the browser first. */
const NATIVE_IMAGE = /^image\/(png|jpeg|webp|gif)$/
const IMAGE_EXT = ['png', 'jpg', 'jpeg', 'jfif', 'webp', 'gif', 'bmp', 'avif', 'heic', 'heif', 'tif', 'tiff', 'ico', 'apng']

/** Value for <input type="file" accept>. */
const VIDEO_EXT = new Set(['mp4', 'webm', 'mov', 'm4v', 'avi', 'mkv'])
export const ACCEPT_ATTR = ['image/*', 'audio/*', 'video/*', ...IMAGE_EXT.map((e) => `.${e}`), ...[...SERVER_SIDE_EXT].map((e) => `.${e}`), ...Object.keys(CODE).map((e) => `.${e}`), ...Object.keys(DOC).map((e) => `.${e}`), ...DOC_MIME, 'text/*'].join(',')

const LABEL: Record<string, string> = {
  python: 'Python', javascript: 'JavaScript', jsx: 'JSX', typescript: 'TypeScript', tsx: 'TSX', json: 'JSON', html: 'HTML', css: 'CSS', scss: 'SCSS',
  pdf: 'PDF', docx: 'Word', xlsx: 'Excel', pptx: 'PowerPoint', odt: 'OpenDocument', ods: 'OpenDocument', odp: 'OpenDocument', epub: 'EPUB', rtf: 'RTF',
  markdown: 'Markdown', text: 'Text', bash: 'Shell', sql: 'SQL', java: 'Java', kotlin: 'Kotlin', c: 'C', cpp: 'C++', csharp: 'C#', go: 'Go', rust: 'Rust',
  ruby: 'Ruby', php: 'PHP', swift: 'Swift', dart: 'Dart', yaml: 'YAML', xml: 'XML', csv: 'CSV', dockerfile: 'Dockerfile', vue: 'Vue', svelte: 'Svelte',
}
export const languageLabel = (lang: string) => LABEL[lang] ?? lang.charAt(0).toUpperCase() + lang.slice(1)

export class FileError extends Error {
  key: string
  vars?: Record<string, string | number>
  constructor(key: string, vars?: Record<string, string | number>) {
    super(vars ? key.replace(/\{(\w+)\}/g, (m, k: string) => String(vars[k] ?? m)) : key)
    this.key = key; this.vars = vars; this.name = 'FileError'
  }
}

export interface PreparedFile {
  id: string
  name: string
  size: number
  kind: 'image' | 'code' | 'doc'
  /** Image: the (possibly converted / downscaled) file to upload. Code and document: the original file. */
  file: File
  previewUrl?: string
  language?: string
  text?: string
  lines?: number
  truncated?: boolean
  /** Shown once as a gentle toast (e.g. "this looks like it may hold secrets"). */
  warning?: string
  /** Too big for the request body: it is uploaded to storage first and the backend reads it from there. */
  viaStorage?: boolean
  /** Still frames taken from a video, sent to vision models as images. */
  frames?: File[]
  /** Too big to keep in the user's storage (only its description is used). */
  noStore?: boolean
}

const extOf = (name: string) => { const i = name.lastIndexOf('.'); return i > 0 || (i === 0 && name.length > 1) ? name.slice(i + 1).toLowerCase() : '' }
const baseOf = (name: string) => name.split(/[\\/]/).pop() ?? name
const uid = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`)

export const isImageFile = (f: File) => f.type.startsWith('image/') && f.type !== 'image/svg+xml' ? true : IMAGE_EXT.includes(extOf(f.name))

/** Decode as UTF-8; fall back to UTF-16 when a BOM says so (common for files saved by Windows tools). */
async function readText(file: File): Promise<string> {
  const buf = await file.arrayBuffer()
  const b = new Uint8Array(buf)
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(buf).replace(/^\uFEFF/, '')
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(buf).replace(/^\uFEFF/, '')
  return new TextDecoder('utf-8').decode(buf).replace(/^\uFEFF/, '')
}
const looksBinary = async (file: File) => {
  const head = new Uint8Array(await file.slice(0, 8192).arrayBuffer())
  if ((head[0] === 0xff && head[1] === 0xfe) || (head[0] === 0xfe && head[1] === 0xff)) return false // UTF-16 text
  return head.includes(0)
}

/** Flattens a Jupyter notebook into readable text: markdown cells as comments, code cells verbatim, short text outputs. */
function notebookToText(raw: string): string {
  type Cell = { cell_type?: string; source?: string | string[]; outputs?: { text?: string | string[]; data?: Record<string, string | string[]> }[] }
  const nb = JSON.parse(raw) as { cells?: Cell[] }
  const join = (s: string | string[] | undefined) => (Array.isArray(s) ? s.join('') : s ?? '')
  const out: string[] = []
  for (const c of nb.cells ?? []) {
    const src = join(c.source).trimEnd()
    if (c.cell_type === 'markdown') out.push('# %% [markdown]\n' + src.split('\n').map((l) => `# ${l}`).join('\n'))
    else if (c.cell_type === 'code') {
      out.push('# %%\n' + src)
      for (const o of c.outputs ?? []) {
        const t = join(o.text ?? o.data?.['text/plain']).trim()
        if (t) out.push('# Output:\n' + t.slice(0, 600).split('\n').map((l) => `# ${l}`).join('\n'))
      }
    }
  }
  return out.join('\n\n')
}

const SECRET_HINT = /(api[_-]?key|secret|token|passwd|password|private[_-]?key)\s*[=:]\s*\S{8,}|-----BEGIN [A-Z ]*PRIVATE KEY-----/i

const fileExt = (f: File) => extOf(f.name)
const isNativeImage = (f: File) => NATIVE_IMAGE.test(f.type) || (!f.type && ['png', 'jpg', 'jpeg', 'jfif', 'webp', 'gif'].includes(fileExt(f)))

/** Converts unusual formats (BMP, AVIF, TIFF, ICO, HEIC where the browser can decode it…) to PNG/JPEG and shrinks huge pictures. */
async function normalizeImage(file: File): Promise<File> {
  const native = isNativeImage(file)
  const cannot = () => new FileError('{name} is an image format that cannot be read. Use PNG, JPG, WebP or GIF.', { name: baseOf(file.name) })
  if (typeof createImageBitmap !== 'function') { if (native) return file; throw cannot() }
  let bmp: ImageBitmap
  try { bmp = await createImageBitmap(file) } catch { if (native) return file; throw cannot() } // e.g. HEIC in Chrome: nothing can read it
  const max = Math.max(bmp.width, bmp.height)
  if (native && max <= FILE_LIMITS.maxImageSide && file.size <= 1.5 * 1024 * 1024) { bmp.close(); return file }
  const scale = Math.min(1, FILE_LIMITS.maxImageSide / max)
  const w = Math.max(1, Math.round(bmp.width * scale)), h = Math.max(1, Math.round(bmp.height * scale))
  const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) { bmp.close(); if (native) return file; throw cannot() }
  const keepAlpha = /png|gif|apng|webp|bmp|avif|tiff|icon/.test(file.type) || !file.type
  if (!keepAlpha) { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h) }
  ctx.drawImage(bmp, 0, 0, w, h); bmp.close()
  const type = keepAlpha ? 'image/png' : 'image/jpeg'
  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, type, 0.88))
  if (!blob) { if (native) return file; throw cannot() }
  if (native && blob.size >= file.size) return file // re-encoding did not help
  const name = baseOf(file.name).replace(/\.[^.]+$/, '') + (type === 'image/png' ? '.png' : '.jpg')
  return new File([blob], name, { type })
}

/** Cheap signature check so a renamed or broken file fails here with a clear message instead of in the backend. */
async function docSignatureOk(file: File, kind: string): Promise<boolean> {
  const h = new Uint8Array(await file.slice(0, 8).arrayBuffer())
  const str = String.fromCharCode(...h)
  if (kind === 'pdf') return str.startsWith('%PDF')
  if (kind === 'rtf') return /^\s*\{\\/.test(str)
  return str.startsWith('PK')
}

export async function prepareFile(file: File): Promise<PreparedFile> {
  const name = baseOf(file.name)
  const ext = extOf(name)
  const lower = name.toLowerCase()

  if (isImageFile(file)) {
    if (file.size > FILE_LIMITS.maxImageBytes) throw new FileError('{name} is over {mb} MB.', { name, mb: FILE_LIMITS.maxImageBytes / 1024 / 1024 })
    const out = await normalizeImage(file)
    return { id: uid(), name, size: out.size, kind: 'image', file: out, previewUrl: URL.createObjectURL(out) }
  }

  if (LEGACY.has(ext)) throw new FileError('{name} uses an old Office format. Save it as .docx, .xlsx or .pptx (or PDF) and attach it again.', { name })
  if (VIDEO_EXT.has(ext) || (!ext && file.type.startsWith('video/'))) return prepareVideo(file, name)
  const docKind = DOC[ext]
  const serverSide = SERVER_SIDE_EXT.has(ext) || ext === 'env' || lower.startsWith('.env') || (!ext && file.type.startsWith('audio/'))
  if (docKind || serverSide) {
    if (file.size > FILE_LIMITS.maxStoredBytes) throw new FileError('{name} is over {mb} MB.', { name, mb: Math.round(FILE_LIMITS.maxStoredBytes / 1024 / 1024) })
    if (docKind && !(await docSignatureOk(file, docKind))) throw new FileError('{name} is damaged or is not a real {type} file.', { name, type: languageLabel(docKind) })
    if (ext === 'zip' && !(await docSignatureOk(file, 'zip'))) throw new FileError('{name} is damaged or is not a real {type} file.', { name, type: 'ZIP' })
    const head = await file.slice(0, 16384).text().catch(() => '')
    const warning = ext === 'pem' || ext === 'key' || ext === 'ovpn' || ext === 'env' || lower.startsWith('.env') || SECRET_HINT.test(head) ? 'secrets' : undefined
    return { id: uid(), name, size: file.size, kind: 'doc', file, language: docKind ?? (ext || 'audio'), viaStorage: file.size > FILE_LIMITS.maxDirectBytes, warning }
  }

  const language = NAMED[lower] ?? CODE[ext]
  if (file.size > FILE_LIMITS.maxTextBytes) {
    // Big logs, SQL dumps, JSON, XML… : the backend reads the beginning and says so (never the whole file into the prompt).
    if (file.size > FILE_LIMITS.maxStoredBytes || ext === 'ipynb' || (await looksBinary(file))) throw new FileError('{name} is too large to read ({mb} MB max).', { name, mb: Math.round(FILE_LIMITS.maxStoredBytes / 1024 / 1024) })
    return { id: uid(), name, size: file.size, kind: 'doc', file, language: language ?? 'text', viaStorage: file.size > FILE_LIMITS.maxDirectBytes }
  }
  if (!language && (await looksBinary(file))) throw new FileError('{name} is a binary file. Attach source code, text, a document or an image.', { name })
  if (language && ext !== 'ipynb' && (await looksBinary(file))) throw new FileError('{name} is a binary file. Attach source code, text, a document or an image.', { name })

  let text = await readText(file)
  if (ext === 'ipynb') {
    try { text = notebookToText(text) } catch { throw new FileError('{name} is not a valid Jupyter notebook.', { name }) }
  }
  const lines = text.length ? text.split('\n').length : 0
  let truncated = false
  if (text.length > FILE_LIMITS.maxCharsPerFile) { text = text.slice(0, FILE_LIMITS.maxCharsPerFile); truncated = true }
  const warning = SECRET_HINT.test(text) || lower === '.env' || ext === 'env' ? 'secrets' : undefined
  return { id: uid(), name, size: file.size, kind: 'code', file, language: language ?? 'text', text, lines, truncated, warning }
}

/** Reads a video's size and takes a few evenly spaced still frames for vision models. Never throws: a format the browser cannot play just has no frames. */
async function prepareVideo(file: File, name: string): Promise<PreparedFile> {
  const url = URL.createObjectURL(file)
  const frames: File[] = []
  let info = ''
  try {
    const v = document.createElement('video')
    v.muted = true; v.preload = 'metadata'; v.playsInline = true; v.src = url
    const once = (ev: string, ms: number) => new Promise<boolean>((res) => { const t = window.setTimeout(() => res(false), ms); v.addEventListener(ev, () => { window.clearTimeout(t); res(true) }, { once: true }) })
    if (await once('loadedmetadata', 8000) && Number.isFinite(v.duration) && v.videoWidth) {
      const secs = Math.round(v.duration)
      info = `${v.videoWidth}×${v.videoHeight}, ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')} long`
      const scale = Math.min(1, 768 / Math.max(v.videoWidth, v.videoHeight))
      const canvas = document.createElement('canvas'); canvas.width = Math.round(v.videoWidth * scale); canvas.height = Math.round(v.videoHeight * scale)
      const ctx = canvas.getContext('2d')
      for (let i = 1; ctx && i <= FILE_LIMITS.videoFrames; i++) {
        const seeked = once('seeked', 6000); v.currentTime = (v.duration * i) / (FILE_LIMITS.videoFrames + 1)
        if (!(await seeked)) break
        ctx.drawImage(v, 0, 0, canvas.width, canvas.height)
        const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', 0.8))
        if (blob) frames.push(new File([blob], `${baseOf(name).replace(/\.[^.]+$/, '')}-frame${i}.jpg`, { type: 'image/jpeg' }))
      }
    }
  } catch { /* unreadable video: described without frames */ } finally { URL.revokeObjectURL(url) }
  const text = `Video file ${name}: ${humanSize(file.size)}${info ? `, ${info}` : ', details could not be read in this browser'}. The audio track is not transcribed. ${frames.length ? `${frames.length} still frames taken at even intervals are attached as images.` : 'No still frames could be taken.'}`
  return { id: uid(), name, size: file.size, kind: 'code', file, language: 'video', text, lines: 1, frames, noStore: file.size > FILE_LIMITS.maxStoredBytes }
}

/**
 * Which documents must go through storage: the ones already marked, then the biggest ones until everything that stays in the request body
 * (images + documents) fits the budget.
 */
export function planUploads(files: PreparedFile[]): Set<string> {
  const via = new Set(files.filter((f) => f.kind === 'doc' && f.viaStorage).map((f) => f.id))
  let direct = files.filter((f) => !via.has(f.id) && (f.kind === 'doc' || f.kind === 'image')).reduce((n, f) => n + (f.kind === 'image' ? f.file.size : f.size), 0)
  for (const f of files.filter((x) => x.kind === 'doc' && !via.has(x.id)).sort((a, b) => b.size - a.size)) {
    if (direct <= FILE_LIMITS.maxDirectBytes) break
    via.add(f.id); direct -= f.size
  }
  return via
}

const fenceFor = (s: string) => '`'.repeat(Math.max(3, (s.match(/`+/g) ?? []).reduce((m, r) => Math.max(m, r.length), 0) + 1))

/** The text actually sent to the backend: what the user typed + every code/text file as a fenced block. */
export function buildMessage(userText: string, files: PreparedFile[]): string {
  const code = files.filter((f) => f.kind === 'code')
  const images = files.filter((f) => f.kind === 'image')
  const docs = files.filter((f) => f.kind === 'doc')
  const parts: string[] = []
  const typed = userText.trim()
  parts.push(typed || (files.length ? 'Please review the attached file(s) and tell me what they do and anything that looks wrong or can be improved.' : ''))
  let budget = FILE_LIMITS.maxCharsTotal
  if (code.length) {
    parts.push(`Attached files (${code.length}):`)
    code.forEach((f, i) => {
      let body = f.text ?? ''
      let cut = !!f.truncated
      if (body.length > budget) { body = body.slice(0, Math.max(0, budget)); cut = true }
      budget -= body.length
      const fence = fenceFor(body)
      parts.push(`[File ${i + 1}: ${f.name} — ${languageLabel(f.language ?? 'text')}, ${f.lines ?? 0} lines${cut ? ', truncated for length' : ''}]\n${fence}${f.language ?? ''}\n${body}\n${fence}`)
    })
  }
  if (docs.length) parts.push(`(${docs.length} file${docs.length > 1 ? 's' : ''} attached: ${docs.map((d) => d.name).join(', ')} — the server adds their extracted text or a summary)`)
  if (images.length) parts.push(`(${images.length} image${images.length > 1 ? 's' : ''} attached: ${images.map((i) => i.name).join(', ')})`)
  return parts.filter(Boolean).join('\n\n')
}

export const humanSize = (n: number) => (n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`)
