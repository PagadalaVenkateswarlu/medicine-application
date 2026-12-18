import assert from 'node:assert/strict'
import test from 'node:test'
import {
  customerTabs,
  featureCategories,
  getFeatureCategories,
  storeFeedbackWorkspaceGroup,
  storeStagingWorkspaceGroup,
  storeWorkspaceGroups,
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

test('store workspace groups cover dashboard sections once', () => {
  const ids = storeWorkspaceGroups.map(({ id }) => id)
  const groupedLabels = storeWorkspaceGroups.flatMap(({ items }) => items.map(([label]) => label))

  assert.equal(new Set(ids).size, ids.length)
  assert.equal(new Set(groupedLabels).size, groupedLabels.length)
  assert.equal(storeWorkspaceGroups.length, 5)
  assert.ok(storeWorkspaceGroups.every(({ description, icon }) => description && icon))
  assert.deepEqual(storeWorkspaceGroups.map(({ label }) => label), [
    'Counter & Orders',
    'Inventory & FEFO',
    'H1 & Safety Logs',
    'Forecast & AI',
    'Store Profile',
  ])
  const primaryLabels = storeWorkspaceGroups.flatMap(({ items }) => items.map(([label]) => label))
  assert.ok(!primaryLabels.includes('Pharmacy OS'))
  assert.ok(primaryLabels.includes('Feature status'))
})

test('pharmacy OS is an organized single-page test workspace for the main dashboard', () => {
  assert.equal(storeStagingWorkspaceGroup.id, 'pharmacy_os')
  assert.equal(storeStagingWorkspaceGroup.label, 'Staging & AI Lab')
  assert.deepEqual(storeStagingWorkspaceGroup.items, [['Pharmacy services & operations', 'spark']])
})

test('feedback is available as a dedicated dashboard workspace tab', () => {
  assert.equal(storeFeedbackWorkspaceGroup.id, 'feedback')
  assert.equal(storeFeedbackWorkspaceGroup.label, 'Feedback')
  assert.deepEqual(storeFeedbackWorkspaceGroup.items, [['Share feedback', 'chat']])
})
