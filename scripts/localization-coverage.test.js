import assert from 'node:assert/strict'
import test from 'node:test'
import { workspaceMessages } from '../src/lib/workspaceTranslations.js'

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

function isLocaleCatalog(value) {
  return value !== null
    && typeof value === 'object'
    && !Array.isArray(value)
    && value['en-IN'] !== null
    && typeof value['en-IN'] === 'object'
    && !Array.isArray(value['en-IN'])
}

for (const [name, path] of catalogModules) {
  test(`${name} translations cover every supported locale and message`, async () => {
    const module = await import(path)
    const catalogs = Object.values(module).filter(isLocaleCatalog)
    assert.equal(catalogs.length, 1, 'Expected one exported locale-to-message catalog.')
    const [catalog] = catalogs
    const preservedEnglishKeys = new Set(module.preservedEnglishKeys ?? [])
    assert.deepEqual(Object.keys(catalog).sort(), supportedLocales)

    const sourceKeys = Object.keys(catalog['en-IN']).sort()
    assert.ok(sourceKeys.length > 0, 'Expected source messages.')
    for (const locale of supportedLocales) {
      assert.deepEqual(Object.keys(catalog[locale]).sort(), sourceKeys, `Incomplete key coverage for ${locale}.`)
      for (const key of sourceKeys) {
        assert.equal(typeof catalog[locale][key], 'string', `Missing ${locale} translation for "${key}".`)
        assert.notEqual(catalog[locale][key].trim(), '', `Empty ${locale} translation for "${key}".`)
        if (locale !== 'en-IN' && catalog[locale][key] === key) {
          assert.ok(preservedEnglishKeys.has(key), `Untranslated ${locale} copy is not allowlisted: "${key}".`)
        }
      }
    }

    for (const key of sourceKeys) {
      assert.equal(catalog['en-IN'][key], key, `English source key must remain unchanged: "${key}".`)
    }

    if (name === 'compliance UI') {
      assert.ok(Array.isArray(module.preservedEnglishKeys), 'Expected a proper-name/technical-identifier allowlist.')
      for (const key of module.preservedEnglishKeys) {
        assert.ok(sourceKeys.includes(key), `Preserved English key is not a source key: "${key}".`)
      }

      const untranslatedCounts = Object.fromEntries(supportedLocales
        .filter((locale) => locale !== 'en-IN')
        .map((locale) => [
          locale,
          sourceKeys.filter((key) => (
            !module.preservedEnglishKeys.includes(key)
            && catalog[locale][key] === catalog['en-IN'][key]
          )).length,
        ]))
      const expectedCounts = Object.fromEntries(Object.keys(untranslatedCounts).map((locale) => [locale, 0]))
      assert.deepEqual(untranslatedCounts, expectedCounts, 'Non-English compliance values must not repeat English source text.')
    }
  })
}
