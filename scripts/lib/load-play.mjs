// Shared by the Codeverse tests: copies the pure (non-React) TypeScript of src/features/play to a temp folder with the types
// stripped, so Node can import it. Same technique as scripts/test-play.mjs. Only erasable TypeScript syntax is allowed in these files
// (no enums, no constructor parameter properties).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import module from 'node:module'

export const root = path.resolve('src/features/play')
export const out = fs.mkdtempSync(path.join(os.tmpdir(), 'forked-codeverse-'))
const DIRS = ['.', 'engine', 'games', 'runtime', 'gameplay', 'mission', 'world', 'progression']

function copy(dir, recursive) {
  const abs = path.join(root, dir)
  if (!fs.existsSync(abs)) return
  for (const e of fs.readdirSync(abs, { withFileTypes: true })) {
    const rel = path.join(dir, e.name)
    if (e.isDirectory()) { if (recursive) copy(rel, true); continue }
    if (!e.name.endsWith('.ts') || e.name.endsWith('.worker.ts') || e.name === 'runner.ts') continue
    const code = module.stripTypeScriptTypes(fs.readFileSync(path.join(root, rel), 'utf8')).replace(/from '(\.[^']+)'/g, "from '$1.mjs'")
    const dest = path.join(out, rel.replace(/\.ts$/, '.mjs'))
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    fs.writeFileSync(dest, code)
  }
}
for (const d of DIRS) copy(d, d !== '.')
export const load = (p) => import(path.join(out, p))
