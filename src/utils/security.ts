/** Structured views of security / network artefacts (SARIF, HAR, Nmap, Nessus, PCAP metadata, logs). Parsing only: nothing is executed, replayed or rendered as HTML. */
export interface Finding { level: string; rule: string; message: string; where: string }
export interface SarifSummary { tool: string; counts: Record<string, number>; findings: Finding[]; total: number }
export interface HarEntry { method: string; url: string; status: number; time: number; size: number }
export interface HarSummary { total: number; creator: string; status: Record<string, number>; hosts: [string, number][]; slow: HarEntry[]; failed: HarEntry[] }
export interface NmapHost { addr: string; state: string; ports: { port: string; service: string }[] }
export interface NessusSummary { hosts: string[]; counts: Record<string, number>; issues: { severity: string; name: string; plugin: string; hosts: number }[] }
export interface PcapSummary { format: string; link: string; packets: number; bytes: number; seconds: number; protocols: [string, number][]; talkers: [string, number][] }
export interface LogSummary { lines: number; levels: Record<string, number>; entries: { n: number; level: string; text: string }[]; shown: number }

const cut = (s: unknown, n = 220) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t }

export function parseSarif(text: string): SarifSummary | null {
  try {
    const s = JSON.parse(text) as { runs?: { tool?: { driver?: { name?: string } }; results?: { ruleId?: string; level?: string; message?: { text?: string }; locations?: { physicalLocation?: { artifactLocation?: { uri?: string }; region?: { startLine?: number } } }[] }[] }[] }
    if (!Array.isArray(s.runs)) return null
    const counts: Record<string, number> = {}
    const findings: Finding[] = []
    let total = 0
    for (const run of s.runs) for (const r of run.results ?? []) {
      total++
      const level = r.level ?? 'warning'
      counts[level] = (counts[level] ?? 0) + 1
      if (findings.length < 500) { const loc = r.locations?.[0]?.physicalLocation; findings.push({ level, rule: r.ruleId ?? '?', message: cut(r.message?.text), where: `${loc?.artifactLocation?.uri ?? ''}${loc?.region?.startLine ? `:${loc.region.startLine}` : ''}` }) }
    }
    return { tool: s.runs.map((r) => r.tool?.driver?.name).filter(Boolean).join(', ') || 'unknown tool', counts, findings, total }
  } catch { return null }
}

/** Query strings can hold tokens: only their keys are kept. Headers, cookies and bodies are never read. */
const safeUrl = (u: string) => { try { const x = new URL(u); const keys = [...x.searchParams.keys()]; return `${x.origin}${x.pathname}${keys.length ? ` ?${keys.join('&')}=…` : ''}` } catch { return cut(u, 120) } }

export function parseHar(text: string): HarSummary | null {
  try {
    const har = JSON.parse(text) as { log?: { creator?: { name?: string }; entries?: { time?: number; request?: { method?: string; url?: string }; response?: { status?: number; bodySize?: number } }[] } }
    const entries = har.log?.entries
    if (!Array.isArray(entries)) return null
    const list: HarEntry[] = entries.map((e) => ({ method: e.request?.method ?? '?', url: safeUrl(e.request?.url ?? ''), status: e.response?.status ?? 0, time: e.time ?? 0, size: Math.max(0, e.response?.bodySize ?? 0) }))
    const status: Record<string, number> = {}, hosts = new Map<string, number>()
    entries.forEach((e, i) => {
      const s = list[i].status; status[`${Math.floor(s / 100)}xx`] = (status[`${Math.floor(s / 100)}xx`] ?? 0) + 1
      try { const h = new URL(e.request?.url ?? '').host; hosts.set(h, (hosts.get(h) ?? 0) + 1) } catch { /* skip */ }
    })
    return { total: list.length, creator: har.log?.creator?.name ?? '', status, hosts: [...hosts].sort((a, b) => b[1] - a[1]).slice(0, 10), slow: [...list].sort((a, b) => b.time - a.time).slice(0, 10), failed: list.filter((e) => e.status >= 400 || e.status === 0).slice(0, 30) }
  } catch { return null }
}

const xa = (tag: string, n: string) => new RegExp(`\\s${n}="([^"]*)"`).exec(tag)?.[1] ?? ''

export function parseNmap(text: string): NmapHost[] | null {
  if (/<nmaprun[\s>]/.test(text)) {
    return [...text.matchAll(/<host[\s>][\s\S]*?<\/host>/g)].slice(0, 300).map((h) => ({
      addr: xa(/<address [^>]*>/.exec(h[0])?.[0] ?? '', 'addr'), state: xa(/<status [^>]*>/.exec(h[0])?.[0] ?? '', 'state'),
      ports: [...h[0].matchAll(/<port [^>]*>[\s\S]*?<\/port>/g)].filter((p) => /<state [^>]*state="open"/.test(p[0])).map((p) => { const head = p[0].split('>')[0]; const sv = /<service [^>]*>/.exec(p[0])?.[0] ?? ''; return { port: `${xa(head, 'portid')}/${xa(head, 'protocol')}`, service: [xa(sv, 'name'), xa(sv, 'product'), xa(sv, 'version')].filter(Boolean).join(' ') } }),
    }))
  }
  if (/^Host: .*Ports:/m.test(text)) {
    return text.split('\n').filter((l) => l.startsWith('Host:')).slice(0, 300).map((l) => {
      const addr = /^Host:\s+(\S+)/.exec(l)?.[1] ?? ''
      const ports = (/Ports:\s*(.*?)(?:\t|$)/.exec(l)?.[1] ?? '').split(/,\s*/).map((p) => p.split('/')).filter((p) => p[1] === 'open').map((p) => ({ port: `${p[0]}/${p[2]}`, service: [p[4], p[6]].filter(Boolean).join(' ') }))
      return { addr, state: 'up', ports }
    })
  }
  const hosts = [...text.matchAll(/Nmap scan report for (\S+)[\s\S]*?(?=Nmap scan report for|$)/g)]
  return hosts.length ? hosts.slice(0, 300).map((h) => ({ addr: h[1], state: 'up', ports: [...h[0].matchAll(/^(\d+\/\w+)\s+open\s+(.*)$/gm)].map((p) => ({ port: p[1], service: p[2].trim() })) })) : null
}

export function parseNessus(text: string): NessusSummary | null {
  if (!/<NessusClientData_v2/.test(text)) return null
  const sev: Record<string, string> = { 0: 'info', 1: 'low', 2: 'medium', 3: 'high', 4: 'critical' }
  const hosts = [...text.matchAll(/<ReportHost name="([^"]*)"[\s\S]*?<\/ReportHost>/g)]
  const counts: Record<string, number> = {}, issues = new Map<string, { severity: string; name: string; plugin: string; hosts: number }>()
  for (const h of hosts) for (const it of h[0].matchAll(/<ReportItem [^>]*>/g)) {
    const s = sev[xa(it[0], 'severity')] ?? '?'
    counts[s] = (counts[s] ?? 0) + 1
    if (s === 'info') continue
    const k = `${xa(it[0], 'pluginID')}`
    const cur = issues.get(k) ?? { severity: s, name: xa(it[0], 'pluginName'), plugin: k, hosts: 0 }
    cur.hosts++; issues.set(k, cur)
  }
  const order = ['critical', 'high', 'medium', 'low']
  return { hosts: hosts.map((h) => h[1]).slice(0, 200), counts, issues: [...issues.values()].sort((a, b) => order.indexOf(a.severity) - order.indexOf(b.severity) || b.hosts - a.hosts).slice(0, 100) }
}

const IP_PROTO: Record<number, string> = { 1: 'ICMP', 6: 'TCP', 17: 'UDP', 47: 'GRE', 50: 'ESP', 58: 'ICMPv6' }
const LINK: Record<number, string> = { 0: 'BSD loopback', 1: 'Ethernet', 101: 'Raw IP', 113: 'Linux cooked', 127: '802.11 radiotap', 228: 'IPv4', 229: 'IPv6' }

/** Capture metadata only (packet count, duration, protocol mix). Payloads are never decoded, rendered or replayed. */
export function parsePcap(buf: Uint8Array): PcapSummary | null {
  if (buf.length < 24) return null
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
  const magic = dv.getUint32(0, true)
  if (magic === 0x0a0d0d0a) {
    let p = 0, packets = 0, bytes = 0; const links: number[] = []
    while (p + 12 <= buf.length) { const type = dv.getUint32(p, true), len = dv.getUint32(p + 4, true); if (len < 12 || p + len > buf.length) break; if (type === 1) links.push(dv.getUint16(p + 8, true)); else if (type === 6) { packets++; bytes += dv.getUint32(p + 20, true) } else if (type === 3) { packets++; bytes += dv.getUint32(p + 8, true) } p += len; if (packets > 3_000_000) break }
    return { format: 'pcapng', link: links.map((l) => LINK[l] ?? String(l)).join(', '), packets, bytes, seconds: 0, protocols: [], talkers: [] }
  }
  const le = magic === 0xa1b2c3d4 || magic === 0xa1b23c4d
  if (!le && magic !== 0xd4c3b2a1 && magic !== 0x4d3cb2a1) return null
  const nano = magic === 0xa1b23c4d || magic === 0x4d3cb2a1
  const u32 = (o: number) => dv.getUint32(o, le)
  const link = u32(20)
  let p = 24, n = 0, bytes = 0, first = 0, last = 0
  const protos = new Map<string, number>(), talk = new Map<string, number>()
  while (p + 16 <= buf.length && n < 500_000) {
    const ts = u32(p) + u32(p + 4) / (nano ? 1e9 : 1e6), incl = u32(p + 8)
    if (incl > 262144 || p + 16 + incl > buf.length) break
    if (!n) first = ts
    last = ts; n++; bytes += incl
    if (link === 1 && incl >= 34 && dv.getUint16(p + 16 + 12, false) === 0x0800) {
      const o = p + 16 + 14, pr = IP_PROTO[buf[o + 9]] ?? `proto ${buf[o + 9]}`
      protos.set(pr, (protos.get(pr) ?? 0) + 1)
      const pair = `${[...buf.subarray(o + 12, o + 16)].join('.')} → ${[...buf.subarray(o + 16, o + 20)].join('.')}`
      talk.set(pair, (talk.get(pair) ?? 0) + 1)
    }
    p += 16 + incl
  }
  const top = (m: Map<string, number>) => [...m].sort((a, b) => b[1] - a[1]).slice(0, 10)
  return { format: 'pcap', link: LINK[link] ?? String(link), packets: n, bytes, seconds: last - first, protocols: top(protos), talkers: top(talk) }
}

const LEVEL = /\b(FATAL|CRITICAL|ERROR|ERR|WARN(?:ING)?|INFO|DEBUG|TRACE|NOTICE)\b/i
export function parseLog(text: string, max = 1000): LogSummary {
  const all = text.split(/\r?\n/)
  const levels: Record<string, number> = {}
  const entries: LogSummary['entries'] = []
  all.forEach((line, i) => {
    if (!line.trim()) return
    const raw = LEVEL.exec(line)?.[1]?.toUpperCase() ?? 'OTHER'
    const level = raw === 'ERR' ? 'ERROR' : raw === 'WARNING' ? 'WARN' : raw === 'CRITICAL' ? 'FATAL' : raw
    levels[level] = (levels[level] ?? 0) + 1
    if (entries.length < max) entries.push({ n: i + 1, level, text: line.length > 400 ? `${line.slice(0, 400)}…` : line })
  })
  return { lines: all.length, levels, entries, shown: entries.length }
}
