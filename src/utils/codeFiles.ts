/** Helpers for the code the AI writes: which file name / extension a fenced block should get, and how to pull the blocks out of an answer. */

const EXT: Record<string, string> = {
  python: 'py', py: 'py', javascript: 'js', js: 'js', mjs: 'js', node: 'js', jsx: 'jsx', typescript: 'ts', ts: 'ts', tsx: 'tsx',
  html: 'html', css: 'css', scss: 'scss', json: 'json', jsonc: 'json', bash: 'sh', sh: 'sh', shell: 'sh', zsh: 'sh', powershell: 'ps1', ps1: 'ps1',
  sql: 'sql', java: 'java', c: 'c', cpp: 'cpp', 'c++': 'cpp', csharp: 'cs', cs: 'cs', 'c#': 'cs', go: 'go', golang: 'go', rust: 'rs', rs: 'rs',
  php: 'php', ruby: 'rb', rb: 'rb', swift: 'swift', kotlin: 'kt', dart: 'dart', yaml: 'yml', yml: 'yml', xml: 'xml', markdown: 'md', md: 'md',
  toml: 'toml', ini: 'ini', lua: 'lua', r: 'r', matlab: 'm', vue: 'vue', svelte: 'svelte', dockerfile: 'Dockerfile', text: 'txt', txt: 'txt', plaintext: 'txt',
}

export const extFor = (lang: string): string => EXT[lang.toLowerCase()] ?? (/^[a-z0-9]{1,5}$/i.test(lang) && lang ? lang.toLowerCase() : 'txt')

const safeName = (s: string) => s.split(/[\\/]/).pop()!.replace(/[^\w.\- ]+/g, '_').replace(/^\.+/, '').trim().slice(0, 80)

const NAME_IN_INFO = /(?:title|file(?:name)?|name)\s*[=:]\s*["']?([^\s"']+)["']?/i
const NAME_IN_COMMENT = /^\s*(?:#|\/\/|--|\/\*+|<!--)\s*(?:file(?:name)?\s*[:=]\s*)?([\w./\\-]+\.[A-Za-z0-9]{1,8})\s*(?:\*+\/|-->)?\s*$/i

/** A sensible file name for a code block: from the fence info (```py title="app.py"), from a first-line comment (# app.py), or code-N.ext. */
export function guessFileName(lang: string, code: string, index: number, info = ''): string {
  const fromInfo = info.match(NAME_IN_INFO)?.[1] ?? info.split(/\s+/).find((w) => /^[\w./\\-]+\.[A-Za-z0-9]{1,8}$/.test(w))
  if (fromInfo) { const n = safeName(fromInfo); if (n) return n }
  const first = code.split('\n', 1)[0] ?? ''
  const fromComment = first.match(NAME_IN_COMMENT)?.[1]
  if (fromComment) { const n = safeName(fromComment); if (n) return n }
  const ext = extFor(lang)
  return ext === 'Dockerfile' ? 'Dockerfile' : `code-${index + 1}.${ext}`
}

export interface Fence { lang: string; info: string; code: string; index: number }

/** Closed fenced blocks of a Markdown answer, in order (an unfinished block at the end of a cut-off answer is skipped). */
export function extractFences(text: string): Fence[] {
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  const out: Fence[] = []
  let i = 0, index = 0
  while (i < lines.length) {
    const m = lines[i].match(/^\s*```\s*([\w+#.-]*)(.*)$/)
    if (!m) { i++; continue }
    const buf: string[] = []; i++
    let closed = false
    while (i < lines.length) { if (/^\s*```/.test(lines[i])) { closed = true; i++; break } buf.push(lines[i++]) }
    if (closed) out.push({ lang: m[1], info: m[2].trim(), code: buf.join('\n'), index })
    index++
  }
  return out
}

export const lineCount = (code: string) => (code ? code.replace(/\n$/, '').split('\n').length : 0)
