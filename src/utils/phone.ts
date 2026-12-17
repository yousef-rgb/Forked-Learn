/** Mobile-number rules for every country (libphonenumber metadata, mobile ranges only). */
import { getCountries, getCountryCallingCode, parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js/mobile'

export interface PhoneValue { country: CountryCode; number: string }
export const EMPTY_PHONE: PhoneValue = { country: 'EG', number: '' }

/** Listed first in the picker. */
const FIRST: CountryCode[] = ['EG', 'SA', 'AE', 'KW', 'QA', 'BH', 'OM', 'JO', 'IQ', 'LB', 'PS', 'SY', 'YE', 'LY', 'SD', 'DZ', 'MA', 'TN']

/** Arabic-Indic (٠-٩) and Persian (۰-۹) digits, as typed on Arabic keyboards, become 0-9. */
export const latinDigits = (s: string) => s.replace(/[٠-٩۰-۹]/g, (d) => String(d.charCodeAt(0) & 0xf))

/**
 * Well-formed but obviously made up: 01111111111, 01012345678, 01012121212… Judged on the last 8 digits.
 * Same rules as is_valid_phone() in the database. It cannot prove a number is real; only an SMS code can.
 */
export function isFakeNumber(e164: string): boolean {
  const tail = e164.slice(-8)
  return /(\d)\1{6}/.test(tail) // 7+ identical digits in a row
    || /^(\d\d)\1{3}$/.test(tail) || /^(\d{4})\1$/.test(tail) // a repeated block
    || '012345678901234567'.includes(tail) || '987654321098765432'.includes(tail) // counting up or down
}

/** The message to show under the field, or null when the number is acceptable. */
export function phoneError(value: PhoneValue): string | null {
  const e164 = toE164(value)
  if (!e164) return 'Enter a valid mobile number for the selected country.'
  return isFakeNumber(e164) ? 'This looks like a made-up number. Enter your real one.' : null
}

/** The number in E.164 form (+201012345678), or null when it is not a valid mobile number. */
export function toE164({ country, number }: PhoneValue): string | null {
  const parsed = parsePhoneNumberFromString(latinDigits(number).trim(), { defaultCountry: country, extract: false })
  return parsed?.isValid() ? parsed.number : null
}

export function fromE164(e164: string | null | undefined): PhoneValue {
  const parsed = e164 ? parsePhoneNumberFromString(e164) : undefined
  return parsed?.country ? { country: parsed.country, number: parsed.nationalNumber } : { ...EMPTY_PHONE, number: e164 ?? '' }
}

export interface CountryOption { code: CountryCode; dial: string; name: string }
export function countryOptions(locale: string): CountryOption[] {
  let names: Intl.DisplayNames | undefined
  try { names = new Intl.DisplayNames([locale], { type: 'region' }) } catch { /* very old browser: show the codes */ }
  const all = getCountries().map((code) => ({ code, dial: `+${getCountryCallingCode(code)}`, name: names?.of(code) ?? code }))
  const rank = (c: CountryCode) => { const i = FIRST.indexOf(c); return i < 0 ? FIRST.length : i }
  return all.sort((a, b) => rank(a.code) - rank(b.code) || a.name.localeCompare(b.name, locale))
}
