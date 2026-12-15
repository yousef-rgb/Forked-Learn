// Tests for the pure TypeScript helpers (file types, projects, ZIP, Office, notebooks, data, security).
// Run with:  npm run test:utils   (Node 22+, no extra dependencies: types are stripped on the fly)
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import module from 'node:module'

const src = path.resolve('src/utils')
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'forked-utils-'))
for (const f of fs.readdirSync(src).filter((n) => n.endsWith('.ts'))) {
  const code = module.stripTypeScriptTypes(fs.readFileSync(path.join(src, f), 'utf8')).replace(/from '(\.\/[\w-]+)'/g, "from '$1.mjs'")
  fs.writeFileSync(path.join(out, f.replace(/\.ts$/, '.mjs')), code)
}
const load = (n) => import(path.join(out, `${n}.mjs`))
const [ft, hl, proj, zipm, office, nb, data, sec, ac, bl] = await Promise.all(['fileTypes', 'highlight', 'project', 'zip', 'office', 'notebook', 'dataParse', 'security', 'autoContinue', 'buildLoop'].map(load))

test('file registry: category, viewer and language for the formats the app supports', () => {
  const cases = { 'a.py': ['code', 'code', 'python'], 'a.tsx': ['code', 'code', 'typescript'], 'n.ipynb': ['notebook', 'notebook'], 'd.csv': ['data', 'table'], 'd.jsonl': ['data', 'json'], 'b.xlsx': ['office', 'sheet'], 'p.pptx': ['office', 'slides'], 'w.docx': ['office', 'doc'], 'x.pdf': ['pdf', 'pdf'], 'i.heic': ['image', 'image'], 'a.flac': ['audio', 'audio'], 'v.mov': ['video', 'video'], 'r.sarif': ['security', 'security'], 'c.pcap': ['security', 'security'], 'k.pem': ['security', 'download'], 'q.parquet': ['data', 'download'], 'Dockerfile': ['code', 'code', 'hash'], 'z.zip': ['archive', 'download'], 'README.md': ['document', 'markdown'], 'weird.xyz': ['binary', 'download'] }
  for (const [name, [category, preview, language]] of Object.entries(cases)) {
    const i = ft.describeFile(name); assert.equal(i.category, category, name); assert.equal(i.preview, preview, name); if (language) assert.equal(i.language, language, name)
  }
  assert.equal(ft.describeFile('x.ipynb').mime, 'application/x-ipynb+json'); assert.equal(ft.describeFile('shot.png').text, false)
  assert.ok(ft.SERVER_SIDE_EXT.has('csv') && ft.SERVER_SIDE_EXT.has('mp4') && !ft.SERVER_SIDE_EXT.has('py'))
})

test('highlighter escapes everything and marks tokens', () => {
  const h = hl.highlightCode('print("<img src=x onerror=alert(1)>")  # hi', 'python')
  assert.ok(!h.includes('<img')); assert.match(h, /<span class="tok-k">print<\/span>/); assert.match(h, /tok-s/); assert.match(h, /<span class="tok-c"># hi<\/span>/)
  assert.match(hl.highlightCode('SELECT * FROM t -- c', 'sql'), /tok-k">SELECT/)
  assert.match(hl.highlightCode('<div class="a">x</div>', 'html'), /&lt;\/?<span class="tok-k">div/)
  assert.equal(hl.highlightCode('a < b', 'text'), 'a &lt; b')
  assert.equal(hl.highlightCode('x'.repeat(hl.MAX_HIGHLIGHT_CHARS + 1), 'python').includes('<span'), false)
})

const P = `Here you go.
<forked-project name="Data Analysis" description="CSV report">
<forked-file path="main.py" related="README.md">
import pandas as pd
print(1)
</forked-file>
<forked-file path="data/sales.csv">
a,b
1,2
</forked-file>
<forked-file path="README.md">
# Hello
\`\`\`bash
pip install pandas
\`\`\`
</forked-file>
</forked-project>
Done.`

test('project contract: files, metadata, relations, surrounding text', () => {
  const segs = proj.parseProjectSegments(P)
  assert.deepEqual(segs.map((s) => s.type), ['text', 'project', 'text'])
  const p = segs[1].project
  assert.equal(p.name, 'Data Analysis'); assert.equal(p.key, 'data-analysis'); assert.equal(p.description, 'CSV report'); assert.equal(p.open, false)
  assert.deepEqual(p.files.map((f) => f.path), ['main.py', 'data/sales.csv', 'README.md'])
  const main = p.files[0]; assert.equal(main.language, 'python'); assert.equal(main.content, 'import pandas as pd\nprint(1)\n'); assert.deepEqual(main.related, ['README.md']); assert.equal(main.preview, 'code')
  assert.equal(p.files[1].preview, 'table'); assert.equal(p.files[1].dir, 'data')
  assert.ok(p.files[2].content.includes('```bash'), 'a README keeps its own code fences')
  assert.equal(proj.stripProjects(P).includes('forked-file'), false)
})

test('streaming: half-written projects render as open, the unfinished file is marked partial, a half tag is hidden', () => {
  const cut = P.slice(0, P.indexOf('<forked-file path="data/sales.csv">') + 50)
  const p = proj.parseProjectSegments(cut).find((s) => s.type === 'project').project
  assert.equal(p.open, true); assert.equal(p.files.length, 2); assert.equal(p.files[1].partial, true); assert.equal(p.files[0].partial, undefined)
  for (const early of ['Sure!\n<forked-pro', 'Sure!\n<forked-project name="Da']) {
    const s = proj.parseProjectSegments(early); assert.equal(s.at(-1).type, 'project'); assert.equal(s.at(-1).project.open, true); assert.equal(s[0].text.includes('<forked'), false)
  }
  assert.equal(proj.parseProjectSegments('a < b and <b> tags').length, 1)
})

test('a project wrapped in a code fence is still recognised; fenced file bodies are unwrapped', () => {
  const wrapped = '```xml\n<forked-project name="X"><forked-file path="a.py">\n```python\nprint(1)\n```\n</forked-file></forked-project>\n```'
  const p = proj.parseProjectSegments(wrapped).find((s) => s.type === 'project').project
  assert.equal(p.files[0].content, 'print(1)\n')
})

test('paths can never escape the project folder', () => {
  const bad = ['../etc/passwd', 'a/../../b', '..\\..\\win.ini', 'C:\\Windows\\x.txt', '~/.ssh/id_rsa', '', '   ', 'a/' + 'b'.repeat(120), '...']
  for (const b of bad) assert.equal(proj.sanitizePath(b), null, b)
  assert.equal(proj.sanitizePath('/etc/passwd'), 'etc/passwd')
  assert.equal(proj.sanitizePath('./src//app.py'), 'src/app.py')
  assert.equal(proj.sanitizePath('src\\app.py'), 'src/app.py')
  assert.equal(proj.sanitizePath('we<ird>:n|ame?.txt'), 'we_ird__n_ame_.txt')
  assert.equal(proj.sanitizePath('.gitignore'), '.gitignore')
  assert.equal(proj.sanitizePath('docs/ملف.md'), 'docs/ملف.md')
  const evil = '<forked-project name="e"><forked-file path="../../x.sh">rm</forked-file><forked-file path="ok.txt">hi</forked-file></forked-project>'
  assert.deepEqual(proj.parseProjectSegments(evil)[0].project.files.map((f) => f.path), ['ok.txt'])
})

test('updating a project: same name merges, new files are added, untouched files stay', () => {
  const a = '<forked-project name="App"><forked-file path="a.py">1</forked-file><forked-file path="b.py">2</forked-file></forked-project>'
  const b = '<forked-project name="App"><forked-file path="b.py">22</forked-file><forked-file path="c.py">3</forked-file></forked-project>'
  const map = proj.collectProjects([{ id: 'm1', role: 'ai', text: a }, { id: 'm2', role: 'user', text: 'change b' }, { id: 'm3', role: 'ai', text: b }])
  assert.deepEqual(map.get('m1#0').files.map((f) => f.path), ['a.py', 'b.py'])
  const merged = map.get('m3#0'); assert.deepEqual(merged.files.map((f) => `${f.path}=${f.content.trim()}`), ['a.py=1', 'b.py=22', 'c.py=3'])
})

test('one card per project per message: same-name blocks separated by blank text are grouped', () => {
  const blk = (name, files, close = true) => `<forked-project name="${name}">${files.map(([p, c]) => `<forked-file path="${p}">${c}</forked-file>`).join('')}${close ? '</forked-project>' : ''}`
  const kinds = (t) => proj.groupProjectSegments(proj.parseProjectSegments(t))
  const same = kinds(`${blk('App', [['a.py', '1']])}\n\n  \n${blk('App', [['b.py', '2']])}`)
  assert.equal(same.length, 1); assert.equal(same[0].type, 'project'); assert.equal(same[0].index, 1); assert.deepEqual(same[0].project.files.map((f) => f.path), ['a.py', 'b.py'])
  assert.equal(kinds(`${blk('App', [['a.py', '1']])}\nNow the rest:\n${blk('App', [['b.py', '2']])}`).length, 3, 'text between keeps the blocks apart (text + 2 projects)')
  assert.equal(kinds(`${blk('App', [['a.py', '1']])}\n${blk('Other', [['b.py', '2']])}`).length, 2)
  const live = kinds(`${blk('App', [['a.py', '1']])}\n${blk('App', [['b.py', '2']], false)}`)
  assert.equal(live.length, 1); assert.equal(live[0].project.open, true); assert.equal(live[0].index, 1)
  const cut = '<forked-project name="App"><forked-file path="a.py">1</forked-file><forked-file path="b.py">cut off'
  const m = [{ id: 'm1', role: 'ai', text: `${cut}</forked-project>\n${blk('App', [['b.py', 'full'], ['c.py', '3']])}` }]
  const g = kinds(m[0].text); assert.equal(g.length, 1)
  const merged = proj.collectProjects(m).get(`m1#${g[0].index}`)
  assert.deepEqual(merged.files.map((f) => `${f.path}=${f.content.trim()}`), ['a.py=1', 'b.py=full', 'c.py=3'])
})

test('fallback: several explicitly named code blocks become a project; unnamed snippets do not', () => {
  const t = '```python\n# src/app.py\nprint(1)\n```\n\n```text title=requirements.txt\nflask\n```\n'
  const p = proj.fallbackProject(t); assert.deepEqual(p.files.map((f) => f.path), ['src/app.py', 'requirements.txt']); assert.equal(p.source, 'fallback')
  assert.equal(proj.fallbackProject('```python\nprint(1)\n```\n```js\nx()\n```'), null)
  assert.equal(proj.fallbackProject(P), null)
})

test('file tree: folders first, nested paths', () => {
  const t = proj.buildTree(proj.parseProjectSegments(P)[1].project.files)
  assert.deepEqual(t.map((n) => [n.name, n.dir]), [['data', true], ['main.py', false], ['README.md', false]])
  assert.equal(t[0].children[0].file.path, 'data/sales.csv')
})

test('ZIP export: valid archive, UTF-8 names, round trips, python can open it', async () => {
  const bytes = zipm.createZipBytes([{ path: 'a/b.txt', data: 'hello' }, { path: 'ملف.md', data: '# مرحبا' }, { path: 'bin.dat', data: new Uint8Array([0, 255, 7]) }])
  const m = await zipm.readZipEntries(bytes)
  assert.equal(new TextDecoder().decode(m.get('a/b.txt')), 'hello'); assert.equal(new TextDecoder().decode(m.get('ملف.md')), '# مرحبا'); assert.deepEqual([...m.get('bin.dat')], [0, 255, 7])
  fs.writeFileSync(path.join(out, 'sample.zip'), bytes)
  assert.equal(zipm.crc32(new TextEncoder().encode('123456789')), 0xcbf43926)
})

test('ZIP reader refuses path tricks and oversized entries', async () => {
  const evil = zipm.createZipBytes([{ path: '../evil.txt', data: 'x' }, { path: 'ok.txt', data: 'y' }])
  assert.deepEqual([...(await zipm.readZipEntries(evil)).keys()], ['ok.txt'])
  await assert.rejects(zipm.readZipEntries(zipm.createZipBytes([{ path: 'big', data: new Uint8Array(2000) }]), { maxEntryBytes: 1000 }))
})

test('Office: xlsx / docx / pptx built from AI sources can be read back', async () => {
  const sheets = JSON.stringify({ sheets: [{ name: 'Sales', rows: [['Item', 'Qty', 'Note'], ['Tea', 3, 'a & b'], ['شاي', '4.5', '']] }, { name: 'Sales', rows: [['x']] }] })
  const back = await office.readXlsx(office.buildXlsx(sheets))
  assert.deepEqual(back.map((s) => s.name), ['Sales', 'Sales 2']); assert.deepEqual(back[0].rows, [['Item', 'Qty', 'Note'], ['Tea', '3', 'a & b'], ['شاي', '4.5']])
  assert.equal(office.parseSheetSpec('a,b\n"x,y",2').at(0).rows[1][0], 'x,y')
  const md = '# Report\n\nSome **bold** text and `code`.\n\n- one\n- two\n\n| A | B |\n| - | - |\n| 1 | 2 |\n\n## مرحبا\nنص عربي'
  const text = await office.readDocx(office.buildDocx(md))
  assert.match(text, /^# Report/); assert.match(text, /Some bold text and code\./); assert.match(text, /• one|- one/); assert.match(text, /## مرحبا/)
  const deck = '# Title slide\nSubtitle here\n---\n# Agenda\n- First point\n- Second point\n---\n# مرحبا\n- نقطة'
  assert.equal(office.parseSlides(deck).length, 3)
  const slides = await office.readPptx(office.buildPptx(deck))
  assert.equal(slides.length, 3); assert.equal(slides[1].title, 'Agenda'); assert.deepEqual(slides[1].bullets, ['First point', 'Second point']); assert.equal(slides[2].title, 'مرحبا')
  assert.deepEqual([...office.exportBytes('notes.md', 'hi')], [...new TextEncoder().encode('hi')])
  fs.writeFileSync(path.join(out, 't.xlsx'), office.buildXlsx(sheets)); fs.writeFileSync(path.join(out, 't.docx'), office.buildDocx(md)); fs.writeFileSync(path.join(out, 't.pptx'), office.buildPptx(deck))
})

test('notebook: cells, outputs, tables, images, errors; editing a cell keeps outputs', () => {
  const raw = JSON.stringify({ nbformat: 4, nbformat_minor: 5, metadata: { kernelspec: { display_name: 'Python 3', language: 'python' } }, cells: [
    { cell_type: 'markdown', source: ['# Title\n', 'text'] },
    { cell_type: 'code', execution_count: 3, source: ['import pandas as pd\n', 'df.head()'], outputs: [
      { output_type: 'stream', name: 'stdout', text: ['hello\n'] },
      { output_type: 'execute_result', data: { 'text/html': '<table><tr><th>a</th><th>b</th></tr><tr><td>1</td><td>2 &amp; 3</td></tr></table>', 'text/plain': 'x' } },
      { output_type: 'display_data', data: { 'image/png': 'iVBORw0KGgo=' } },
      { output_type: 'display_data', data: { 'image/png': '<script>alert(1)</script>' } },
      { output_type: 'error', ename: 'ValueError', evalue: 'bad', traceback: ['\u001b[31mTraceback\u001b[0m'] },
    ] }] })
  const n = nb.parseNotebook(raw)
  assert.equal(n.kernel, 'Python 3'); assert.equal(n.cells.length, 2); assert.equal(n.cells[1].executionCount, 3); assert.equal(n.cells[0].source, '# Title\ntext')
  assert.deepEqual(n.cells[1].outputs.map((o) => o.kind), ['text', 'table', 'image', 'error'])
  assert.deepEqual(n.cells[1].outputs[1].rows, [['1', '2 & 3']]); assert.match(n.cells[1].outputs[2].src, /^data:image\/png;base64,/); assert.equal(n.cells[1].outputs[3].text, 'Traceback')
  const edited = JSON.parse(nb.setCellSource(raw, 1, 'x = 1\nx'))
  assert.deepEqual(edited.cells[1].source, ['x = 1\n', 'x']); assert.equal(edited.cells[1].outputs.length, 5)
  assert.match(nb.parseNotebook('not json').error, /not valid JSON/); assert.match(nb.parseNotebook('{"a":1}').error, /No cells/)
})

test('tables: quoted CSV, delimiter detection, stats, filter and sort', () => {
  const rows = data.parseDelimited('id;name;score\n1;"Ann; B";90.5\n2;Bob;70\n3;Cy;\n', ';')
  assert.equal(data.detectDelimiter('a;b;c\n1;2;3'), ';'); assert.deepEqual(rows[1], ['1', 'Ann; B', '90.5'])
  const stats = data.columnStats(rows[0], rows.slice(1)); assert.equal(stats[2].kind, 'number'); assert.equal(stats[2].max, 90.5); assert.equal(stats[2].empty, 1); assert.equal(stats[1].kind, 'text')
  assert.equal(data.filterRows(rows.slice(1), 'bob').length, 1); assert.deepEqual(data.sortRows(rows.slice(1), 2, 'desc').map((r) => r[0]), ['1', '2', '3'])
  const j = data.parseJsonLines('{"a":1}\nbad\n{"a":2}\n'); assert.equal(j.rows.length, 2); assert.equal(j.bad, 1); assert.equal(j.total, 3)
})

test('security viewers: SARIF, HAR (no secrets), Nmap, Nessus, PCAP, logs', () => {
  const s = sec.parseSarif(JSON.stringify({ runs: [{ tool: { driver: { name: 'CodeQL' } }, results: [{ ruleId: 'r1', level: 'error', message: { text: 'bad' }, locations: [{ physicalLocation: { artifactLocation: { uri: 'a.js' }, region: { startLine: 4 } } }] }] }] }))
  assert.equal(s.tool, 'CodeQL'); assert.equal(s.counts.error, 1); assert.equal(s.findings[0].where, 'a.js:4'); assert.equal(sec.parseSarif('{}'), null)
  const har = sec.parseHar(JSON.stringify({ log: { entries: [{ time: 5, request: { method: 'GET', url: 'https://a.com/x?token=SECRET', headers: [{ name: 'Authorization', value: 'SECRET' }] }, response: { status: 500 } }] } }))
  assert.equal(JSON.stringify(har).includes('SECRET'), false); assert.equal(har.failed.length, 1); assert.equal(har.hosts[0][0], 'a.com')
  const hosts = sec.parseNmap('<nmaprun><host><status state="up"/><address addr="10.0.0.1"/><ports><port protocol="tcp" portid="80"><state state="open"/><service name="http" product="nginx"/></port></ports></host></nmaprun>')
  assert.deepEqual(hosts[0].ports, [{ port: '80/tcp', service: 'http nginx' }])
  assert.equal(sec.parseNmap('Nmap scan report for 1.2.3.4\n22/tcp open  ssh\n')[0].ports[0].port, '22/tcp')
  const ne = sec.parseNessus('<NessusClientData_v2><ReportHost name="h1"><ReportItem severity="3" pluginID="9" pluginName="Bug"/></ReportHost></NessusClientData_v2>'); assert.equal(ne.issues[0].severity, 'high')
  const hdr = Buffer.alloc(24); hdr.writeUInt32LE(0xa1b2c3d4, 0); hdr.writeUInt32LE(1, 20)
  const pk = Buffer.alloc(16 + 54); pk.writeUInt32LE(54, 8); pk.writeUInt32LE(54, 12); pk.writeUInt16BE(0x0800, 16 + 12); pk[16 + 14 + 9] = 6; Buffer.from([1, 1, 1, 1]).copy(pk, 16 + 26); Buffer.from([2, 2, 2, 2]).copy(pk, 16 + 30)
  const pc = sec.parsePcap(new Uint8Array(Buffer.concat([hdr, pk]))); assert.equal(pc.packets, 1); assert.deepEqual(pc.protocols, [['TCP', 1]]); assert.equal(sec.parsePcap(new Uint8Array(30)), null)
  const log = sec.parseLog('2024 INFO ok\n2024 ERROR boom\nplain\nWARNING x'); assert.deepEqual(log.levels, { INFO: 1, ERROR: 1, OTHER: 1, WARN: 1 })
})

console.log(`generated files for external validation in ${out}`)
fs.writeFileSync(path.join(os.tmpdir(), 'forked-utils-last-dir.txt'), out)

/* ───────────── project plan (`files` attribute) and per-file status ───────────── */
const proj1 = (text) => proj.parseProjectSegments(text).find((s) => s.type === 'project').project
const blk = (attrs, body = '') => `<forked-project name="Plan" ${attrs}>${body}</forked-project>`
const fileTag = (p, c = 'x') => `<forked-file path="${p}">\n${c}\n</forked-file>`

test('plan parsing: comma-separated list, order kept, paths sanitised, duplicates and invalid paths dropped', () => {
  assert.deepEqual(proj1(blk('files="a.py,b/c.js,styles.css"')).plan, ['a.py', 'b/c.js', 'styles.css'])
  assert.deepEqual(proj1(blk('files=" ./src//app.py , a\\\\b.txt ,src/app.py,, ,../evil,/etc/passwd,C:/x.txt,~/y,we&lt;ird&gt;.txt"')).plan, ['src/app.py', 'a/b.txt', 'etc/passwd', 'we_ird_.txt'])
  assert.deepEqual(proj1(blk('files="README.md" ')).plan, ['README.md'])
  assert.deepEqual(proj1(blk("files='a.py,b.py'")).plan, ['a.py', 'b.py'])
  for (const none of ['', 'files=""', 'files=" , ,"', 'files="../x,..,/"']) assert.deepEqual(proj1(blk(none)).plan, [], none)
  assert.deepEqual(proj1('<forked-project name="Old" description="d"></forked-project>').plan, [])
  assert.deepEqual(proj.fallbackProject('```python\n# file: a/x.py\nprint(1)\n```\n```js\n// file: b.js\nx()\n```').plan, [])
  const many = Array.from({ length: proj.PROJECT_LIMITS.files + 25 }, (_, i) => `f${i}.txt`)
  const p = proj1(blk(`files="${['bad/../x', ...many, 'f0.txt'].join(',')}"`))
  assert.equal(p.plan.length, proj.PROJECT_LIMITS.files); assert.equal(p.plan[0], 'f0.txt'); assert.equal(p.plan.at(-1), `f${proj.PROJECT_LIMITS.files - 1}.txt`)
})

test('plan parsing: a plan is available before any file, and a half-arrived opening tag has no plan yet', () => {
  const early = proj1('Sure\n<forked-project name="Plan" description="d" files="a.py,b.py">\n')
  assert.deepEqual(early.plan, ['a.py', 'b.py']); assert.equal(early.open, true); assert.equal(early.files.length, 0)
  const half = proj.parseProjectSegments('Sure\n<forked-project name="Plan" files="a.py,b.').at(-1).project
  assert.deepEqual(half.plan, []); assert.equal(half.open, true)
})

test('plan merging: first plan order kept, new paths appended, no duplicates; works in groups and across messages', () => {
  const a = proj1(blk('files="a.py,b.py,c.py"', fileTag('a.py', '1')))
  const b = proj1(blk('files="c.py,d.py,a.py,e.py"', fileTag('b.py', '2') + fileTag('a.py', 'new')))
  const m = proj.mergeProject(a, b)
  assert.deepEqual(m.plan, ['a.py', 'b.py', 'c.py', 'd.py', 'e.py'])
  assert.deepEqual(m.files.map((f) => f.path), ['a.py', 'b.py']); assert.equal(m.files[0].content, 'new\n', 'later file version still wins')
  assert.deepEqual(proj.mergeProject(undefined, a).plan, ['a.py', 'b.py', 'c.py'])
  assert.deepEqual(proj.mergeProject(a, proj1(blk(''))).plan, ['a.py', 'b.py', 'c.py'], 'a later block without a plan keeps the plan')
  assert.deepEqual(proj.mergeProject(proj1(blk('')), a).plan, ['a.py', 'b.py', 'c.py'], 'a plan arriving in a later block is used')
  const many = (from) => proj1(blk(`files="${Array.from({ length: 80 }, (_, i) => `g${from + i}.txt`).join(',')}"`))
  assert.equal(proj.mergeProject(many(0), many(60)).plan.length, proj.PROJECT_LIMITS.files)
  const text = `${blk('files="a.py,b.py"', fileTag('a.py'))}\n\n${blk('files="b.py,c.py"', fileTag('b.py'))}`
  const g = proj.groupProjectSegments(proj.parseProjectSegments(text)).filter((s) => s.type === 'project')
  assert.equal(g.length, 1); assert.deepEqual(g[0].project.plan, ['a.py', 'b.py', 'c.py']); assert.deepEqual(g[0].project.files.map((f) => f.path), ['a.py', 'b.py'])
  const map = proj.collectProjects([{ id: 'm1', role: 'ai', text: blk('files="a.py,b.py"', fileTag('a.py')) }, { id: 'm2', role: 'user', text: 'go on' }, { id: 'm3', role: 'ai', text: blk('files="b.py,z.py"', fileTag('b.py')) }])
  assert.deepEqual(map.get('m1#0').plan, ['a.py', 'b.py']); assert.deepEqual(map.get('m3#0').plan, ['a.py', 'b.py', 'z.py'])
})

test('file statuses: done / writing / planned / cut, live and finished', () => {
  const st = (p, live) => Object.fromEntries(proj.fileStatuses(p, live).map((e) => [e.path, e.status]))
  // live: a.py complete, b.py still streaming, c.py not started
  const live = proj1(`<forked-project name="S" files="a.py,b.py,c.py">${fileTag('a.py')}<forked-file path="b.py">\npartial`)
  assert.equal(live.open, true)
  assert.deepEqual(st(live, true), { 'a.py': 'done', 'b.py': 'writing', 'c.py': 'planned' })
  assert.deepEqual(proj.fileStatuses(live, true).map((e) => e.path), ['a.py', 'b.py', 'c.py'])
  assert.equal(live.files[1].partial, true); assert.equal(live.files[0].unclosed, undefined, 'complete files carry no unclosed flag')
  // the answer stopped there: the unfinished file is cut, the unstarted one stays planned, the finished one stays done
  assert.deepEqual(st(live, false), { 'a.py': 'done', 'b.py': 'cut', 'c.py': 'planned' })
  // block closed by the server while a file was open, and a file that was never closed before the next one began
  const closedOpen = proj1(`<forked-project name="S" files="a.py,b.py">${fileTag('a.py')}<forked-file path="b.py">\nhalf</forked-project>`)
  assert.equal(closedOpen.open, false); assert.deepEqual(st(closedOpen, false), { 'a.py': 'done', 'b.py': 'cut' })
  const skipped = proj1(`<forked-project name="S" files="a.py,b.py">${'<forked-file path="a.py">\nx\n'}${fileTag('b.py')}</forked-project>`)
  assert.deepEqual(st(skipped, false), { 'a.py': 'cut', 'b.py': 'done' }); assert.deepEqual(st(skipped, true), { 'a.py': 'writing', 'b.py': 'done' })
  // a live incomplete file is never cut
  for (const e of proj.fileStatuses(live, true)) assert.notEqual(e.status, 'cut')
  // fully generated project
  const full = proj1(`<forked-project name="S" files="a.py,b.py">${fileTag('a.py')}${fileTag('b.py')}</forked-project>`)
  assert.deepEqual(st(full, false), { 'a.py': 'done', 'b.py': 'done' })
  // a continuation block rewrites the cut file: the later complete version wins
  const fixed = proj.mergeProject(live, proj1(`<forked-project name="S">${fileTag('b.py', 'full')}</forked-project>`))
  assert.deepEqual(st(fixed, false), { 'a.py': 'done', 'b.py': 'done', 'c.py': 'planned' })
  // generated files that were not planned follow the planned ones
  const extra = proj1(`<forked-project name="S" files="a.py">${fileTag('z.py')}${fileTag('a.py')}</forked-project>`)
  assert.deepEqual(proj.fileStatuses(extra, false), [{ path: 'a.py', status: 'done' }, { path: 'z.py', status: 'done' }])
  // pure: same input, same output, input untouched
  const before = JSON.stringify(live); assert.deepEqual(proj.fileStatuses(live, true), proj.fileStatuses(live, true)); assert.equal(JSON.stringify(live), before)
})

test('file statuses: projects without a plan behave as before', () => {
  const none = proj.parseProjectSegments(P)[1].project
  assert.deepEqual(none.plan, [])
  assert.deepEqual(proj.fileStatuses(none, false), none.files.map((f) => ({ path: f.path, status: 'done' })))
  const cut = P.slice(0, P.indexOf('<forked-file path="data/sales.csv">') + 50)
  const open = proj1(cut)
  assert.deepEqual(proj.fileStatuses(open, true).map((e) => e.status), ['done', 'writing'])
  assert.deepEqual(proj.fileStatuses(open, false).map((e) => e.status), ['done', 'cut'])
  const fb = proj.fallbackProject('```python\n# file: a/x.py\nprint(1)\n```\n```js\n// file: b.js\nx()\n```\n```css\n/* file: c.css */\na{}\n```')
  assert.deepEqual(proj.fileStatuses(fb, false).map((e) => e.status), ['done', 'done', 'done'])
  assert.deepEqual(proj.fileStatuses({ files: [] }, false), [])
})

test('regression: ghost files never enter the generated files, the tree or the ZIP', async () => {
  const p = proj1(blk('files="main.py,docs/guide.md,docs/deep/x.md,src/"', fileTag('main.py') + fileTag('docs/real.md')))
  const ghosts = proj.fileStatuses(p, false).filter((e) => e.status === 'planned').map((e) => e.path)
  assert.deepEqual(ghosts, ['docs/guide.md', 'docs/deep/x.md', 'src'])
  assert.deepEqual(p.files.map((f) => f.path), ['main.py', 'docs/real.md'], 'generated files are untouched')
  const tree = proj.buildPlanTree(p.files, ghosts)
  const flat = []; const walk = (ns) => ns.forEach((n) => { flat.push(n); walk(n.children) }); walk(tree)
  const ghostNodes = flat.filter((n) => n.ghost).map((n) => n.path).sort()
  assert.deepEqual(ghostNodes, ['docs/deep/x.md', 'docs/guide.md', 'src'])
  assert.ok(flat.filter((n) => n.ghost).every((n) => !n.file && !n.dir), 'a ghost has no file and is not a folder')
  assert.ok(flat.filter((n) => n.file).every((n) => p.files.includes(n.file)), 'every file node is a real generated file')
  assert.deepEqual(tree.map((n) => [n.name, n.dir]), [['docs', true], ['main.py', false], ['src', false]])
  assert.deepEqual(tree[0].children.map((n) => n.name), ['deep', 'guide.md', 'real.md'])
  // buildTree itself is unchanged and a ghost can never hide a real file at the same path
  assert.deepEqual(proj.buildTree(p.files).map((n) => n.name), ['docs', 'main.py'])
  const same = proj.buildPlanTree(p.files, ['main.py', 'docs'])
  assert.equal(same.find((n) => n.name === 'main.py').file, p.files[0]); assert.equal(same.filter((n) => n.name === 'main.py').length, 1)
  assert.doesNotThrow(() => proj.buildPlanTree([], ['a/b/c.txt', 'a', '', 'a/b/c.txt']))
  assert.deepEqual(proj.buildPlanTree([], []), [])
  // the ZIP is built from generated files only
  const zip = await zipm.readZipEntries(zipm.createZipBytes(p.files.map((f) => ({ path: `plan/${f.path}`, data: f.content }))))
  assert.deepEqual([...zip.keys()].sort(), ['plan/docs/real.md', 'plan/main.py'])
})


/* ───────────── auto-continue: events, missing files, decisions, stalls, back-off, rate window ───────────── */
const ev = (o = {}) => ({ type: 'project_status', status: 'incomplete', missing: [], reason: 'time', round: 1, retryAfterMs: 0, ...o })

test('forked event: well-formed project_status is parsed and sanitised; every other shape is ignored', () => {
  const e = ac.parseForkedEvent(ev({ missing: ['a.py', 'src/b.py', '../evil', 'a.py', 42, '', 'c\\d.txt'], reason: 'tokens', round: 3.9, retryAfterMs: 2500 }))
  assert.deepEqual(e, { status: 'incomplete', missing: ['a.py', 'src/b.py', 'c/d.txt'], reason: 'tokens', round: 3, retryAfterMs: 2500 })
  assert.equal(ac.parseForkedEvent(ev({ reason: 'martian' })).reason, 'unknown')
  assert.equal(ac.parseForkedEvent(ev({ retryAfterMs: 9e9 })).retryAfterMs, ac.BUILD_LIMITS.maxRetryAfterMs)
  assert.equal(ac.parseForkedEvent(ev({ retryAfterMs: -5 })).retryAfterMs, 0)
  assert.equal(ac.parseForkedEvent({ type: 'project_status', status: 'complete' }).missing.length, 0)
  for (const bad of [null, undefined, 'x', 7, [], {}, { type: 'progress' }, ev({ status: 'weird' }), ev({ type: 'other' }), { status: 'complete' }]) assert.equal(ac.parseForkedEvent(bad), null)
  assert.equal(ac.parseForkedEvent(ev({ missing: Array.from({ length: 300 }, (_, i) => `f${i}.txt`) })).missing.length, 100)
})

test('missing files: planned and cut are missing; done and writing are not; server-only paths count once', () => {
  const live = proj1(`<forked-project name="S" files="a.py,b.py,c.py,d.py">${fileTag('a.py')}<forked-file path="b.py">\npartial`)
  assert.deepEqual(ac.missingFiles(live, null, false), ['b.py', 'c.py', 'd.py'], 'b.py is cut once nothing is live')
  assert.deepEqual(ac.missingFiles(live, null, true), ['c.py', 'd.py'], 'while live, the file being written is not missing')
  assert.deepEqual(ac.missingFiles(live, ev({ missing: ['z.py', 'c.py', 'a.py'] }), false), ['b.py', 'c.py', 'd.py', 'z.py'], 'z.py is only known to the server; a.py is done')
  const s = ac.summarizeProject(live, false, ['z.py'])
  assert.deepEqual([s.total, s.done, s.writing, s.planned, s.cut, s.missing.length], [5, 1, 0, 2 + 1, 1, 4])
  assert.deepEqual(ac.missingFiles(proj.parseProjectSegments(P)[1].project), [], 'no plan: nothing is known to be missing')
  assert.deepEqual([...ac.doneFiles(live)], ['a.py'])
  assert.equal(ac.newDoneCount(new Set(['a.py']), new Set(['a.py', 'b.py', 'c.py'])), 2)
  assert.equal(ac.newDoneCount(new Set(['a.py']), new Set(['a.py'])), 0)
})

test('decisions: the server wins when it speaks, the plan diff decides without it, stall and round limit stop the loop', () => {
  const d = (o) => ac.decideNext({ round: 1, stalls: 0, missing: ['a'], ...o })
  assert.deepEqual(d({ event: ev() }), { kind: 'continue', waitMs: 800 })
  assert.deepEqual(d({ event: ev({ retryAfterMs: 5000 }) }), { kind: 'continue', waitMs: 5000 })
  assert.deepEqual(d({ event: ev({ retryAfterMs: 100 }) }), { kind: 'continue', waitMs: 800 }, 'never shorter than 800 ms')
  assert.deepEqual(d({ event: null }), { kind: 'continue', waitMs: 800 }, 'older backend: files missing → continue')
  assert.deepEqual(d({ event: null, missing: [] }), { kind: 'complete' })
  assert.deepEqual(d({ event: ev({ status: 'complete' }) }), { kind: 'complete' }, 'complete from the server stops, even with a plan diff')
  assert.deepEqual(d({ event: ev({ status: 'failed', reason: 'providers' }) }), { kind: 'failed', reason: 'providers' })
  assert.equal(d({ event: ev(), missing: [] }).kind, 'continue', 'incomplete from the server continues even if the diff shows nothing')
  assert.deepEqual(d({ stalls: 1 }), { kind: 'continue', waitMs: 800 })
  assert.deepEqual(d({ stalls: 2 }), { kind: 'stalled', reason: 'stall' })
  assert.deepEqual(d({ stalls: 2, event: ev({ reason: 'providers' }) }), { kind: 'stalled', reason: 'providers' })
  assert.deepEqual(d({ round: 7 }), { kind: 'continue', waitMs: 800 })
  assert.deepEqual(d({ round: 8 }), { kind: 'limit' })
  assert.deepEqual(d({ round: 3, maxRounds: 3 }), { kind: 'limit' })
  assert.equal(d({ round: 8, missing: [], event: null }).kind, 'complete', 'finished beats the limit')
  assert.deepEqual([ac.nextStalls(0, 0), ac.nextStalls(1, 0), ac.nextStalls(2, 3), ac.nextStalls(1, 1)], [1, 2, 0, 0])
  assert.equal(ac.waitBeforeRound(undefined), 800); assert.equal(ac.waitBeforeRound(ev({ retryAfterMs: 1200 })), 1200)
})

test('only tagged projects with files missing start a loop', () => {
  const full = (files, plan) => `Hi\n<forked-project name="X" files="${plan.join(',')}">${files.map((f) => fileTag(f)).join('')}</forked-project>`
  assert.equal(ac.shouldStartBuild('just an answer'), false)
  assert.equal(ac.shouldStartBuild('```python\n# file: a.py\nx\n```\n```js\n// file: b.js\ny\n```'), false, 'fallback projects have no plan')
  assert.equal(ac.shouldStartBuild(full(['a.py'], ['a.py', 'b.py'])), true, 'plan shows b.py missing (older backend)')
  assert.equal(ac.shouldStartBuild(full(['a.py', 'b.py'], ['a.py', 'b.py'])), false)
  assert.equal(ac.shouldStartBuild(full(['a.py'], ['a.py', 'b.py']), ev({ status: 'complete' })), false)
  assert.equal(ac.shouldStartBuild(full(['a.py', 'b.py'], ['a.py', 'b.py']), ev()), true, 'the server says incomplete')
  assert.equal(ac.shouldStartBuild(full(['a.py'], ['a.py', 'b.py']), ev({ status: 'failed' })), false)
  assert.equal(ac.shouldStartBuild('<forked-project name="X" files="a.py,b.py"><forked-file path="a.py">\nhalf'), true, 'a dropped connection mid-file')
})

test('retries: only network / timeout / 429 / 5xx are retried, back-off doubles and is capped', () => {
  for (const c of ['network', 'timeout', 'server', 'rate']) assert.equal(ac.isRetryable(c), true, c)
  for (const c of ['auth', 'invalid', 'config', 'aborted', '']) assert.equal(ac.isRetryable(c), false, c)
  assert.deepEqual([1, 2, 3, 4].map((n) => ac.backoffMs(n, 'network')), [1500, 3000, 6000, 12000])
  assert.deepEqual([1, 2, 3].map((n) => ac.backoffMs(n, 'rate')), [4000, 8000, 16000])
  assert.equal(ac.backoffMs(20, 'server'), 30000)
  assert.equal(ac.backoffMs(1, 'network', () => 0), 1200); assert.equal(ac.backoffMs(1, 'network', () => 1), 1800)
  assert.equal(ac.backoffMs(0, 'network'), 1500, 'attempt numbers start at 1')
})

test('rate window: 30 per minute, headroom for the user, slots free up as the window slides', () => {
  let t = 1_000_000
  const lim = ac.createRateLimiter(30, 60_000, () => t)
  assert.equal(lim.waitMs(), 0)
  for (let i = 0; i < 28; i++) { lim.note(); t += 100 }
  assert.equal(lim.count(), 28); assert.equal(lim.waitMs(2), 60_000 - 2700 - 0 + 0 - 100 * 0 - (t - 1_000_000 - 2700) + 0 - 0 === lim.waitMs(2) ? lim.waitMs(2) : -1, 'sanity')
  assert.equal(lim.waitMs(0), 0, '28 of 30 used: a user message still fits')
  assert.ok(lim.waitMs(2) > 0, 'the loop (2 slots kept free) has to wait')
  assert.equal(lim.waitMs(2), 1_000_000 + 60_000 - t + 0, 'it waits until the oldest request leaves the window')
  t += 60_000
  assert.equal(lim.waitMs(2), 0); assert.equal(lim.count(), 0)
  const g = ac.createLoopGuard()
  const r1 = g.acquire('conv-1'); assert.equal(typeof r1, 'function'); assert.equal(g.acquire('conv-1'), null, 'never two loops for one conversation')
  const r2 = g.acquire('conv-2'); assert.equal(g.size(), 2)
  r1(); r1(); assert.equal(g.has('conv-1'), false); assert.equal(g.size(), 1); assert.equal(typeof g.acquire('conv-1'), 'function'); r2()
})

test('reason texts are calm sentences, never provider or status wording', () => {
  for (const r of ['time', 'calls', 'tokens', 'providers', 'size', 'stall', 'network', 'rate', 'auth', 'server']) {
    const m = ac.reasonMessage(r); assert.ok(m.length > 10, r); assert.doesNotMatch(m, /\b(openai|gemini|groq|cloudflare|[45]\d\d)\b|status|exception/i, r)
  }
  assert.equal(ac.reasonMessage('none'), ''); assert.equal(ac.reasonMessage(undefined), '')
  const c = ac.continueMessage('My App', ['a.py', 'b.py']); assert.match(c, /^Continue the project "My App"/); assert.match(c, /Missing files: a\.py, b\.py\./)
  assert.match(ac.continueMessage('X', Array.from({ length: 50 }, (_, i) => `f${i}`)), /\(\+10 more\)/)
  assert.doesNotMatch(ac.continueMessage('X', []), /Missing files/)
})

/* ───────────── merging rounds into one message ───────────── */
const round = (name, files, { plan, close = true, tail = '', head = '' } = {}) =>
  `${head}<forked-project name="${name}"${plan ? ` files="${plan.join(',')}"` : ''}>${files.map(([p, c]) => `<forked-file path="${p}">\n${c ?? 'x'}\n</forked-file>`).join('')}${close ? '</forked-project>' : ''}${tail}`
const groupedProjects = (text) => proj.groupProjectSegments(proj.parseProjectSegments(text)).filter((x) => x.type === 'project')

test('composeRounds: one card, a stable name, no duplicate files, remarks of earlier rounds dropped, the final report kept', () => {
  const r1 = round('Todo App', [['a.py'], ['b.py']], { plan: ['a.py', 'b.py', 'c.py', 'd.py'], head: 'Intro text.\n', tail: '\nTime is up, say continue.' })
  const r2 = round('todo-app (v2)', [['c.py'], ['b.py', 'fixed']], { head: 'Continuing…\n', tail: '\nStill going.' })
  const r3 = round('Totally Different', [['d.py']], { tail: '\n\nDone! 4 files.' })
  const text = ac.composeRounds([r1, r2, r3], 'Todo App', { final: true, seal: true })
  assert.match(text, /^Intro text\./); assert.match(text, /Done! 4 files\.\s*$/)
  assert.doesNotMatch(text, /say continue|Still going|Continuing…/)
  const g = groupedProjects(text); assert.equal(g.length, 1, 'ONE card'); assert.equal(g[0].project.name, 'Todo App'); assert.deepEqual(g[0].project.plan, ['a.py', 'b.py', 'c.py', 'd.py'])
  assert.deepEqual(g[0].project.files.map((f) => f.path), ['a.py', 'b.py', 'c.py', 'd.py']); assert.equal(g[0].project.files[1].content, 'fixed\n', 'the later version of a file wins')
  assert.equal((text.match(/<forked-project\b/g) ?? []).length, 3); assert.equal(proj.stripProjects(text).includes('Intro text.'), true)
  // a name can be forced even when a later block has no name at all
  assert.equal(groupedProjects(ac.composeRounds([r1, '<forked-project><forked-file path="z.py">\nz\n</forked-file></forked-project>'], 'Todo App', { final: true }))[0].project.name, 'Todo App')
  assert.equal(ac.composeRounds([r1], 'Todo App', { final: true }), r1, 'one final round comes back exactly as the server sent it')
  assert.deepEqual(ac.mergedProjectOf(text, 'Todo App').files.map((f) => f.path), ['a.py', 'b.py', 'c.py', 'd.py'])
  assert.equal(ac.projectNameOf(r1), 'Todo App'); assert.equal(ac.projectNameOf('no project'), null)
  assert.equal(ac.composeRounds([], null, { final: true }), '')
  const odd = 'A &quot;q&quot; &amp; &lt;x&gt;'
  const tricky = ac.composeRounds([`<forked-project name="${odd}" files="a,b"><forked-file path="a">\n1\n</forked-file></forked-project>`, round('B', [['b']])], 'A "q" & <x>', { final: true })
  assert.equal(groupedProjects(tricky)[0].project.name, 'A "q" & <x>', 'special characters in the name survive')
})

test('composeRounds: an unfinished round is closed, so it can never swallow the next round; its cut file is rewritten later', () => {
  const r1 = '<forked-project name="App" files="a.py,b.py,c.py">\n<forked-file path="a.py">\n1\n</forked-file>\n<forked-file path="b.py">\nhalf wri<forked-fil'
  const r2 = round('App', [['b.py', 'full'], ['c.py']])
  const mid = ac.composeRounds([r1], 'App', { final: false })
  assert.match(mid, /<\/forked-project>\s*$/); assert.equal(mid.includes('<forked-fil\n') || mid.endsWith('<forked-fil'), false, 'the half tag is dropped')
  const g1 = groupedProjects(mid)[0].project; assert.equal(g1.open, false)
  assert.deepEqual(Object.fromEntries(proj.fileStatuses(g1, false).map((e) => [e.path, e.status])), { 'a.py': 'done', 'b.py': 'cut', 'c.py': 'planned' })
  const both = ac.composeRounds([r1, r2], 'App', { final: true, seal: true })
  const p = ac.mergedProjectOf(both, 'App')
  assert.deepEqual(proj.fileStatuses(p, false), [{ path: 'a.py', status: 'done' }, { path: 'b.py', status: 'done' }, { path: 'c.py', status: 'done' }])
  assert.equal(p.files.find((f) => f.path === 'b.py').content, 'full\n'); assert.equal(p.files.length, 3)
  assert.equal(ac.composeRounds([r1], 'App', { final: true, seal: true }).endsWith('</forked-project>'), true)
  assert.equal(ac.sealOpenProject(r2), r2, 'a closed project is not touched')
})

test('live display: committed rounds + the blocks of the round that is arriving, under the same name', () => {
  const base = ac.composeRounds([round('App', [['a.py']], { plan: ['a.py', 'b.py', 'c.py'], head: 'Hi\n', tail: '\nnotice' })], 'App', { final: false })
  assert.doesNotMatch(base, /notice/)
  assert.equal(ac.appendLiveRound(base, 'Continuing… ', 'App'), base, 'prose before the first block is not shown')
  assert.equal(ac.appendLiveRound(base, '<forked-pro', 'App'), base)
  const half = ac.appendLiveRound(base, '<forked-project name="x"><forked-file path="b.py">\nabc\n</forked-file><f', 'App')
  assert.equal(groupedProjects(half).length, 1, 'a chunk ending on "<f" never shows a second card'); assert.equal(half.endsWith('<f'), false)
  const live = ac.appendLiveRound(base, 'Sure\n<forked-project name="whatever" files="x">\n<forked-file path="b.py">\npart', 'App')
  const g = groupedProjects(live); assert.equal(g.length, 1); assert.equal(g[0].project.name, 'App'); assert.equal(g[0].project.open, true)
  assert.deepEqual(proj.fileStatuses(g[0].project, true).map((e) => e.status), ['done', 'writing', 'planned', 'planned'], 'a, b (writing), c and the extra x')
  assert.equal(ac.appendLiveRound('', '<forked-project name="Q"></forked-project>', null), '<forked-project name="Q"></forked-project>')
})

test('saving: a long project is cut back to its last complete file and closed, never mid-file', () => {
  const files = Array.from({ length: 10 }, (_, i) => [`f${i}.txt`, 'y'.repeat(100)])
  const text = `Intro\n${round('Big', files, { plan: files.map((f) => f[0]) })}\nReport text`
  const fit = ac.fitProjectBody(text, 600)
  assert.ok(fit.length <= 600); assert.match(fit, /<\/forked-project>$/)
  const p = proj.parseProjectSegments(fit).find((x) => x.type === 'project').project
  assert.equal(p.open, false); assert.ok(p.files.length >= 2 && p.files.length < 10); assert.ok(p.files.every((f) => !f.unclosed), 'no cut file is kept')
  assert.deepEqual(proj.fileStatuses(p, false).filter((e) => e.status === 'planned').length, 10 - p.files.length, 'the rest shows as planned: "continue" can write it')
  assert.equal(ac.fitProjectBody(text, 10_000), text); assert.equal(ac.fitProjectBody('x'.repeat(50), 20).length, 20)
})

/* ───────────── the loop engine against a mocked backend ───────────── */
function mockBackend(total, perRound, { events = true, drift = false, failures = [], dropEvery = 0 } = {}) {
  const plan = Array.from({ length: total }, (_, i) => `src/file${String(i + 1).padStart(2, '0')}.js`)
  let written = 0, calls = 0
  const body = (n, first) => {
    const slice = plan.slice(written, written + n); written += slice.length
    const name = first ? 'Big App' : drift ? ['big app', 'Big App 2', 'The Big App'][calls % 3] : 'Big App'
    return round(name, slice.map((p) => [p, `// ${p}`]), { plan: first ? plan : undefined })
  }
  const status = (rn) => ({ forked: ev({ status: written >= total ? 'complete' : 'incomplete', missing: plan.slice(written), round: rn, reason: written >= total ? 'none' : 'time' }) })
  return {
    plan, requests: [],
    first() { calls++; return { text: `Here we go.\n${body(perRound, true)}\nRound limit reached, say continue.`, event: events ? ac.parseForkedEvent(status(1).forked) : null } },
    async send(req) {
      this.requests.push({ round: req.round, attempt: req.attempt, message: req.message })
      const f = failures.shift()
      if (f) { if (f.partial) req.onDelta(f.partial); throw { code: f.code } }
      calls++
      const done = written + perRound >= total
      const text = `${body(perRound, false)}${done ? '\n\n✅ Your project is ready: 20 files.' : '\nTime limit, say continue.'}`
      for (let i = 0; i < text.length; i += 37) req.onDelta(text.slice(i, i + 37))
      return { text, event: events ? ac.parseForkedEvent(status(req.round + 1).forked) : null }
    },
    written: () => written,
  }
}
function harness(backend, signal, over = {}) {
  const log = { sleeps: [], states: [], texts: [], screen: '' }
  let base = '', live = '', name = null
  const deps = {
    send: (r) => backend.send(r),
    sleep: async (ms, sig) => { log.sleeps.push(ms); return !sig.aborted },
    rateWaitMs: () => 0, random: () => 0.5,
    onState: (v) => log.states.push(v),
    onRoundStart: ({ base: b }) => { base = b; live = ''; name = ac.projectNameOf(b); log.screen = b; log.texts.push(b) },
    onDelta: (c) => { live += c; log.screen = ac.appendLiveRound(base, live, name); const g = groupedProjects(log.screen); log.maxCards = Math.max(log.maxCards ?? 0, g.length) },
    onRoundEnd: (d) => { log.screen = d },
    ...over,
  }
  return { deps, log }
}

for (const events of [true, false]) {
  test(`acceptance (${events ? 'with' : 'without'} the forked event): 20 files at 6 per round finish in 4 rounds, one message, one card, no duplicate files`, async () => {
    const be = mockBackend(20, 6, { events, drift: true })
    const first = be.first()
    assert.equal(ac.shouldStartBuild(first.text, first.event), true)
    const { deps, log } = harness(be)
    const res = await bl.runBuildLoop({ seed: first.text, seedEvent: first.event, signal: new AbortController().signal }, deps)
    assert.equal(res.view.outcome, 'complete'); assert.equal(res.view.round, 4); assert.equal(be.requests.length, 3, 'round 1 was the user request: 3 hidden turns')
    assert.deepEqual(be.requests.map((r) => r.round), [2, 3, 4]); assert.equal(be.written(), 20)
    assert.ok(be.requests.every((r) => /^Continue the project "Big App"/.test(r.message)), 'the hidden turn names the stable project')
    const g = groupedProjects(res.text); assert.equal(g.length, 1, 'one card'); assert.equal(log.maxCards, 1, 'one card at every moment while streaming')
    const p = ac.mergedProjectOf(res.text, 'Big App')
    assert.equal(p.name, 'Big App'); assert.equal(p.files.length, 20); assert.equal(new Set(p.files.map((f) => f.path)).size, 20, 'no duplicate files')
    assert.deepEqual(p.files.map((f) => f.path), be.plan); assert.ok(proj.fileStatuses(p, false).every((e) => e.status === 'done'))
    assert.match(res.text, /Your project is ready: 20 files\.\s*$/, 'the final report is kept'); assert.doesNotMatch(res.text, /say continue/)
    assert.equal(proj.collectProjects([{ id: 'm1', role: 'ai', text: res.text }]).size, 4, 'collectProjects still resolves every block of the message')
    assert.equal(res.view.phase, 'done'); assert.deepEqual(res.view.missing, [])
    assert.equal(log.sleeps.length >= 3 && log.sleeps.every((ms) => ms >= 800), true, 'at least 800 ms between rounds')
    assert.deepEqual(log.states.filter((v) => v.phase === 'running').map((v) => v.round), [2, 3, 4])
    // reload: the stored text parses to the same finished project
    const saved = ac.fitProjectBody(res.text, 200_000); assert.equal(saved, res.text)
    assert.equal(ac.mergedProjectOf(saved, 'Big App').files.length, 20)
  })
}

test('engine: waits max(retryAfterMs, 800) before a round and a stall (2 rounds without a new file) stops it', async () => {
  const be = mockBackend(20, 6)
  const first = be.first()
  const send = async (req) => ({ text: '<forked-project name="Big App"></forked-project>\nNothing this time.', event: ac.parseForkedEvent(ev({ missing: be.plan.slice(6), retryAfterMs: 2500, reason: 'providers' })) })
  const { deps, log } = harness(be, null, { send })
  const res = await bl.runBuildLoop({ seed: first.text, seedEvent: ac.parseForkedEvent(ev({ missing: be.plan.slice(6), retryAfterMs: 1500 })), signal: new AbortController().signal }, deps)
  assert.equal(res.view.outcome, 'stalled'); assert.equal(res.view.reason, 'providers'); assert.equal(res.view.round, 3, 'rounds 2 and 3 added nothing')
  assert.deepEqual(log.sleeps.slice(0, 2), [1500, 2500], 'the pause follows the server: 1500, then 2500')
  assert.equal(res.view.missing.length, 14); assert.match(res.text, /Nothing this time\.\s*$/)
  // without any event the 800 ms floor applies
  const b2 = mockBackend(20, 6, { events: false }); const f2 = b2.first(); const h2 = harness(b2, null, { send: async () => ({ text: 'No files.', event: null }) })
  const r2 = await bl.runBuildLoop({ seed: f2.text, signal: new AbortController().signal }, h2.deps)
  assert.equal(r2.view.outcome, 'stalled'); assert.equal(r2.view.reason, 'stall'); assert.deepEqual(h2.log.sleeps.slice(0, 2), [800, 800])
})

test('engine: a round that adds a file resets the stall counter; the round limit is 8 (user request included)', async () => {
  let n = 0
  const files = Array.from({ length: 40 }, (_, i) => `f${i}.txt`)
  const be = { async send(req) { n++; const useful = n % 2 === 1; const out = useful ? round('P', [[files[n], 'c']]) : 'nothing'; req.onDelta(out); return { text: out, event: null } } }
  const seed = round('P', [[files[0]]], { plan: files })
  const { deps } = harness(be)
  const res = await bl.runBuildLoop({ seed, signal: new AbortController().signal }, deps)
  assert.equal(res.view.outcome, 'limit'); assert.equal(res.view.round, 8); assert.equal(n, 7, 'rounds 2..8 = 7 hidden turns')
  const small = await bl.runBuildLoop({ seed, maxRounds: 3, signal: new AbortController().signal }, harness(be).deps)
  assert.equal(small.view.outcome, 'limit'); assert.equal(small.view.round, 3)
})

test('engine: 3 tries per round with exponential back-off on 429 / 5xx / network; partial text is kept; hard errors do not retry', async () => {
  const be = mockBackend(12, 6)
  const first = be.first()
  be.send = ((orig) => orig)(be.send)
  const flaky = mockBackend(12, 6, { failures: [{ code: 'rate' }, { code: 'network', partial: round('Big App', [['src/file07.js', 'k']]) }] })
  flaky.first()
  const { deps, log } = harness(flaky)
  const res = await bl.runBuildLoop({ seed: first.text, seedEvent: first.event, signal: new AbortController().signal }, deps)
  assert.equal(res.view.outcome, 'complete'); assert.equal(flaky.requests.length, 3, 'two failures, then success')
  assert.deepEqual(flaky.requests.map((r) => r.attempt), [1, 2, 3]); assert.equal(flaky.requests.every((r) => r.round === 2), true, 'retries stay inside the same round')
  assert.deepEqual(log.sleeps.slice(0, 3), [800, 4000, 3000], '800 ms gap, then 429 back-off 4 s, then network back-off 3 s (second try)')
  assert.ok(log.states.some((v) => v.retry && v.retry.attempt === 2 && v.retry.of === 3))
  assert.equal(ac.mergedProjectOf(res.text, 'Big App').files.length, 12, 'the file that arrived before the failure counts')
  // three failures in a row: the round fails, with the reason
  const dead = mockBackend(12, 6, { failures: [{ code: 'server' }, { code: 'server' }, { code: 'server' }, { code: 'server' }] }); const f3 = dead.first()
  const h3 = harness(dead); const r3 = await bl.runBuildLoop({ seed: f3.text, seedEvent: f3.event, signal: new AbortController().signal }, h3.deps)
  assert.equal(r3.view.outcome, 'failed'); assert.equal(r3.view.reason, 'server'); assert.equal(dead.requests.length, 3); assert.equal(r3.view.missing.length, 6)
  // auth / invalid are not retried
  const auth = mockBackend(12, 6, { failures: [{ code: 'auth' }] }); const f4 = auth.first()
  const r4 = await bl.runBuildLoop({ seed: f4.text, seedEvent: f4.event, signal: new AbortController().signal }, harness(auth).deps)
  assert.equal(r4.view.outcome, 'failed'); assert.equal(r4.view.reason, 'auth'); assert.equal(auth.requests.length, 1)
  // the server saying "failed" ends the loop at once
  const fs = await bl.runBuildLoop({ seed: first.text, seedEvent: ac.parseForkedEvent(ev({ status: 'failed', reason: 'size' })), signal: new AbortController().signal }, harness(mockBackend(12, 6)).deps)
  assert.equal(fs.view.outcome, 'failed'); assert.equal(fs.view.reason, 'size')
})

test('engine: Stop works at any moment (between rounds, mid-stream, before the first request) and keeps what was built', async () => {
  // 1. while waiting between rounds
  let be = mockBackend(20, 6); let first = be.first(); let ctrl = new AbortController()
  let h = harness(be, null, { sleep: async (ms, sig) => { ctrl.abort(); return !sig.aborted } })
  let res = await bl.runBuildLoop({ seed: first.text, seedEvent: first.event, signal: ctrl.signal }, h.deps)
  assert.equal(res.view.outcome, 'stopped'); assert.equal(be.requests.length, 0); assert.equal(ac.mergedProjectOf(res.text, 'Big App').files.length, 6)
  // 2. in the middle of a streaming round: the partial file is cut, the finished ones stay
  be = mockBackend(20, 6); first = be.first(); ctrl = new AbortController()
  h = harness(be, null, { send: async (req) => { const t = round('Big App', [['src/file07.js', 'a'], ['src/file08.js', 'b']], {}).replace('</forked-project>', ''); req.onDelta(t.slice(0, t.indexOf('file08') + 12)); ctrl.abort(); throw { code: 'aborted' } } })
  res = await bl.runBuildLoop({ seed: first.text, seedEvent: first.event, signal: ctrl.signal }, h.deps)
  assert.equal(res.view.outcome, 'stopped'); assert.equal(res.view.round, 2)
  const p = ac.mergedProjectOf(res.text, 'Big App'); assert.deepEqual(proj.fileStatuses(p, false).filter((e) => e.status === 'done').length, 7)
  assert.equal(proj.fileStatuses(p, false).find((e) => e.path === 'src/file08.js').status, 'cut'); assert.equal(groupedProjects(res.text).length, 1)
  assert.equal(p.open, false, 'a stopped message holds a closed project')
  // 3. already aborted before the first request (manual continue)
  ctrl = new AbortController(); ctrl.abort(); be = mockBackend(20, 6)
  res = await bl.runBuildLoop({ seed: be.first().text, sendFirst: true, signal: ctrl.signal }, harness(be).deps)
  assert.equal(res.view.outcome, 'stopped'); assert.equal(be.requests.length, 0)
})

test('engine: manual continue sends first, keeps the message, and respects the per-minute window', async () => {
  const be = mockBackend(12, 6, { events: false }); const first = be.first()
  const stored = ac.composeRounds([first.text], 'Big App', { final: true, seal: true }) // what a reload / stop left in the message
  const { deps, log } = harness(be, null, { rateWaitMs: (() => { let n = 0; return () => (n++ === 0 ? 7000 : 0) })() })
  const res = await bl.runBuildLoop({ seed: stored, sendFirst: true, signal: new AbortController().signal }, deps)
  assert.equal(res.view.outcome, 'complete'); assert.equal(be.requests.length, 1); assert.equal(be.requests[0].round, 1, 'the manual run counts its own rounds')
  assert.equal(log.sleeps[0], 7000, 'the rate window delays the first request'); assert.equal(ac.mergedProjectOf(res.text, 'Big App').files.length, 12)
  assert.equal(groupedProjects(res.text).length, 1)
  assert.match(be.requests[0].message, /Missing files: src\/file07\.js/)
})
