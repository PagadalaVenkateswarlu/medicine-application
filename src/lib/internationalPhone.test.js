import assert from 'node:assert/strict'
import test from 'node:test'
import { normalizePhoneNumber, phoneCountryOptions } from './internationalPhone.js'

test('phone country options include international regions and their calling codes', () => {
  assert.ok(phoneCountryOptions.length > 200)
  assert.deepEqual(
    phoneCountryOptions.find(({ countryCode }) => countryCode === 'IN'),
    { countryCode: 'IN', name: 'India', callingCode: '+91' },
  )
  assert.equal(
    phoneCountryOptions.find(({ countryCode }) => countryCode === 'US')?.callingCode,
    '+1',
  )
})

test('phone numbers are normalized to E.164 using the selected country', () => {
  assert.equal(normalizePhoneNumber('IN', '98765 43210'), '+919876543210')
  assert.equal(normalizePhoneNumber('US', '(415) 555-2671'), '+14155552671')
  assert.equal(normalizePhoneNumber('IN', '123'), '')
  assert.equal(normalizePhoneNumber('IN', '+1 415 555 2671'), '+14155552671')
})
