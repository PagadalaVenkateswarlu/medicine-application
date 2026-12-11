import assert from 'node:assert/strict'
import test from 'node:test'
import { getWhatsAppSupportUrl } from './supportContact.js'

test('builds a click-to-chat URL with a safely encoded draft message', () => {
  assert.equal(
    getWhatsAppSupportUrl('+91 98765-43210', 'Hello, is the store open?'),
    'https://wa.me/919876543210?text=Hello%2C%20is%20the%20store%20open%3F',
  )
})

test('supports Indian local phone formats and rejects invalid phone numbers', () => {
  assert.equal(getWhatsAppSupportUrl('98765 43210'), 'https://wa.me/919876543210')
  assert.equal(getWhatsAppSupportUrl('09876543210'), 'https://wa.me/919876543210')
  for (const number of [undefined, '', '12345', 'support 919876543210', '+00 98765 43210']) {
    assert.equal(getWhatsAppSupportUrl(number), '')
  }
})
