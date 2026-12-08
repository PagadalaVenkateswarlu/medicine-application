import assert from 'node:assert/strict'
import test from 'node:test'
import { workspaceMessages } from '../src/lib/workspaceTranslations.js'
import {
  commonUiTranslationMessageKeys,
  commonUiTranslationReviewStatus,
  commonUiTranslations,
} from '../src/lib/commonUiTranslations.js'
import {
  customerEntryUiTranslationMessageKeys,
  customerEntryUiTranslationReviewStatus,
  customerEntryUiTranslations,
} from '../src/lib/customerEntryUiTranslations.js'

const supportedLocales = Object.keys(workspaceMessages).sort()
const catalogModules = [
  ['workspace UI', '../src/lib/workspaceUiTranslations.js'],
  ['storefront UI', '../src/lib/storefrontUiTranslations.js'],
  ['operations UI', '../src/lib/operationsUiTranslations.js'],
  ['compliance UI', '../src/lib/complianceUiTranslations.js'],
]

test('shared locale labels cover all supported languages', () => {
  for (const locale of supportedLocales) {
    for (const key of [
      'Choose language',
      'Draft translations need fluent review.',
      'Pharmacy workspace',
      'Customer pharmacy directory',
    ]) {
      assert.equal(typeof workspaceMessages[locale][key], 'string', `Missing ${locale} translation for "${key}".`)
      assert.notEqual(workspaceMessages[locale][key].trim(), '', `Empty ${locale} translation for "${key}".`)
    }
  }
})

test('shared action labels have draft translations for every supported language', () => {
  assert.equal(commonUiTranslationReviewStatus, 'draft-needs-fluent-review')
  assert.deepEqual(Object.keys(commonUiTranslations).sort(), supportedLocales)
  for (const locale of supportedLocales) {
    for (const key of commonUiTranslationMessageKeys) {
      const value = commonUiTranslations[locale][key]
      assert.equal(typeof value, 'string', `Missing ${locale} translation for "${key}".`)
      assert.notEqual(value.trim(), '', `Empty ${locale} translation for "${key}".`)
      if (locale !== 'en-IN') assert.notEqual(value, key, `English fallback for ${locale}: "${key}".`)
    }
  }
})

test('customer entry copy has draft translations for every supported language', () => {
  assert.equal(customerEntryUiTranslationReviewStatus, 'draft-needs-fluent-review')
  assert.deepEqual(Object.keys(customerEntryUiTranslations).sort(), supportedLocales)
  assert.ok(!customerEntryUiTranslationMessageKeys.includes(
    'Location access is optional. Coordinates selected from your device or map are used only for this search and are not saved to your account. Google Maps may process place searches.',
  ))
  for (const locale of supportedLocales) {
    for (const key of customerEntryUiTranslationMessageKeys) {
      const value = customerEntryUiTranslations[locale][key]
      assert.equal(typeof value, 'string', `Missing ${locale} translation for "${key}".`)
      assert.notEqual(value.trim(), '', `Empty ${locale} translation for "${key}".`)
      if (locale !== 'en-IN') assert.notEqual(value, key, `English fallback for ${locale}: "${key}".`)
      const placeholders = (message) => [...message.matchAll(/\{[^}]+\}/g)].map(([placeholder]) => placeholder).sort()
      assert.deepEqual(placeholders(value), placeholders(key), `Placeholder mismatch for ${locale}: "${key}".`)
    }
  }
})

function isLocaleCatalog(value) {
  return value !== null
    && typeof value === 'object'
    && !Array.isArray(value)
    && value['en-IN'] !== null
    && typeof value['en-IN'] === 'object'
    && !Array.isArray(value['en-IN'])
}

for (const [name, path] of catalogModules) {
  test(`${name} catalog covers source keys and reports untranslated draft entries`, async (context) => {
    const module = await import(path)
    const catalogs = Object.values(module).filter(isLocaleCatalog)
    assert.equal(catalogs.length, 1, 'Expected one exported locale-to-message catalog.')
    const [catalog] = catalogs
    const preservedEnglishKeys = new Set(module.preservedEnglishKeys ?? [])
    assert.deepEqual(Object.keys(catalog).sort(), supportedLocales)

    const sourceKeys = Object.keys(catalog['en-IN']).sort()
    assert.ok(sourceKeys.length > 0, 'Expected source messages.')
    const gapCounts = {}
    for (const locale of supportedLocales) {
      assert.deepEqual(Object.keys(catalog[locale]).sort(), sourceKeys, `Incomplete key coverage for ${locale}.`)
      let untranslatedCount = 0
      let runtimeUntranslatedCount = 0
      for (const key of sourceKeys) {
        const value = catalog[locale][key]
        assert.ok(value === null || typeof value === 'string', `Invalid ${locale} translation value for "${key}".`)
        if (typeof value === 'string') {
          assert.notEqual(value.trim(), '', `Empty ${locale} translation for "${key}".`)
        }
        if (locale !== 'en-IN' && (value === null || value === key)) {
          if (value === key) {
            assert.ok(preservedEnglishKeys.has(key), `Untranslated ${locale} copy is not allowlisted: "${key}".`)
          } else if (!preservedEnglishKeys.has(key)) {
            untranslatedCount += 1
          }
          if (
            !preservedEnglishKeys.has(key)
            && typeof commonUiTranslations[locale]?.[key] !== 'string'
            && typeof customerEntryUiTranslations[locale]?.[key] !== 'string'
          ) {
            runtimeUntranslatedCount += 1
          }
        }
      }
      if (locale !== 'en-IN') gapCounts[locale] = { catalog: untranslatedCount, runtime: runtimeUntranslatedCount }
    }

    for (const key of sourceKeys) {
      assert.equal(catalog['en-IN'][key], key, `English source key must remain unchanged: "${key}".`)
    }

    for (const key of preservedEnglishKeys) {
      assert.ok(sourceKeys.includes(key), `Preserved English key is not a source key: "${key}".`)
    }

    const diagnosticCatalog = module.workspaceUiTranslationDiagnostics
      ?? module.storefrontUiUntranslatedKeyCounts
      ?? module.operationsUiTranslationDiagnostics
      ?? module.complianceUiUntranslatedKeyCounts
    assert.ok(diagnosticCatalog, 'Expected per-locale translation gap diagnostics.')
    for (const [locale, counts] of Object.entries(gapCounts)) {
      const reported = typeof diagnosticCatalog[locale] === 'number'
        ? diagnosticCatalog[locale]
        : diagnosticCatalog[locale]?.untranslatedKeyCount
      assert.equal(reported, counts.catalog, `Incorrect untranslated count for ${locale}.`)
      context.diagnostic(`${locale}: ${counts.runtime}/${sourceKeys.length} source messages lack an app translation`)
    }
  })
}
