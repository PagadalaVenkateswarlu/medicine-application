import assert from 'node:assert/strict'
import test from 'node:test'
import { resolveThemePreference } from './themePreference.js'

test('explicit theme preference takes precedence over system theme', () => {
  assert.equal(resolveThemePreference('light', true), 'light')
  assert.equal(resolveThemePreference('dark', false), 'dark')
})

test('theme follows the system when there is no explicit preference', () => {
  assert.equal(resolveThemePreference(null, true), 'dark')
  assert.equal(resolveThemePreference(null, false), 'light')
})
