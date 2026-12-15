/**
 * Person names: letters (Arabic or Latin, with accents / Arabic diacritics) separated by single spaces. No digits, no symbols.
 * The same character set is enforced in the database (`public.is_valid_person_name` in supabase/schema.sql), so a name that
 * passes here is always accepted by the server when a certificate is issued.
 */
const LETTERS =
  'A-Za-z\\u00C0-\\u00D6\\u00D8-\\u00F6\\u00F8-\\u024F' + // Latin + accented Latin
  '\\u0621-\\u063F\\u0641-\\u0652\\u0670-\\u06D3\\u06D5' // Arabic letters + diacritics (no digits, no punctuation, no tatweel)

const ONE_CHAR = new RegExp(`[${LETTERS}]`)
const NOT_ALLOWED = new RegExp(`[^${LETTERS} ]`, 'g')
const FULL = new RegExp(`^[${LETTERS}]+(?: [${LETTERS}]+)*$`)

export const NAME_MAX = 60
export const NAME_MIN_LETTERS = 2

/** Removes everything that is not a letter or a space and collapses runs of spaces (keeps a single trailing space while typing). */
export function sanitizeName(raw: string): string {
  return raw
    .normalize('NFC')
    .replace(/[‎‏‪-‮⁦-⁩]/g, '')
    .replace(NOT_ALLOWED, '')
    .replace(/ {2,}/g, ' ')
    .replace(/^ /, '')
    .slice(0, NAME_MAX)
}

/** Final form of a name: sanitized and trimmed. */
export const cleanName = (raw: string) => sanitizeName(raw).trim()

export type NameIssue = 'empty' | 'short' | 'chars'

/** null = the name is valid. */
export function nameIssue(raw: string): NameIssue | null {
  const v = raw.trim()
  if (!v) return 'empty'
  if (!FULL.test(v)) return 'chars'
  if ([...v].filter((c) => ONE_CHAR.test(c)).length < NAME_MIN_LETTERS) return 'short'
  return null
}

export const isValidName = (raw: string) => nameIssue(raw) === null
/** A name good enough to print on a certificate: at least two words (first + last name). */
export const isFullName = (raw: string) => isValidName(raw) && raw.trim().split(' ').length >= 2
