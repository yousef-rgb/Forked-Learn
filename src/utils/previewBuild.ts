/**
 * Turns the files of a generated project into ONE html document that the sandboxed preview frame (public/preview-frame.html) can run.
 *  - static sites: index.html with its relative <link>/<script>/<img> inlined,
 *  - Vite / React style projects: every module is compiled in the browser with sucrase (TS + JSX), local imports become blob modules
 *    (import map) and packages are loaded from esm.sh (pinned to the versions in package.json),
 *  - everything else (servers, CLIs, notebooks...): "not previewable", with the reason.
 * Nothing here executes the project: the result is data for the frame, which runs it in an opaque origin.
 */
export interface PreviewFile { path: string; content: string }
export type PreviewResult =
  | { ok: true; kind: 'static' | 'modules'; html: string; blobs: Record<string, string>; notes: string[] }
  | { ok: false; reason: 'empty' | 'server' | 'no-entry' | 'too-big' | 'error'; message: string }

const MAX_TOTAL = 4_000_000
const dirOf = (p: string) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '')
const extOf = (p: string) => (/\.([a-z0-9]+)$/i.exec(p)?.[1] ?? '').toLowerCase()
const esc = (s: string) => s.replace(/<\/(script|style)/gi, '<\\/$1')

/** Resolves "./a", "../b", "/src/c" (project root) or "@/d" (src) against the importing file; returns the path of an existing file or undefined. */
export function resolveLocal(spec: string, from: string, has: (p: string) => boolean): string | undefined {
  let base: string
  if (spec.startsWith('@/')) base = `src/${spec.slice(2)}`
  else if (spec.startsWith('/')) base = spec.slice(1)
  else base = [...(dirOf(from) ? dirOf(from).split('/') : []), ...spec.split('/')].reduce<string[]>((a, s) => { if (s === '..') a.pop(); else if (s !== '.' && s !== '') a.push(s); return a }, []).join('/')
  const clean = base.replace(/[?#].*$/, '')
  const tries = [clean, ...['.tsx', '.ts', '.jsx', '.js', '.mjs', '.json', '.css'].map((e) => clean + e), ...['tsx', 'ts', 'jsx', 'js'].map((e) => `${clean}/index.${e}`)]
  return tries.find(has)
}

const svgData = (text: string) => `data:image/svg+xml;utf8,${encodeURIComponent(text)}`

/** Inlines relative stylesheets, scripts and svg images of a static page. */
function inlineStatic(html: string, files: Map<string, string>, htmlPath: string): { html: string; notes: string[] } {
  const notes: string[] = []
  const get = (ref: string) => { const p = resolveLocal(ref, htmlPath, (x) => files.has(x)); return p ? { p, text: files.get(p)! } : undefined }
  const isLocal = (u: string) => !!u && !/^(https?:|data:|blob:|mailto:|tel:|#|\/\/)/i.test(u)
  let out = html.replace(/<link\b[^>]*>/gi, (tag) => {
    if (!/rel\s*=\s*["']?stylesheet/i.test(tag)) return tag
    const href = /href\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1]
    if (!href || !isLocal(href)) return tag
    const f = get(href)
    if (!f) { notes.push(`missing ${href}`); return '' }
    return `<style>${esc(inlineCssUrls(f.text, files, f.p))}</style>`
  })
  out = out.replace(/<script\b([^>]*)\bsrc\s*=\s*["']([^"']+)["']([^>]*)>\s*<\/script>/gi, (all, a: string, src: string, b: string) => {
    if (!isLocal(src)) return all
    const f = get(src)
    if (!f) { notes.push(`missing ${src}`); return '' }
    return `<script${`${a} ${b}`.replace(/\s+/g, ' ').replace(/\s*\bdefer\b|\s*\basync\b/gi, '')}>${esc(f.text)}</script>`
  })
  out = out.replace(/(<img\b[^>]*\bsrc\s*=\s*["'])([^"']+)(["'])/gi, (all, a: string, src: string, c: string) => {
    if (!isLocal(src)) return all
    const f = get(src)
    return f && extOf(f.p) === 'svg' ? `${a}${svgData(f.text)}${c}` : all
  })
  return { html: out, notes }
}

function inlineCssUrls(css: string, files: Map<string, string>, from: string): string {
  return css.replace(/url\(\s*["']?([^"')]+)["']?\s*\)/gi, (all, u: string) => {
    if (/^(https?:|data:|blob:|#|\/\/)/i.test(u)) return all
    const p = resolveLocal(u, from, (x) => files.has(x))
    return p && extOf(p) === 'svg' ? `url("${svgData(files.get(p)!)}")` : all
  })
}

const stripVer = (v: string) => v.replace(/^[\^~>=<\s]+/, '').split(/\s|\|\|/)[0] || 'latest'

function pickEntryHtml(files: Map<string, string>): string | undefined {
  return ['index.html', 'public/index.html', 'dist/index.html', 'src/index.html'].find((p) => files.has(p)) ?? [...files.keys()].find((p) => p.endsWith('.html'))
}

export async function buildPreview(list: PreviewFile[]): Promise<PreviewResult> {
  const files = new Map(list.map((f) => [f.path, f.content]))
  if (!files.size) return { ok: false, reason: 'empty', message: 'No files yet.' }
  if ([...files.values()].reduce((n, c) => n + c.length, 0) > MAX_TOTAL) return { ok: false, reason: 'too-big', message: 'The project is too big to preview in the browser.' }
  const htmlPath = pickEntryHtml(files)
  let pkg: { dependencies?: Record<string, string>; devDependencies?: Record<string, string> } = {}
  try { if (files.has('package.json')) pkg = JSON.parse(files.get('package.json')!) } catch { /* a broken package.json is reported by the build, not here */ }
  const deps = { ...pkg.devDependencies, ...pkg.dependencies }
  const serverOnly = !htmlPath && ('express' in deps || 'fastify' in deps || 'koa' in deps || 'nestjs' in deps || '@nestjs/core' in deps || files.has('requirements.txt') || files.has('main.py') || files.has('app.py'))
  if (serverOnly) return { ok: false, reason: 'server', message: 'This is a server project: it cannot be shown in the browser. Download it and run it locally.' }
  if (!htmlPath) return { ok: false, reason: 'no-entry', message: 'There is no index.html to show yet.' }
  const html = files.get(htmlPath)!
  const mod = /<script\b[^>]*type\s*=\s*["']module["'][^>]*\bsrc\s*=\s*["']([^"']+)["']/i.exec(html) ?? /<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*type\s*=\s*["']module["']/i.exec(html)
  const entrySpec = mod?.[1]
  const entry = entrySpec && !/^(https?:|\/\/)/i.test(entrySpec) ? resolveLocal(entrySpec, htmlPath, (p) => files.has(p)) : undefined
  if (!entry || !/\.(tsx?|jsx?|mjs)$/.test(entry)) {
    const r = inlineStatic(html, files, htmlPath)
    return { ok: true, kind: 'static', html: r.html, blobs: {}, notes: r.notes }
  }
  try { return await buildModules(files, htmlPath, entry, deps) } catch (e) { return { ok: false, reason: 'error', message: e instanceof Error ? e.message : 'The preview could not be built.' } }
}

async function buildModules(files: Map<string, string>, htmlPath: string, entry: string, deps: Record<string, string>): Promise<PreviewResult> {
  const { transform } = await import('sucrase')
  const notes: string[] = []
  const blobs: Record<string, string> = {}
  const imports: Record<string, string> = {}
  const has = (p: string) => files.has(p)
  const idOf = (p: string) => p.replace(/[^a-z0-9]+/gi, '_')
  const seen = new Set<string>()
  const queue = [entry]
  const reactV = stripVer(deps.react ?? '18.3.1'), domV = stripVer(deps['react-dom'] ?? reactV)
  const tailwind = 'tailwindcss' in deps || [...files.entries()].some(([p, c]) => p.endsWith('.css') && /@tailwind\b/.test(c))
  const pkgUrl = (spec: string): string => {
    const m = /^(@[^/]+\/[^/]+|[^/]+)(\/.*)?$/.exec(spec)
    const name = m?.[1] ?? spec, sub = m?.[2] ?? ''
    const ver = name === 'react' ? reactV : name === 'react-dom' ? domV : stripVer(deps[name] ?? 'latest')
    const q = name === 'react' ? '' : `?deps=react@${reactV}${name === 'react-dom' ? '' : `,react-dom@${domV}`}`
    return `https://esm.sh/${name}@${ver}${sub}${q}`
  }
  const rewrite = (code: string, from: string): string => code
    .replace(/import\.meta\.env/g, "({MODE:'development',DEV:true,PROD:false,BASE_URL:'/',SSR:false})")
    .replace(/(\bfrom\s*|\bimport\s*\(?\s*|\bexport\s+\*\s+from\s*)(["'])([^"']+)\2/g, (all, pre: string, q: string, spec: string) => {
      if (/^(https?:|data:|blob:)/.test(spec)) return all
      if (/^(\.{1,2}\/|\/|@\/)/.test(spec)) {
        const p = resolveLocal(spec, from, has)
        if (!p) { notes.push(`missing import ${spec} in ${from}`); return `${pre}${q}data:text/javascript,export default undefined${q}` }
        if (!seen.has(p)) { seen.add(p); queue.push(p) }
        return `${pre}${q}@p/${p}${q}`
      }
      if (!(spec in imports)) imports[spec] = pkgUrl(spec)
      return all
    })
  const moduleFor = (p: string, src: string): string => {
    const ext = extOf(p)
    if (ext === 'css') {
      const tw = /@tailwind\b|@apply\b/.test(src)
      const text = inlineCssUrls(src, files, p).replace(/@tailwind\s+\w+;?/g, '').replace(/@import\s+["']tailwindcss["'];?/g, '')
      return `const s=document.createElement('style');${tw ? "s.type='text/tailwindcss';" : ''}s.textContent=${JSON.stringify(text)};document.head.appendChild(s);export default undefined;`
    }
    if (ext === 'json') return `export default ${src.trim() || 'null'};`
    if (ext === 'svg') return `export default ${JSON.stringify(svgData(src))};`
    if (!/^(tsx?|jsx?|mjs)$/.test(ext)) return 'export default "";'
    const transforms = (ext === 'tsx' ? ['typescript', 'jsx'] : ext === 'ts' ? ['typescript'] : ['jsx']) as ('typescript' | 'jsx')[]
    try { return transform(src, { transforms, jsxRuntime: 'automatic', production: false, filePath: p }).code } catch (e) { throw new Error(`${p}: ${e instanceof Error ? e.message : 'syntax error'}`) }
  }
  seen.add(entry)
  while (queue.length) {
    const p = queue.shift()!
    const src = files.get(p) ?? ''
    blobs[idOf(p)] = rewrite(moduleFor(p, src), p)
    imports[`@p/${p}`] = `%%BLOB:${idOf(p)}%%`
    if (Object.keys(blobs).length > 400) throw new Error('Too many modules to preview.')
  }
  imports['react/jsx-runtime'] ??= pkgUrl('react/jsx-runtime')
  imports['react/jsx-dev-runtime'] ??= pkgUrl('react/jsx-dev-runtime')
  const MOD = /<script\b[^>]*type\s*=\s*["']module["'][^>]*\bsrc\s*=\s*["'][^"']+["'][^>]*>\s*<\/script>/i
  const r = inlineStatic(html(files, htmlPath).replace(MOD, ''), files, htmlPath) // the module entry is replaced by the compiled one below
  const map = `<script type="importmap">${JSON.stringify({ imports }).replace(/</g, '\\u003c')}</script>`
  const tw = tailwind ? '<script src="https://cdn.tailwindcss.com"></script>' : ''
  let page = r.html
  const boot = `<script type="module">import "@p/${entry}"</script>`
  page = /<\/head>/i.test(page) ? page.replace(/<\/head>/i, `${tw}${map}</head>`) : `${tw}${map}${page}`
  page = /<\/body>/i.test(page) ? page.replace(/<\/body>/i, `${boot}</body>`) : `${page}${boot}`
  return { ok: true, kind: 'modules', html: page, blobs, notes: [...notes, ...r.notes] }
}
const html = (files: Map<string, string>, p: string) => files.get(p) ?? ''
