import {
  getCountries,
  getCountryCallingCode,
  parsePhoneNumberFromString,
} from 'libphonenumber-js'

const countryNames = new Intl.DisplayNames(['en'], { type: 'region' })

export const phoneCountryOptions = getCountries()
  .map((countryCode) => ({
    countryCode,
    name: countryNames.of(countryCode) || countryCode,
    callingCode: `+${getCountryCallingCode(countryCode)}`,
  }))
  .sort((left, right) => left.name.localeCompare(right.name))

export function normalizePhoneNumber(countryCode, phoneNumber) {
  const parsed = parsePhoneNumberFromString(phoneNumber.trim(), countryCode)
  return parsed?.isPossible() ? parsed.number : ''
}
