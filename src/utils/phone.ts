/** Mobile-number rules for every country (libphonenumber metadata, mobile ranges only). */
import { getCountries, getCountryCallingCode, parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js/mobile'

export interface PhoneValue { country: CountryCode; number: string }
export const EMPTY_PHONE: PhoneValue = { country: 'EG', number: '' }

/** Listed first in the picker. */
const FIRST: CountryCode[] = ['EG', 'SA', 'AE', 'KW', 'QA', 'BH', 'OM', 'JO', 'IQ', 'LB', 'PS', 'SY', 'YE', 'LY', 'SD', 'DZ', 'MA', 'TN']

/** Arabic-Indic (٠-٩) and Persian (۰-۹) digits, as typed on Arabic keyboards, become 0-9. */
export const latinDigits = (s: string) => s.replace(/[٠-٩۰-۹]/g, (d) => String(d.charCodeAt(0) & 0xf))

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
