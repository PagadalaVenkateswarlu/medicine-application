import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import test from 'node:test'
import { FEATURE_PHOTOS, QUICK_ORDER_PHOTOS } from './featurePhotoCatalog.js'

test('feature photos are local, bundled, and have descriptive alt text', () => {
  for (const [key, photo] of Object.entries(FEATURE_PHOTOS)) {
    assert.ok(photo.alt.length > 10, `${key} should describe the photo`)
    assert.ok(existsSync(new URL(`../../public${photo.src}`, import.meta.url)), `${key} image should be bundled`)
  }
})

test('every quick-order route maps to an available feature photo', () => {
  assert.deepEqual(Object.keys(QUICK_ORDER_PHOTOS).sort(), ['call', 'prescription', 'search', 'whatsapp'])
  for (const [route, photoKey] of Object.entries(QUICK_ORDER_PHOTOS)) {
    assert.ok(FEATURE_PHOTOS[photoKey], `${route} should map to a known photo`)
  }
})
