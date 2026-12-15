/**
 * One registry that answers "what is this file?" for the whole app: which viewer opens it, which language colours it,
 * which MIME type it downloads with. Chat uploads, AI-generated project files and the Files panel all go through it.
 */
export type Category = 'code' | 'data' | 'notebook' | 'document' | 'office' | 'image' | 'audio' | 'video' | 'pdf' | 'security' | 'archive' | 'text' | 'binary'
export type Preview = 'code' | 'markdown' | 'html' | 'notebook' | 'table' | 'json' | 'sheet' | 'slides' | 'doc' | 'image' | 'audio' | 'video' | 'pdf' | 'security' | 'download'

export interface FileInfo { ext: string; category: Category; preview: Preview; language: string; label: string; mime: string; text: boolean }

const CODE: Record<string, [string, string]> = {
  py: ['python', 'Python'], pyw: ['python', 'Python'], pyi: ['python', 'Python'], pyx: ['python', 'Cython'],
  js: ['javascript', 'JavaScript'], mjs: ['javascript', 'JavaScript'], cjs: ['javascript', 'JavaScript'], jsx: ['javascript', 'JSX'],
  ts: ['typescript', 'TypeScript'], mts: ['typescript', 'TypeScript'], cts: ['typescript', 'TypeScript'], tsx: ['typescript', 'TSX'],
  css: ['css', 'CSS'], scss: ['css', 'SCSS'], sass: ['css', 'Sass'], less: ['css', 'Less'], vue: ['html', 'Vue'], svelte: ['html', 'Svelte'], astro: ['html', 'Astro'],
  java: ['clike', 'Java'], kt: ['clike', 'Kotlin'], kts: ['clike', 'Kotlin'], scala: ['clike', 'Scala'], groovy: ['clike', 'Groovy'], gradle: ['clike', 'Gradle'],
  c: ['clike', 'C'], h: ['clike', 'C header'], cpp: ['clike', 'C++'], cc: ['clike', 'C++'], cxx: ['clike', 'C++'], hpp: ['clike', 'C++'], ino: ['clike', 'Arduino'],
  cs: ['clike', 'C#'], go: ['clike', 'Go'], rs: ['clike', 'Rust'], php: ['clike', 'PHP'], swift: ['clike', 'Swift'], dart: ['clike', 'Dart'], sol: ['clike', 'Solidity'], zig: ['clike', 'Zig'],
  rb: ['hash', 'Ruby'], pl: ['hash', 'Perl'], lua: ['lua', 'Lua'], r: ['hash', 'R'], jl: ['hash', 'Julia'], ex: ['hash', 'Elixir'], exs: ['hash', 'Elixir'],
  sh: ['hash', 'Shell'], bash: ['hash', 'Shell'], zsh: ['hash', 'Shell'], fish: ['hash', 'Shell'], ps1: ['hash', 'PowerShell'], psm1: ['hash', 'PowerShell'], bat: ['text', 'Batch'], cmd: ['text', 'Batch'],
  sql: ['sql', 'SQL'], yaml: ['hash', 'YAML'], yml: ['hash', 'YAML'], toml: ['hash', 'TOML'], ini: ['hash', 'INI'], cfg: ['hash', 'Config'], conf: ['hash', 'Config'], env: ['hash', 'Environment'],
  tf: ['hash', 'Terraform'], hcl: ['hash', 'HCL'], tfvars: ['hash', 'Terraform'], dockerfile: ['hash', 'Dockerfile'], makefile: ['hash', 'Makefile'], mk: ['hash', 'Makefile'], cmake: ['hash', 'CMake'],
  graphql: ['clike', 'GraphQL'], gql: ['clike', 'GraphQL'], proto: ['clike', 'Protobuf'], glsl: ['clike', 'GLSL'], wgsl: ['clike', 'WGSL'], asm: ['text', 'Assembly'],
  rules: ['hash', 'Rules'], ovpn: ['hash', 'OpenVPN'], properties: ['hash', 'Properties'], gitignore: ['hash', 'Git ignore'], gitattributes: ['hash', 'Git attributes'], lock: ['text', 'Lock file'],
}
const NAMED: Record<string, string> = { dockerfile: 'dockerfile', makefile: 'makefile', 'docker-compose.yml': 'yml', 'docker-compose.yaml': 'yml', '.gitignore': 'gitignore', '.gitconfig': 'ini', '.env': 'env', '.editorconfig': 'ini', 'requirements.txt': 'txt', 'cmakelists.txt': 'cmake' }

const MIME: Record<string, string> = {
  json: 'application/json', jsonl: 'application/x-ndjson', ndjson: 'application/x-ndjson', csv: 'text/csv', tsv: 'text/tab-separated-values', html: 'text/html', htm: 'text/html', css: 'text/css', md: 'text/markdown', mdx: 'text/markdown', txt: 'text/plain',
  xml: 'application/xml', svg: 'image/svg+xml', ipynb: 'application/x-ipynb+json', js: 'text/javascript', mjs: 'text/javascript', ts: 'text/typescript', py: 'text/x-python', yaml: 'application/yaml', yml: 'application/yaml', sarif: 'application/sarif+json', har: 'application/json',
  pdf: 'application/pdf', zip: 'application/zip', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', bmp: 'image/bmp', ico: 'image/x-icon',
  mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', oga: 'audio/ogg', flac: 'audio/flac', opus: 'audio/ogg',
  mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', m4v: 'video/mp4', mkv: 'video/x-matroska', avi: 'video/x-msvideo',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
}
const IMG = new Set(['png', 'jpg', 'jpeg', 'jfif', 'gif', 'webp', 'avif', 'bmp', 'ico', 'apng', 'svg', 'tif', 'tiff', 'heic', 'heif'])
const AUDIO = new Set(['mp3', 'wav', 'm4a', 'aac', 'ogg', 'oga', 'flac', 'opus'])
const VIDEO = new Set(['mp4', 'webm', 'mov', 'm4v', 'avi', 'mkv'])
const SECURITY = new Set(['har', 'sarif', 'nessus', 'nmap', 'gnmap', 'pcap', 'pcapng', 'cap', 'evtx', 'pem', 'crt', 'cer', 'key', 'pub'])
const BINARY_DATA = new Set(['parquet', 'feather', 'arrow', 'h5', 'hdf5', 'sqlite', 'sqlite3', 'db'])
const OFFICE_BIN = new Set(['doc', 'docm', 'dotx', 'xlsm', 'xls', 'ppt', 'pptm', 'odt', 'ods', 'odp', 'rtf', 'epub'])

export const extOf = (name: string): string => { const base = name.split(/[\\/]/).pop() ?? name; const i = base.lastIndexOf('.'); return i > 0 ? base.slice(i + 1).toLowerCase() : '' }
export const baseName = (path: string): string => path.split('/').pop() ?? path

export function describeFile(name: string, mime = ''): FileInfo {
  const lower = baseName(name).toLowerCase()
  const ext = extOf(name) || (NAMED[lower] ?? '')
  const m = MIME[ext] ?? (mime && mime !== 'application/octet-stream' ? mime : 'application/octet-stream')
  const mk = (category: Category, preview: Preview, language: string, label: string, text: boolean): FileInfo => ({ ext, category, preview, language, label, mime: m, text })
  if (ext === 'ipynb') return mk('notebook', 'notebook', 'python', 'Jupyter Notebook', true)
  if (ext === 'svg') return mk('image', 'image', 'html', 'SVG image', true)
  if (IMG.has(ext) || (!ext && mime.startsWith('image/'))) return mk('image', 'image', 'text', ext.toUpperCase() || 'Image', false)
  if (AUDIO.has(ext)) return mk('audio', 'audio', 'text', `${ext.toUpperCase()} audio`, false)
  if (VIDEO.has(ext)) return mk('video', 'video', 'text', `${ext.toUpperCase()} video`, false)
  if (ext === 'pdf') return mk('pdf', 'pdf', 'text', 'PDF', false)
  if (ext === 'xlsx') return mk('office', 'sheet', 'text', 'Excel workbook', false)
  if (ext === 'pptx') return mk('office', 'slides', 'text', 'PowerPoint', false)
  if (ext === 'docx') return mk('office', 'doc', 'text', 'Word document', false)
  if (OFFICE_BIN.has(ext)) return mk('office', 'download', 'text', `${ext.toUpperCase()} document`, false)
  if (ext === 'zip') return mk('archive', 'download', 'text', 'ZIP archive', false)
  if (ext === 'csv' || ext === 'tsv') return mk('data', 'table', 'text', ext.toUpperCase(), true)
  if (ext === 'json' || ext === 'jsonl' || ext === 'ndjson' || ext === 'geojson') return mk('data', 'json', 'javascript', ext === 'json' || ext === 'geojson' ? 'JSON' : 'JSON Lines', true)
  if (BINARY_DATA.has(ext)) return mk('data', 'download', 'text', ext.toUpperCase(), false)
  if (ext === 'pem' || ext === 'crt' || ext === 'cer' || ext === 'key' || ext === 'pub') return mk('security', 'download', 'hash', 'Certificate / key', false)
  if (SECURITY.has(ext)) return mk('security', 'security', 'text', ext.toUpperCase(), ext !== 'pcap' && ext !== 'pcapng' && ext !== 'cap' && ext !== 'evtx')
  if (ext === 'md' || ext === 'mdx' || ext === 'markdown') return mk('document', 'markdown', 'text', 'Markdown', true)
  if (ext === 'html' || ext === 'htm' || ext === 'xhtml') return mk('code', 'html', 'html', 'HTML', true)
  if (ext === 'xml' || ext === 'xsd' || ext === 'xsl') return mk('code', 'code', 'html', 'XML', true)
  if (ext === 'log') return mk('security', 'security', 'text', 'Log', true)
  const c = CODE[ext]
  if (c) return mk('code', 'code', c[0], c[1], true)
  if (ext === 'txt' || ext === 'text' || ext === 'rst' || ext === 'tex' || !ext) return mk('text', 'code', 'text', 'Text', true)
  return mk('binary', 'download', 'text', ext ? ext.toUpperCase() : 'File', false)
}

/** Files that can safely be shown / edited as text. */
export const isTextFile = (name: string): boolean => describeFile(name).text

/** Files of these kinds are sent to the backend as real files (it extracts or summarises them) instead of being pasted into the message. */
export const SERVER_SIDE_EXT = new Set([
  'csv', 'tsv', 'jsonl', 'ndjson', 'parquet', 'feather', 'arrow', 'h5', 'hdf5', 'sqlite', 'sqlite3', 'db',
  'har', 'sarif', 'nessus', 'nmap', 'gnmap', 'pcap', 'pcapng', 'cap', 'evtx', 'pem', 'crt', 'cer', 'key', 'pub', 'ovpn',
  'mp3', 'wav', 'm4a', 'aac', 'ogg', 'oga', 'flac', 'opus', 'mp4', 'webm', 'mov', 'm4v', 'avi', 'mkv', 'zip',
])

const FAMILY: Record<string, string> = {
  python: 'python', py: 'python', javascript: 'javascript', js: 'javascript', jsx: 'javascript', mjs: 'javascript', node: 'javascript', typescript: 'typescript', ts: 'typescript', tsx: 'typescript', json: 'javascript', jsonc: 'javascript',
  java: 'clike', c: 'clike', 'c++': 'clike', cpp: 'clike', csharp: 'clike', 'c#': 'clike', cs: 'clike', go: 'clike', golang: 'clike', rust: 'clike', rs: 'clike', php: 'clike', swift: 'clike', kotlin: 'clike', dart: 'clike', scala: 'clike', solidity: 'clike', sol: 'clike', zig: 'clike', objectivec: 'clike', graphql: 'clike',
  sql: 'sql', mysql: 'sql', postgresql: 'sql', plsql: 'sql', sqlite: 'sql',
  bash: 'hash', sh: 'hash', shell: 'hash', zsh: 'hash', powershell: 'hash', ps1: 'hash', yaml: 'hash', yml: 'hash', toml: 'hash', ini: 'hash', ruby: 'hash', rb: 'hash', r: 'hash', julia: 'hash', perl: 'hash', dockerfile: 'hash', makefile: 'hash', hcl: 'hash', terraform: 'hash', env: 'hash', dotenv: 'hash', elixir: 'hash',
  css: 'css', scss: 'css', sass: 'css', less: 'css', html: 'html', xml: 'html', svg: 'html', vue: 'html', svelte: 'html', lua: 'lua',
}
/** Code-fence language (as the AI writes it) → highlighter family. */
export const languageFamily = (lang: string): string => FAMILY[lang.toLowerCase()] ?? 'text'
