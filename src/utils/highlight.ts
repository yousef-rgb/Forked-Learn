/**
 * Small dependency-free syntax highlighter for the file viewers. It escapes everything first (so a model-written file can never
 * inject markup) and only ever wraps tokens in <span class="tok-*">. Families keep it short: Python-like, C-like, SQL, shell/YAML, CSS, HTML/XML.
 */
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
export const MAX_HIGHLIGHT_CHARS = 200_000

const w = (s: string) => new Set(s.split(' '))
const PY = w('def return if elif else for while in and or not import from class break continue pass try except finally raise with as lambda yield global nonlocal assert del is async await True False None self print')
const CLIKE = w('abstract as async await break case catch char class const continue default defer delete do double else enum export extends false final finally float fn for func function go if impl implements import in instanceof int interface let long match mod mut namespace new nil null override package private protected pub public readonly ref return self static string struct super switch this throw throws trait true try type typeof uint unsafe use using val var void volatile when where while yield contract address uint256 mapping emit require require modifier event')
const SQL = w('select from where group by order having insert into values update set delete create table alter drop index view join left right inner outer full on as and or not null is in like between limit offset union all distinct case when then else end primary key foreign references default unique count sum avg min max with exists asc desc begin commit rollback')
const SHELL = w('if then else elif fi for while do done case esac function in return echo export local source cd exit set unset true false null yes no on off')
const LUA = w('and break do else elseif end false for function goto if in local nil not or repeat return then true until while')

type Fam = 'py' | 'clike' | 'sql' | 'hash' | 'css' | 'html' | 'lua' | 'plain'
const FAM: Record<string, Fam> = { python: 'py', javascript: 'clike', typescript: 'clike', clike: 'clike', sql: 'sql', hash: 'hash', css: 'css', html: 'html', lua: 'lua' }

const RX: Record<Exclude<Fam, 'html' | 'plain'>, RegExp> = {
  py: /(#[^\n]*)|("""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|(\b\d[\d_]*(?:\.\d+)?\b)|([A-Za-z_][\w]*)/g,
  clike: /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)|(\b0x[\da-f]+\b|\b\d[\d_]*(?:\.\d+)?\b)|([A-Za-z_$][\w$]*)/gi,
  sql: /(--[^\n]*|\/\*[\s\S]*?\*\/)|('(?:''|[^'])*'|"(?:[^"])*")|(\b\d+(?:\.\d+)?\b)|([A-Za-z_][\w]*)/g,
  hash: /(#[^\n]*)|("(?:\\.|[^"\\\n])*"|'[^'\n]*')|(\b\d+(?:\.\d+)?\b)|([A-Za-z_][\w-]*)/g,
  css: /(\/\*[\s\S]*?\*\/)|("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|(#[\da-f]{3,8}\b|-?\b\d+(?:\.\d+)?(?:px|em|rem|%|vh|vw|s|ms)?)|(@[\w-]+)/gi,
  lua: /(--[^\n]*)|("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|(\b\d+(?:\.\d+)?\b)|([A-Za-z_][\w]*)/g,
}
const KW: Record<string, Set<string>> = { py: PY, clike: CLIKE, sql: SQL, hash: SHELL, lua: LUA }

function html(src: string): string {
  return esc(src).replace(/(&lt;!--[\s\S]*?--&gt;)|(&lt;\/?)([A-Za-z][\w:-]*)([^&]*?)(\/?&gt;)/g, (_m, c, open, tag, attrs, close) => {
    if (c) return `<span class="tok-c">${c}</span>`
    const a = String(attrs).replace(/([\w:-]+)(=)(&quot;[^&]*&quot;|"[^"]*"|'[^']*')/g, '<span class="tok-n">$1</span>$2<span class="tok-s">$3</span>')
    return `${open}<span class="tok-k">${tag}</span>${a}${close}`
  })
}

export function highlightCode(src: string, lang: string): string {
  if (src.length > MAX_HIGHLIGHT_CHARS) return esc(src)
  const fam: Fam = FAM[lang] ?? 'plain'
  if (fam === 'plain') return esc(src)
  if (fam === 'html') return html(src)
  const kw = KW[fam]
  const ci = fam === 'sql'
  let out = '', last = 0, m: RegExpExecArray | null
  const re = new RegExp(RX[fam].source, RX[fam].flags)
  while ((m = re.exec(src))) {
    if (m.index > last) out += esc(src.slice(last, m.index))
    const t = esc(m[0])
    if (m[1]) out += `<span class="tok-c">${t}</span>`
    else if (m[2]) out += `<span class="tok-s">${t}</span>`
    else if (m[3]) out += `<span class="tok-n">${t}</span>`
    else if (m[4] && fam === 'css' && m[4][0] === '@') out += `<span class="tok-k">${t}</span>`
    else if (m[4] && kw && (kw.has(ci ? m[4].toLowerCase() : m[4]))) out += `<span class="tok-k">${t}</span>`
    else out += t
    last = m.index + m[0].length
    if (m[0].length === 0) re.lastIndex++
  }
  return out + esc(src.slice(last))
}
