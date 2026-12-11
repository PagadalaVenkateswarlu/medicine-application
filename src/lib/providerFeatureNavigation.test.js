import assert from 'node:assert/strict'
import test from 'node:test'
import {
  customerTabs,
  featureCategories,
  getFeatureCategories,
  storeTabs,
} from './providerFeatureNavigation.js'

test('every customer and store feature tab appears in exactly one category', () => {
  for (const tabs of [customerTabs, storeTabs]) {
    const tabIds = tabs.map(([id]) => id)
    const groupedIds = getFeatureCategories(tabs).flatMap((category) => category.tabs)
    assert.equal(new Set(tabIds).size, tabIds.length)
    assert.deepEqual([...groupedIds].sort(), [...tabIds].sort())
    assert.equal(new Set(groupedIds).size, groupedIds.length)
  }
})

test('each feature category and feature identifier is unique', () => {
  assert.equal(new Set(featureCategories.map(({ id }) => id)).size, featureCategories.length)
  const allCategoryTabIds = featureCategories.flatMap(({ tabs }) => tabs)
  assert.equal(new Set(allCategoryTabIds).size, allCategoryTabIds.length)
})
