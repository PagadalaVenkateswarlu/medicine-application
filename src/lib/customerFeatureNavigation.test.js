import assert from 'node:assert/strict'
import test from 'node:test'
import {
  customerNavigationPageIds,
  customerPageCategories,
  customerPageTabs,
  getCustomerCategoryForPage,
} from './customerFeatureNavigation.js'

test('every customer page is reachable through one feature category', () => {
  const pageIds = customerPageTabs.map(({ page }) => page)
  const groupedPageIds = customerPageCategories.flatMap(({ pages }) =>
    pages.map(({ page }) => page))

  assert.deepEqual([...groupedPageIds].sort(), [...pageIds].sort())
  assert.equal(new Set(pageIds).size, pageIds.length)
  assert.deepEqual([...customerNavigationPageIds].sort(), [...pageIds].sort())
})

test('diagnostic category pages stay under Care & AI Hub navigation', () => {
  assert.equal(getCustomerCategoryForPage('diagnostic-category').id, 'care')
})

test('customer navigation exposes the five task-oriented destinations', () => {
  assert.deepEqual(customerPageCategories.map(({ id }) => id), ['discover', 'orders', 'cabinet', 'care', 'account'])
  assert.equal(getCustomerCategoryForPage('requests').id, 'orders')
})
