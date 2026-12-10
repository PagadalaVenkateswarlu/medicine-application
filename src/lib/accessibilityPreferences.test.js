import assert from 'node:assert/strict'
import test from 'node:test'
import {
  adjustTextScale,
  DEFAULT_ACCESSIBILITY_PREFERENCES,
  normalizeTextScale,
  TEXT_SCALE_MAX,
  TEXT_SCALE_MIN,
} from './accessibilityPreferences.js'

test('text scale is normalized to supported ten-percent steps', () => {
  assert.equal(normalizeTextScale(null), 100)
  assert.equal(normalizeTextScale('145'), 150)
  assert.equal(normalizeTextScale('invalid'), 100)
  assert.equal(normalizeTextScale(500), TEXT_SCALE_MAX)
  assert.equal(normalizeTextScale(10), TEXT_SCALE_MIN)
})

test('text-size controls stop at the supported minimum and maximum', () => {
  assert.equal(adjustTextScale(TEXT_SCALE_MIN, -1), TEXT_SCALE_MIN)
  assert.equal(adjustTextScale(TEXT_SCALE_MAX, 1), TEXT_SCALE_MAX)
  assert.equal(adjustTextScale(100, 1), 110)
  assert.equal(adjustTextScale(100, -1), 90)
})

test('accessibility preferences start at defaults on every page load', () => {
  assert.deepEqual(DEFAULT_ACCESSIBILITY_PREFERENCES, {
    highContrast: false,
    textScale: 100,
  })
})
