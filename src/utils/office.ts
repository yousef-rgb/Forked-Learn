/**
 * Office documents without any library.
 *  - The AI writes plain sources (JSON for sheets, Markdown for documents and slides); buildXlsx / buildDocx / buildPptx turn them into real
 *    .xlsx / .docx / .pptx files when the user downloads a file or the project ZIP, and the same sources drive the in-app previews.
 *  - readXlsx / readDocx / readPptx give the viewers a readable form of Office files the user uploaded (text and tables only; macros and
 *    embedded objects are never touched).
 */
import { createZipBytes, readZipEntries } from './zip'

export interface Sheet { name: string; rows: string[][] }
export interface Slide { title: string; bullets: string[]; body: string[] }

// eslint-disable-next-line no-control-regex
const xmlEsc = (s: unknown) => String(s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const HDR = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
const RTL = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/
const NUMRE = /^-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i

/* ───────────── sheets ───────────── */
export function parseSheetSpec(src: string): Sheet[] {
  const clean = (rows: unknown): string[][] => (Array.isArray(rows) ? rows.slice(0, 5000).map((r) => (Array.isArray(r) ? r.slice(0, 200).map((c) => (c === null || c === undefined ? '' : String(c))) : [String(r ?? '')])) : [])
  try {
    const v = JSON.parse(src) as unknown
    if (Array.isArray(v)) return [{ name: 'Sheet1', rows: clean(v) }]
    if (v && typeof v === 'object') {
      const o = v as { sheets?: { name?: string; rows?: unknown }[]; rows?: unknown }
      if (Array.isArray(o.sheets)) return o.sheets.slice(0, 30).map((s, i) => ({ name: String(s.name ?? `Sheet${i + 1}`), rows: clean(s.rows) }))
      if (o.rows) return [{ name: 'Sheet1', rows: clean(o.rows) }]
    }
  } catch { /* not JSON: treat as CSV */ }
  const rows: string[][] = []
  for (const line of src.split(/\r?\n/)) if (line.trim()) rows.push(line.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map((c) => c.replace(/^"|"$/g, '').replace(/""/g, '"')))
  return [{ name: 'Sheet1', rows }]
}

const colName = (i: number) => { let s = ''; for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s }
const sheetName = (n: string, used: Set<string>) => { const base = n.replace(/[[\]:*?/\\]/g, ' ').trim().slice(0, 31) || 'Sheet'; let name = base, k = 2; while (used.has(name.toLowerCase())) name = `${base.slice(0, 28)} ${k++}`; used.add(name.toLowerCase()); return name }

export function buildXlsx(src: string): Uint8Array {
  const sheets = parseSheetSpec(src)
  const used = new Set<string>()
  const names = sheets.map((s) => sheetName(s.name, used))
  const sheetXml = (s: Sheet) => `${HDR}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0">${s.rows.length > 1 ? '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' : ''}</sheetView></sheetViews><cols><col min="1" max="${Math.max(1, s.rows[0]?.length ?? 1)}" width="18" customWidth="1"/></cols><sheetData>${s.rows.map((r, ri) => `<row r="${ri + 1}">${r.map((c, ci) => {
    const ref = `${colName(ci)}${ri + 1}`
    if (c === '') return ''
    if (ri > 0 && NUMRE.test(c.trim()) && c.trim().length < 16) return `<c r="${ref}"><v>${Number(c)}</v></c>`
    return `<c r="${ref}" t="inlineStr"${ri === 0 ? ' s="1"' : ''}><is><t xml:space="preserve">${xmlEsc(c)}</t></is></c>`
  }).join('')}</row>`).join('')}</sheetData></worksheet>`
  const files = [
    { path: '[Content_Types].xml', data: `${HDR}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>` },
    { path: '_rels/.rels', data: `${HDR}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
    { path: 'xl/workbook.xml', data: `${HDR}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${names.map((n, i) => `<sheet name="${xmlEsc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>` },
    { path: 'xl/_rels/workbook.xml.rels', data: `${HDR}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
    { path: 'xl/styles.xml', data: `${HDR}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>` },
    ...sheets.map((s, i) => ({ path: `xl/worksheets/sheet${i + 1}.xml`, data: sheetXml(s) })),
  ]
  return createZipBytes(files)
}

/* ───────────── Word ───────────── */
const runs = (text: string, base = ''): string => {
  const out: string[] = []
  for (const part of text.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*)/g)) {
    if (!part) continue
    let rpr = base, t = part
    if (/^\*\*.+\*\*$/.test(part)) { rpr += '<w:b/>'; t = part.slice(2, -2) } else if (/^`.+`$/.test(part)) { rpr += '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/><w:shd w:val="clear" w:color="auto" w:fill="EEEEEE"/>'; t = part.slice(1, -1) } else if (/^\*.+\*$/.test(part)) { rpr += '<w:i/>'; t = part.slice(1, -1) }
    if (RTL.test(t)) rpr += '<w:rtl/>'
    out.push(`<w:r>${rpr ? `<w:rPr>${rpr}</w:rPr>` : ''}<w:t xml:space="preserve">${xmlEsc(t)}</w:t></w:r>`)
  }
  return out.join('')
}
const para = (text: string, style = '', extra = '') => `<w:p><w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ''}${RTL.test(text) ? '<w:bidi/>' : ''}${extra}</w:pPr>${runs(text)}</w:p>`

export function buildDocx(src: string): Uint8Array {
  const lines = src.replace(/\r\n/g, '\n').split('\n')
  const body: string[] = []
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]
    const h = /^(#{1,3})\s+(.*)/.exec(l)
    if (/^\s*```/.test(l)) { i++; while (i < lines.length && !/^\s*```/.test(lines[i])) { body.push(`<w:p><w:pPr><w:pStyle w:val="Code"/></w:pPr><w:r><w:t xml:space="preserve">${xmlEsc(lines[i])}</w:t></w:r></w:p>`); i++ } continue }
    if (h) { body.push(para(h[2], `Heading${h[1].length}`)); continue }
    if (l.includes('|') && /^\s*\|?\s*:?-+:?\s*\|/.test(lines[i + 1] ?? '')) {
      const cells = (x: string) => x.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim())
      const rows = [cells(l)]; i += 2
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) rows.push(cells(lines[i++]))
      i--
      body.push(`<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="5000" w:type="pct"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((b) => `<w:${b} w:val="single" w:sz="4" w:space="0" w:color="999999"/>`).join('')}</w:tblBorders></w:tblPr>${rows.map((r, ri) => `<w:tr>${r.map((c) => `<w:tc><w:tcPr><w:tcW w:w="0" w:type="auto"/></w:tcPr>${para(ri === 0 ? `**${c}**` : c)}</w:tc>`).join('')}</w:tr>`).join('')}</w:tbl><w:p/>`)
      continue
    }
    const b = /^\s*[-*•]\s+(.*)/.exec(l), n = /^\s*(\d+)[.)]\s+(.*)/.exec(l), q = /^>\s?(.*)/.exec(l)
    if (b) body.push(para(`• ${b[1]}`, '', '<w:ind w:left="360" w:hanging="260"/>'))
    else if (n) body.push(para(`${n[1]}. ${n[2]}`, '', '<w:ind w:left="400" w:hanging="300"/>'))
    else if (q) body.push(para(q[1], '', '<w:ind w:left="500"/><w:pBdr><w:left w:val="single" w:sz="12" w:space="8" w:color="999999"/></w:pBdr>'))
    else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) body.push('<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="999999"/></w:pBdr></w:pPr></w:p>')
    else if (l.trim()) body.push(para(l.trim()))
  }
  const style = (id: string, name: string, rpr: string, ppr = '') => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:qFormat/>${ppr ? `<w:pPr>${ppr}</w:pPr>` : ''}<w:rPr>${rpr}</w:rPr></w:style>`
  return createZipBytes([
    { path: '[Content_Types].xml', data: `${HDR}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>` },
    { path: '_rels/.rels', data: `${HDR}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>` },
    { path: 'word/_rels/document.xml.rels', data: `${HDR}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
    { path: 'word/styles.xml', data: `${HDR}<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Arial"/><w:sz w:val="22"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${style('Heading1', 'heading 1', '<w:b/><w:sz w:val="36"/>', '<w:keepNext/><w:spacing w:before="320" w:after="120"/>')}${style('Heading2', 'heading 2', '<w:b/><w:sz w:val="30"/>', '<w:keepNext/><w:spacing w:before="240" w:after="100"/>')}${style('Heading3', 'heading 3', '<w:b/><w:sz w:val="26"/>', '<w:keepNext/><w:spacing w:before="200" w:after="80"/>')}${style('Code', 'Code', '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/><w:sz w:val="19"/>', '<w:shd w:val="clear" w:color="auto" w:fill="F2F2F2"/><w:spacing w:after="0"/>')}</w:styles>` },
    { path: 'word/document.xml', data: `${HDR}<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body.join('')}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>` },
  ])
}

/* ───────────── PowerPoint ───────────── */
export function parseSlides(src: string): Slide[] {
  const slides: Slide[] = []
  for (const block of src.replace(/\r\n/g, '\n').split(/^\s*---+\s*$/m)) {
    if (!block.trim()) continue
    const s: Slide = { title: '', bullets: [], body: [] }
    for (const raw of block.split('\n')) {
      const l = raw.trimEnd()
      if (!l.trim()) continue
      const h = /^#{1,3}\s+(.*)/.exec(l), b = /^\s*[-*•]\s+(.*)/.exec(l)
      if (h && !s.title) s.title = h[1].trim()
      else if (b) s.bullets.push(b[1].trim())
      else s.body.push(l.trim())
    }
    slides.push(s)
  }
  return slides.slice(0, 60)
}

const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"'
const THEME = `${HDR}<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Forked"><a:themeElements><a:clrScheme name="Forked"><a:dk1><a:srgbClr val="1A1A2E"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="44546A"/></a:dk2><a:lt2><a:srgbClr val="E7E6E6"/></a:lt2><a:accent1><a:srgbClr val="5B4BFF"/></a:accent1><a:accent2><a:srgbClr val="ED7D31"/></a:accent2><a:accent3><a:srgbClr val="2BB673"/></a:accent3><a:accent4><a:srgbClr val="FFC000"/></a:accent4><a:accent5><a:srgbClr val="4472C4"/></a:accent5><a:accent6><a:srgbClr val="70AD47"/></a:accent6><a:hlink><a:srgbClr val="0563C1"/></a:hlink><a:folHlink><a:srgbClr val="954F72"/></a:folHlink></a:clrScheme><a:fontScheme name="Forked"><a:majorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface="Arial"/></a:majorFont><a:minorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface="Arial"/></a:minorFont></a:fontScheme><a:fmtScheme name="Forked"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst><a:lnStyleLst><a:ln w="6350"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="12700"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="19050"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`

const tb = (id: number, name: string, ph: string, x: number, y: number, cx: number, cy: number, paras: string) => `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${name}"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="${ph}"${ph === 'body' ? ' idx="1"' : ''}/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm></p:spPr><p:txBody><a:bodyPr/><a:lstStyle/>${paras}</p:txBody></p:sp>`
const ap = (t: string, sz: number, bold = false, bullet = false) => `<a:p><a:pPr${RTL.test(t) ? ' algn="r" rtl="1"' : ''}${bullet ? ' marL="342900" indent="-342900"' : ''}>${bullet ? '<a:buFont typeface="Arial"/><a:buChar char="•"/>' : '<a:buNone/>'}</a:pPr><a:r><a:rPr lang="${RTL.test(t) ? 'ar-EG' : 'en-US'}" sz="${sz}"${bold ? ' b="1"' : ''} dirty="0"/><a:t>${xmlEsc(t)}</a:t></a:r></a:p>`

export function buildPptx(src: string): Uint8Array {
  const slides = parseSlides(src)
  if (!slides.length) slides.push({ title: 'Untitled', bullets: [], body: [] })
  const slideXml = (s: Slide, i: number) => {
    const first = i === 0 && !s.bullets.length && s.body.length <= 1
    const title = tb(2, 'Title', first ? 'ctrTitle' : 'title', 609600, first ? 2286000 : 365760, 10972800, first ? 1371600 : 1143000, ap(s.title || ' ', first ? 4400 : 3200, true))
    const paras = [...s.body.map((t) => ap(t, 2000)), ...s.bullets.map((t) => ap(t, 2200, false, true))].join('')
    const content = first ? (s.body[0] ? tb(3, 'Subtitle', 'subTitle', 609600, 3810000, 10972800, 1000000, ap(s.body[0], 2400)) : '') : tb(3, 'Content', 'body', 609600, 1600200, 10972800, 4525963, paras || ap(' ', 2000))
    return `${HDR}<p:sld ${NS}><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>${title}${content}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`
  }
  const rel = (id: string, type: string, target: string) => `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" Target="${target}"/>`
  const RELS = (inner: string) => `${HDR}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${inner}</Relationships>`
  const emptyTree = '<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree>'
  return createZipBytes([
    { path: '[Content_Types].xml', data: `${HDR}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/><Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/><Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/><Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>${slides.map((_, i) => `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`).join('')}</Types>` },
    { path: '_rels/.rels', data: RELS(rel('rId1', 'officeDocument', 'ppt/presentation.xml')) },
    { path: 'ppt/presentation.xml', data: `${HDR}<p:presentation ${NS}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>${slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 3}"/>`).join('')}</p:sldIdLst><p:sldSz cx="12192000" cy="6858000"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>` },
    { path: 'ppt/_rels/presentation.xml.rels', data: RELS(rel('rId1', 'slideMaster', 'slideMasters/slideMaster1.xml') + rel('rId2', 'theme', 'theme/theme1.xml') + slides.map((_, i) => rel(`rId${i + 3}`, 'slide', `slides/slide${i + 1}.xml`)).join('')) },
    { path: 'ppt/theme/theme1.xml', data: THEME },
    { path: 'ppt/slideMasters/slideMaster1.xml', data: `${HDR}<p:sldMaster ${NS}><p:cSld>${emptyTree}</p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>` },
    { path: 'ppt/slideMasters/_rels/slideMaster1.xml.rels', data: RELS(rel('rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml') + rel('rId2', 'theme', '../theme/theme1.xml')) },
    { path: 'ppt/slideLayouts/slideLayout1.xml', data: `${HDR}<p:sldLayout ${NS} type="blank" preserve="1"><p:cSld name="Blank">${emptyTree}</p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>` },
    { path: 'ppt/slideLayouts/_rels/slideLayout1.xml.rels', data: RELS(rel('rId1', 'slideMaster', '../slideMasters/slideMaster1.xml')) },
    ...slides.flatMap((s, i) => [
      { path: `ppt/slides/slide${i + 1}.xml`, data: slideXml(s, i) },
      { path: `ppt/slides/_rels/slide${i + 1}.xml.rels`, data: RELS(rel('rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml')) },
    ]),
  ])
}

/* ───────────── readers (uploaded Office files) ───────────── */
const dec = new TextDecoder()
const unxml = (s: string) => s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_m, e: string) => (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" } as Record<string, string>)[e.toLowerCase()]))
const entryText = (m: Map<string, Uint8Array>, name: string) => { const b = m.get(name); return b ? dec.decode(b) : '' }
const colIdx = (ref: string) => { let n = 0; for (const ch of /^[A-Z]+/i.exec(ref)?.[0] ?? 'A') n = n * 26 + (ch.toUpperCase().charCodeAt(0) - 64); return n - 1 }

export async function readXlsx(bytes: Uint8Array): Promise<Sheet[]> {
  const z = await readZipEntries(bytes)
  const shared = [...entryText(z, 'xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => unxml([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join('')))
  const rels = new Map([...entryText(z, 'xl/_rels/workbook.xml.rels').matchAll(/<Relationship\s[^>]*>/g)].map((m) => [/Id="([^"]*)"/.exec(m[0])?.[1] ?? '', /Target="([^"]*)"/.exec(m[0])?.[1] ?? ''] as const))
  const sheets: Sheet[] = []
  for (const m of entryText(z, 'xl/workbook.xml').matchAll(/<sheet\s[^>]*>/g)) {
    const name = unxml(/name="([^"]*)"/.exec(m[0])?.[1] ?? `Sheet${sheets.length + 1}`)
    const target = rels.get(/r:id="([^"]*)"/.exec(m[0])?.[1] ?? '') ?? `worksheets/sheet${sheets.length + 1}.xml`
    const xml = entryText(z, `xl/${target.replace(/^\/?(xl\/)?/, '')}`)
    const rows: string[][] = []
    for (const r of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
      if (rows.length >= 3000) break
      const row: string[] = []
      for (const c of r[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const ref = /r="([A-Z]+\d+)"/.exec(c[1])?.[1] ?? '', t = /t="(\w+)"/.exec(c[1])?.[1] ?? 'n'
        const ci = colIdx(ref)
        if (ci > 200) continue
        const v = /<v>([\s\S]*?)<\/v>/.exec(c[2] ?? '')?.[1] ?? ''
        row[ci] = t === 's' ? shared[Number(v)] ?? '' : t === 'inlineStr' ? unxml([...(c[2] ?? '').matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((x) => x[1]).join('')) : t === 'b' ? (v === '1' ? 'TRUE' : 'FALSE') : unxml(v)
      }
      rows.push(Array.from(row, (x) => x ?? ''))
    }
    sheets.push({ name, rows })
  }
  return sheets
}

export async function readDocx(bytes: Uint8Array): Promise<string> {
  const xml = entryText(await readZipEntries(bytes), 'word/document.xml')
  const lines: string[] = []
  for (const p of xml.matchAll(/<w:p[ >][\s\S]*?<\/w:p>/g)) {
    const style = /<w:pStyle w:val="([^"]*)"/.exec(p[0])?.[1] ?? ''
    const text = unxml([...p[0].matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:tab\/>/g)].map((t) => t[1] ?? '\t').join('')).trim()
    const h = /^(?:Heading|heading|Title)\s*(\d)?/.exec(style)
    lines.push(text ? `${h ? `${'#'.repeat(Math.min(3, Number(h[1] || 1)))} ` : /<w:numPr>/.test(p[0]) ? '- ' : ''}${text}` : '')
  }
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

export async function readPptx(bytes: Uint8Array): Promise<Slide[]> {
  const z = await readZipEntries(bytes)
  const names = [...z.keys()].filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort((a, b) => Number(/\d+/.exec(a.split('/').pop()!)![0]) - Number(/\d+/.exec(b.split('/').pop()!)![0]))
  return names.slice(0, 100).map((n) => {
    const s: Slide = { title: '', bullets: [], body: [] }
    for (const sp of dec.decode(z.get(n)).matchAll(/<p:sp>[\s\S]*?<\/p:sp>/g)) {
      const isTitle = /<p:ph[^>]*type="(?:title|ctrTitle)"/.test(sp[0])
      for (const p of sp[0].matchAll(/<a:p>[\s\S]*?<\/a:p>/g)) {
        const t = unxml([...p[0].matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((x) => x[1]).join('')).trim()
        if (!t) continue
        if (isTitle && !s.title) s.title = t
        else if (/<a:buChar|<a:buAutoNum/.test(p[0])) s.bullets.push(t)
        else s.body.push(t)
      }
    }
    return s
  })
}

/** Source text (what the AI wrote) → the real binary for Office extensions; anything else is returned as UTF-8 text bytes. */
export function exportBytes(path: string, content: string): Uint8Array {
  const ext = path.slice(path.lastIndexOf('.') + 1).toLowerCase()
  if (ext === 'xlsx') return buildXlsx(content)
  if (ext === 'docx') return buildDocx(content)
  if (ext === 'pptx') return buildPptx(content)
  return new TextEncoder().encode(content)
}
