import { useMemo, useState } from 'react'
import { ShieldAlert } from 'lucide-react'
import { useI18n } from '../../i18n'
import { extOf } from '../../utils/fileTypes'
import { parseHar, parseLog, parseNessus, parseNmap, parsePcap, parseSarif } from '../../utils/security'

/**
 * Structured views of security and network artefacts. They only read and summarise: nothing is executed, replayed or rendered as HTML,
 * and HAR cookies, authorization headers, bodies and query values are never shown.
 */
export type SecKind = 'sarif' | 'har' | 'nmap' | 'nessus' | 'pcap' | 'log' | 'evtx'

const KIND_BY_EXT: Record<string, SecKind> = { sarif: 'sarif', har: 'har', nmap: 'nmap', gnmap: 'nmap', nessus: 'nessus', pcap: 'pcap', pcapng: 'pcap', cap: 'pcap', log: 'log', evtx: 'evtx' }

/** Generic .xml / .json / .txt files that are really scan results are recognised from their first bytes. */
export function sniffSecurity(name: string, text: string): SecKind | null {
  const ext = extOf(name)
  if (KIND_BY_EXT[ext]) return KIND_BY_EXT[ext]
  const head = text.slice(0, 4096)
  if (ext === 'xml' && /<nmaprun[\s>]/.test(head)) return 'nmap'
  if (ext === 'xml' && /<NessusClientData_v2/.test(head)) return 'nessus'
  if (ext === 'json' && /"log"\s*:\s*\{/.test(head) && /"entries"/.test(head)) return 'har'
  if (ext === 'json' && /"runs"\s*:/.test(head) && /sarif/i.test(head)) return 'sarif'
  if ((ext === 'txt') && /^Nmap scan report for /m.test(head)) return 'nmap'
  return null
}

const Chip = ({ label, n, tone, on, onClick }: { label: string; n: number; tone?: string; on?: boolean; onClick?: () => void }) => (
  <button type="button" className={`sv-chip sv-chip--${tone ?? 'n'} ${on ? 'is-on' : ''}`} onClick={onClick} aria-pressed={onClick ? !!on : undefined} disabled={!onClick}>{label} <b>{n.toLocaleString('en-US')}</b></button>
)
const tone = (l: string) => (/crit|fatal|error|high/i.test(l) ? 'bad' : /warn|medium/i.test(l) ? 'warn' : /note|low|info/i.test(l) ? 'ok' : 'n')

function Bad({ what }: { what: string }) {
  const { t } = useI18n()
  return <p className="fv-note"><ShieldAlert size={15} /> {t('This file could not be read as {what}. Use the Source view to see the raw text.', { what })}</p>
}

function Sarif({ text }: { text: string }) {
  const { t } = useI18n()
  const s = useMemo(() => parseSarif(text), [text])
  const [level, setLevel] = useState('')
  if (!s) return <Bad what="SARIF" />
  const rows = s.findings.filter((f) => !level || f.level === level)
  return (
    <div className="sv">
      <p className="sv-lead"><b>{s.tool}</b> · {s.total.toLocaleString('en-US')} {t('findings')}</p>
      <div className="sv-chips">{Object.entries(s.counts).map(([l, n]) => <Chip key={l} label={l} n={n} tone={tone(l)} on={level === l} onClick={() => setLevel(level === l ? '' : l)} />)}</div>
      <div className="fv-table-wrap"><table className="fv-table"><thead><tr><th>{t('Level')}</th><th>{t('Rule')}</th><th>{t('Location')}</th><th>{t('Message')}</th></tr></thead>
        <tbody>{rows.slice(0, 300).map((f, i) => <tr key={i}><td><span className={`sv-lvl sv-lvl--${tone(f.level)}`}>{f.level}</span></td><td dir="ltr">{f.rule}</td><td dir="ltr">{f.where}</td><td dir="auto">{f.message}</td></tr>)}</tbody></table></div>
      {s.findings.length < s.total && <p className="fv-note fv-note--sm">{t('Showing the first {n} findings.', { n: s.findings.length })}</p>}
    </div>
  )
}

function Har({ text }: { text: string }) {
  const { t } = useI18n()
  const h = useMemo(() => parseHar(text), [text])
  if (!h) return <Bad what="HAR" />
  const row = (e: { method: string; url: string; status: number; time: number }, i: number) => <tr key={i}><td>{e.method}</td><td dir="ltr" className="sv-url">{e.url}</td><td><span className={`sv-lvl sv-lvl--${e.status >= 400 || e.status === 0 ? 'bad' : e.status >= 300 ? 'warn' : 'ok'}`}>{e.status}</span></td><td>{Math.round(e.time)} ms</td></tr>
  return (
    <div className="sv">
      <p className="sv-lead"><b>{h.total.toLocaleString('en-US')}</b> {t('requests')}{h.creator && <> · {h.creator}</>}</p>
      <p className="fv-note fv-note--sm">{t('Cookies, authorization headers, bodies and query values are hidden.')}</p>
      <div className="sv-chips">{Object.entries(h.status).map(([k, n]) => <Chip key={k} label={k} n={n} tone={k === '2xx' ? 'ok' : k === '3xx' ? 'warn' : k === '0xx' || k === '4xx' || k === '5xx' ? 'bad' : 'n'} />)}</div>
      <h4 className="sv-h">{t('Hosts')}</h4>
      <div className="sv-chips">{h.hosts.map(([host, n]) => <Chip key={host} label={host} n={n} />)}</div>
      <h4 className="sv-h">{t('Slowest requests')}</h4>
      <div className="fv-table-wrap"><table className="fv-table"><tbody>{h.slow.map(row)}</tbody></table></div>
      {h.failed.length > 0 && <><h4 className="sv-h">{t('Failed requests')}</h4><div className="fv-table-wrap"><table className="fv-table"><tbody>{h.failed.map(row)}</tbody></table></div></>}
    </div>
  )
}

function Nmap({ text }: { text: string }) {
  const { t } = useI18n()
  const hosts = useMemo(() => parseNmap(text), [text])
  if (!hosts) return <Bad what="Nmap" />
  return (
    <div className="sv">
      <p className="sv-lead"><b>{hosts.length}</b> {t('hosts')} · <b>{hosts.reduce((n, h) => n + h.ports.length, 0)}</b> {t('open ports')}</p>
      <div className="sv-hosts">{hosts.map((h, i) => (
        <section key={i} className="sv-host">
          <header><b dir="ltr">{h.addr}</b><span className={`sv-lvl sv-lvl--${h.state === 'up' ? 'ok' : 'warn'}`}>{h.state || '?'}</span></header>
          {h.ports.length ? <table className="fv-table"><tbody>{h.ports.map((p, k) => <tr key={k}><td dir="ltr">{p.port}</td><td dir="ltr">{p.service}</td></tr>)}</tbody></table> : <p className="fv-note fv-note--sm">{t('No open ports.')}</p>}
        </section>))}</div>
    </div>
  )
}

function Nessus({ text }: { text: string }) {
  const { t } = useI18n()
  const n = useMemo(() => parseNessus(text), [text])
  if (!n) return <Bad what="Nessus" />
  return (
    <div className="sv">
      <p className="sv-lead"><b>{n.hosts.length}</b> {t('hosts')}</p>
      <div className="sv-chips">{Object.entries(n.counts).map(([k, c]) => <Chip key={k} label={k} n={c} tone={tone(k)} />)}</div>
      <div className="fv-table-wrap"><table className="fv-table"><thead><tr><th>{t('Severity')}</th><th>{t('Issue')}</th><th>{t('Hosts')}</th></tr></thead>
        <tbody>{n.issues.map((i, k) => <tr key={k}><td><span className={`sv-lvl sv-lvl--${tone(i.severity)}`}>{i.severity}</span></td><td dir="auto">{i.name} <small className="muted">#{i.plugin}</small></td><td>{i.hosts}</td></tr>)}</tbody></table></div>
    </div>
  )
}

function Pcap({ bytes }: { bytes?: Uint8Array }) {
  const { t } = useI18n()
  const p = useMemo(() => (bytes ? parsePcap(bytes) : null), [bytes])
  if (!p) return <Bad what="PCAP" />
  const list = (rows: [string, number][]) => <div className="fv-table-wrap"><table className="fv-table"><tbody>{rows.map(([k, n]) => <tr key={k}><td dir="ltr">{k}</td><td>{n.toLocaleString('en-US')}</td></tr>)}</tbody></table></div>
  return (
    <div className="sv">
      <dl className="sv-dl">
        <div><dt>{t('Format')}</dt><dd>{p.format}</dd></div><div><dt>{t('Link type')}</dt><dd>{p.link}</dd></div>
        <div><dt>{t('Packets')}</dt><dd>{p.packets.toLocaleString('en-US')}</dd></div><div><dt>{t('Captured')}</dt><dd>{(p.bytes / 1048576).toFixed(2)} MB</dd></div>
        {p.seconds > 0 && <div><dt>{t('Duration')}</dt><dd>{p.seconds.toFixed(1)} s</dd></div>}
      </dl>
      {p.protocols.length > 0 && <><h4 className="sv-h">{t('Protocols')}</h4>{list(p.protocols)}</>}
      {p.talkers.length > 0 && <><h4 className="sv-h">{t('Top conversations')}</h4>{list(p.talkers)}</>}
      <p className="fv-note fv-note--sm">{t('Only capture metadata is shown. Packet contents are never decoded or replayed.')}</p>
    </div>
  )
}

function Log({ text }: { text: string }) {
  const { t } = useI18n()
  const log = useMemo(() => parseLog(text), [text])
  const [level, setLevel] = useState('')
  const [q, setQ] = useState('')
  const rows = log.entries.filter((e) => (!level || e.level === level) && (!q || e.text.toLowerCase().includes(q.toLowerCase())))
  return (
    <div className="sv">
      <div className="sv-chips">{Object.entries(log.levels).sort((a, b) => b[1] - a[1]).map(([l, n]) => <Chip key={l} label={l} n={n} tone={tone(l)} on={level === l} onClick={() => setLevel(level === l ? '' : l)} />)}</div>
      <div className="fv-tools"><input type="search" className="fv-qin" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Filter lines')} aria-label={t('Filter lines')} /><span className="mono fv-count">{log.lines.toLocaleString('en-US')} {t('lines')}</span></div>
      <ol className="sv-log" dir="ltr">{rows.slice(0, 500).map((e) => <li key={e.n} className={`sv-log__l sv-log__l--${tone(e.level)}`} value={e.n}>{e.text}</li>)}</ol>
      {log.shown < log.lines && <p className="fv-note fv-note--sm">{t('Showing the first {n} entries.', { n: log.shown })}</p>}
    </div>
  )
}

export function SecurityView({ name, text, bytes, kind }: { name: string; text?: string; bytes?: Uint8Array; kind?: SecKind }) {
  const { t } = useI18n()
  const k = kind ?? sniffSecurity(name, text ?? '')
  const src = text ?? (bytes ? new TextDecoder().decode(bytes.subarray(0, 12 * 1024 * 1024)) : '')
  if (k === 'pcap') return <Pcap bytes={bytes} />
  if (k === 'evtx') return <p className="fv-note"><ShieldAlert size={15} /> {t('Windows event logs are binary. Export the events to CSV or XML to read them here.')}</p>
  if (k === 'sarif') return <Sarif text={src} />
  if (k === 'har') return <Har text={src} />
  if (k === 'nmap') return <Nmap text={src} />
  if (k === 'nessus') return <Nessus text={src} />
  if (k === 'log') return <Log text={src} />
  return <p className="fv-note">{t('Nothing to show.')}</p>
}
