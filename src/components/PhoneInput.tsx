import { useMemo } from 'react'
import { ChevronDown } from 'lucide-react'
import type { CountryCode } from 'libphonenumber-js/mobile'

import { Field } from './forms'
import { useI18n } from '../i18n'
import { countryOptions, latinDigits, type PhoneValue } from '../utils/phone'

/** Country code + mobile number. The native <select> gives each phone its own picker and full keyboard support. */
export function PhoneInput({ value, onChange, error }: { value: PhoneValue; onChange: (v: PhoneValue) => void; error?: string }) {
  const { t, locale } = useI18n()
  const options = useMemo(() => countryOptions(locale), [locale])
  const dial = options.find((o) => o.code === value.country)?.dial
  return (
    <Field label={t('Mobile number')} error={error} hint={t('Only you can see it.')}>
      {(p) => (
        <div className="phone">
          <span className="input phone__cc" style={{ width: 'auto', padding: 0 }}>
            <span className="phone__face" aria-hidden="true">{value.country} <bdi>{dial}</bdi> <ChevronDown size={14} /></span>
            <select aria-label={t('Country code')} autoComplete="tel-country-code" value={value.country} onChange={(e) => onChange({ ...value, country: e.target.value as CountryCode })}>
              {options.map((o) => <option key={o.code} value={o.code}>{`${o.name} (${o.dial})`}</option>)}
            </select>
          </span>
          <input {...p} className="input phone__num" type="tel" inputMode="tel" autoComplete="tel-national" dir="ltr" maxLength={20}
            placeholder={value.country === 'EG' ? '01X XXXX XXXX' : undefined} value={value.number}
            onChange={(e) => onChange({ ...value, number: latinDigits(e.target.value).replace(/[^\d+\s()-]/g, '') })} />
        </div>
      )}
    </Field>
  )
}
