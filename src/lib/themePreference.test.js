import assert from 'node:assert/strict'
import test from 'node:test'
import {
  applyPaletteToDocument,
  applyThemeToDocument,
  resolveThemePreference,
} from './themePreference.js'

test('explicit theme preference takes precedence over system theme', () => {
  assert.equal(resolveThemePreference('light', true), 'light')
  assert.equal(resolveThemePreference('dark', false), 'dark')
})

test('theme follows the system when there is no explicit preference', () => {
  assert.equal(resolveThemePreference(null, true), 'dark')
  assert.equal(resolveThemePreference(null, false), 'light')
})

function withDocument(callback) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'document')
  const classes = new Set()
  const root = {
    classList: {
      toggle(name, force) {
        if (force) classes.add(name)
        else classes.delete(name)
      },
    },
    dataset: {},
    style: {},
  }
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { documentElement: root } })
  try {
    callback({ classes, root })
  } finally {
    if (previous) Object.defineProperty(globalThis, 'document', previous)
    else delete globalThis.document
  }
}

test('theme changes apply the same document color scheme for light and dark', () => {
  withDocument(({ classes, root }) => {
    applyThemeToDocument('dark')
    assert.equal(classes.has('dark-theme'), true)
    assert.equal(root.dataset.theme, 'dark')
    assert.equal(root.style.colorScheme, 'dark')

    applyThemeToDocument('light')
    assert.equal(classes.has('dark-theme'), false)
    assert.equal(root.dataset.theme, 'light')
    assert.equal(root.style.colorScheme, 'light')
  })
})

test('palette changes apply one validated accent class at the document root', () => {
  withDocument(({ classes, root }) => {
    applyPaletteToDocument('ocean')
    assert.equal(root.dataset.palette, 'ocean')
    assert.equal(classes.has('palette-ocean'), true)
    assert.equal(classes.has('palette-sage'), false)

    applyPaletteToDocument('unknown')
    assert.equal(root.dataset.palette, 'sage')
    assert.equal(classes.has('palette-sage'), true)
    assert.equal(classes.has('palette-ocean'), false)
  })
})
