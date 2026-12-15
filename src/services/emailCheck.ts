/**
 * Email validation for sign-up. Three layers, cheapest first:
 *   1. Strict syntax (RFC-style local part, real-looking domain + alphabetic TLD).
 *   2. Policy: no disposable/throwaway domains, and obvious typos of big providers ("gmial.com") are rejected with a suggestion.
 *   3. DNS: the domain must exist AND publish an MX record (i.e. it can actually receive mail), checked over DNS-over-HTTPS.
 * The final proof of ownership is still the confirmation email Supabase sends; this just stops fake addresses early.
 * Only sign-up runs the DNS layer. Log-in / reset only check syntax so existing users are never locked out by a network hiccup.
 */

export type EmailIssue =
  | 'syntax'        // not shaped like an email
  | 'typo'          // looks like a misspelt popular provider (see `suggestion`)
  | 'disposable'    // temp-mail service
  | 'no-domain'     // domain does not exist
  | 'no-mail'       // domain exists but cannot receive email

export type EmailCheck = { ok: true; email: string } | { ok: false; issue: EmailIssue; suggestion?: string }

const LOCAL_RE = /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/i
const LABEL_RE = /^(?!-)[a-z0-9-]{1,63}(?<!-)$/i
const TLD_RE = /^(?:[a-z]{2,24}|xn--[a-z0-9-]{2,59})$/i

export const normalizeEmail = (v: string) => v.trim().toLowerCase()

/** Strict syntax only (no network). */
export function isValidEmailSyntax(raw: string): boolean {
  const email = normalizeEmail(raw)
  if (email.length > 254) return false
  const at = email.lastIndexOf('@')
  if (at < 1) return false
  const local = email.slice(0, at)
  const domain = email.slice(at + 1)
  if (local.length > 64 || !LOCAL_RE.test(local)) return false
  if (domain.length > 253) return false
  const labels = domain.split('.')
  if (labels.length < 2) return false
  if (!labels.every((l) => LABEL_RE.test(l))) return false
  return TLD_RE.test(labels[labels.length - 1])
}

/* ───── popular providers + typo detection ───── */
const POPULAR = [
  'gmail.com', 'yahoo.com', 'outlook.com', 'hotmail.com', 'live.com', 'icloud.com', 'me.com', 'msn.com', 'aol.com',
  'proton.me', 'protonmail.com', 'yandex.com', 'mail.com', 'gmx.com', 'zoho.com', 'yahoo.co.uk', 'hotmail.co.uk',
]
/** Providers that always receive mail: skip the DNS round trip. */
const KNOWN_GOOD = new Set(POPULAR)

function distance(a: string, b: string): number {
  const m = a.length, n = b.length
  const d: number[][] = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)])
  for (let j = 0; j <= n; j++) d[0][j] = j
  for (let i = 1; i <= m; i++)
    for (let j = 1; j <= n; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
  return d[m][n]
}

/** Returns the popular domain the user probably meant, or undefined. */
export function suggestDomain(domain: string): string | undefined {
  if (KNOWN_GOOD.has(domain)) return undefined
  let best: string | undefined, bestD = 3
  for (const p of POPULAR) {
    const dist = distance(domain, p)
    if (dist < bestD && dist <= (p.length > 8 ? 2 : 1)) { best = p; bestD = dist }
  }
  return best
}

/* ───── disposable / throwaway domains (common ones; extend as needed) ───── */
const DISPOSABLE = new Set([
  'mailinator.com', 'guerrillamail.com', 'guerrillamail.net', 'guerrillamail.org', 'guerrillamail.biz', 'sharklasers.com', 'grr.la', 'guerrillamailblock.com',
  '10minutemail.com', '10minutemail.net', '10minemail.com', 'tempmail.com', 'temp-mail.org', 'temp-mail.io', 'tempmail.net', 'tempmailo.com', 'tempail.com',
  'throwawaymail.com', 'yopmail.com', 'yopmail.net', 'yopmail.fr', 'getnada.com', 'nada.email', 'trashmail.com', 'trashmail.net', 'trashmail.de',
  'dispostable.com', 'maildrop.cc', 'mailnesia.com', 'mintemail.com', 'mohmal.com', 'mytemp.email', 'fakeinbox.com', 'fakemail.net', 'emailondeck.com',
  'spamgourmet.com', 'mailcatch.com', 'mailtemp.net', 'tmpmail.org', 'tmpmail.net', 'burnermail.io', 'discard.email', 'discardmail.com', 'spambox.us',
  'moakt.com', 'tempinbox.com', 'inboxkitten.com', 'emailfake.com', 'fakemailgenerator.com', 'luxusmail.org', 'harakirimail.com', 'mailforspam.com',
  'owlymail.com', 'jetable.org', 'tempr.email', 'dropmail.me', 'minuteinbox.com', 'e4ward.com', 'mail.tm', 'gufum.com', 'byom.de', 'cs.email',
  'example.com', 'example.org', 'example.net', 'test.com', 'test.test', 'localhost.com', 'domain.com', 'email.com.test', 'mailinator2.com',
])
const isDisposable = (domain: string) => {
  const parts = domain.split('.')
  for (let i = 0; i < parts.length - 1; i++) if (DISPOSABLE.has(parts.slice(i).join('.'))) return true
  return false
}

/* ───── DNS-over-HTTPS (Cloudflare). Fails OPEN on network trouble so a flaky connection never blocks a real person. ───── */
const DOH = 'https://cloudflare-dns.com/dns-query'
type DohAnswer = { Status: number; Answer?: { type: number; data: string }[] }
const cache = new Map<string, 'ok' | 'no-domain' | 'no-mail'>()

async function dns(name: string, type: 'MX' | 'A' | 'AAAA'): Promise<DohAnswer> {
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), 4500)
  try {
    const res = await fetch(`${DOH}?name=${encodeURIComponent(name)}&type=${type}`, { headers: { accept: 'application/dns-json' }, signal: ctl.signal })
    if (!res.ok) throw new Error(`doh ${res.status}`)
    return (await res.json()) as DohAnswer
  } finally {
    clearTimeout(timer)
  }
}

async function domainCanReceiveMail(domain: string): Promise<'ok' | 'no-domain' | 'no-mail' | 'unknown'> {
  const hit = cache.get(domain)
  if (hit) return hit
  try {
    const mx = await dns(domain, 'MX')
    if (mx.Status === 3) { cache.set(domain, 'no-domain'); return 'no-domain' }   // NXDOMAIN: the domain does not exist
    const records = (mx.Answer ?? []).filter((r) => r.type === 15)
    // A "null MX" ("0 .") explicitly says "this domain accepts no email".
    const real = records.filter((r) => !/^\d+\s+\.?$/.test(r.data.trim()))
    if (real.length > 0) { cache.set(domain, 'ok'); return 'ok' }
    cache.set(domain, 'no-mail')
    return 'no-mail'
  } catch {
    return 'unknown'
  }
}

/** Full check used by sign-up. */
export async function verifyEmail(raw: string): Promise<EmailCheck> {
  const email = normalizeEmail(raw)
  if (!isValidEmailSyntax(email)) return { ok: false, issue: 'syntax' }
  const domain = email.slice(email.lastIndexOf('@') + 1)
  if (isDisposable(domain)) return { ok: false, issue: 'disposable' }
  const guess = suggestDomain(domain)
  if (guess) return { ok: false, issue: 'typo', suggestion: `${email.slice(0, email.lastIndexOf('@'))}@${guess}` }
  if (KNOWN_GOOD.has(domain)) return { ok: true, email }
  const dnsResult = await domainCanReceiveMail(domain)
  if (dnsResult === 'no-domain') return { ok: false, issue: 'no-domain' }
  if (dnsResult === 'no-mail') return { ok: false, issue: 'no-mail' }
  return { ok: true, email }
}

/** User-facing message keys (translated with t()). */
export const emailIssueMessage = (c: Extract<EmailCheck, { ok: false }>): { key: string; vars?: Record<string, string> } => {
  switch (c.issue) {
    case 'typo': return { key: 'Did you mean {email}?', vars: { email: c.suggestion ?? '' } }
    case 'disposable': return { key: 'Temporary email addresses are not accepted. Use your real email.' }
    case 'no-domain': return { key: 'This email domain does not exist. Check the spelling.' }
    case 'no-mail': return { key: 'This email domain cannot receive emails. Use a real email address.' }
    default: return { key: 'Enter a valid email address.' }
  }
}
