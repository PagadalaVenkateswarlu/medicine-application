import assert from 'node:assert/strict'
import test from 'node:test'
import { findExactGenericPriceComparison, getExactSaltCostBreakdown, groupExactCatalogListings } from './catalogPriceComparison.js'

function makeStore(id, medicine, options = {}) {
  return {
    id,
    name: `Pharmacy ${id}`,
    region: options.region || 'Hyderabad',
    distance_km: options.distanceKm,
    demo_only: options.demoOnly || false,
    medicines: [medicine],
  }
}

test('builds a real listed-price cost breakdown without manufacturing assumptions', () => {
  const breakdown = getExactSaltCostBreakdown({
    sourcePrice: 100,
    alternativePrice: 60,
  })
  assert.deepEqual(breakdown, {
    branded: 100,
    generic: 60,
    retailMarkupAmount: 40,
    brandedShare: 62,
    genericShare: 38,
    savingsPercent: 40,
  })
})

function makeMedicine(overrides = {}) {
  return {
    id: 1,
    name: 'Paracetamol 500 mg',
    generic: 'Paracetamol',
    brand: 'Sample',
    company: 'Example Labs',
    strength: '500 mg',
    dosage_form: 'Tablet',
    route: 'Oral',
    price: '12.50',
    available: true,
    ...overrides,
  }
}

test('groups exact listed products across pharmacies and sorts available prices first', () => {
  const comparisons = groupExactCatalogListings([
    makeStore('store-a', makeMedicine({ price: '16.00' })),
    makeStore('store-b', makeMedicine({
      id: 2,
      name: ' paracetamol   500 mg ',
      dosage_form: 'tablet',
      price: '10.00',
      available: false,
    })),
    makeStore('store-c', makeMedicine({ id: 3, price: '11.00' }), { demoOnly: true }),
  ])

  assert.equal(comparisons.length, 1)
  assert.deepEqual(comparisons[0].listings.map((listing) => listing.storeId), ['store-c', 'store-a', 'store-b'])
  assert.equal(comparisons[0].listings[0].price, 11)
  assert.equal(comparisons[0].listings[2].available, false)
  assert.equal(comparisons[0].listings[0].demoOnly, true)
})

test('does not group similar names, mismatched strengths, forms, or AI-assisted matches', () => {
  const comparisons = groupExactCatalogListings([
    makeStore('store-a', makeMedicine()),
    makeStore('store-b', makeMedicine({ id: 2, strength: '650 mg' })),
    makeStore('store-c', makeMedicine({ id: 3, dosage_form: 'Capsule' })),
    makeStore('store-d', makeMedicine({ id: 4, brand: 'Different brand' })),
    makeStore('store-e', makeMedicine({ id: 5, name: 'Paracetamol 500 mg extended release' })),
    makeStore('store-f', makeMedicine({ id: 6, ai_assisted: true })),
  ])

  assert.deepEqual(comparisons, [])
})

test('requires structured strength and dosage form and skips ambiguous duplicate store listings', () => {
  const missingIdentity = groupExactCatalogListings([
    makeStore('store-a', makeMedicine({ strength: '' })),
    makeStore('store-b', makeMedicine({ strength: '' })),
  ])
  const duplicateStore = groupExactCatalogListings([
    {
      id: 'store-a',
      name: 'Pharmacy A',
      medicines: [makeMedicine(), makeMedicine({ id: 2, price: '9.00' })],
    },
    makeStore('store-b', makeMedicine({ id: 3 })),
  ])

  assert.deepEqual(missingIdentity, [])
  assert.deepEqual(duplicateStore, [])
})

test('preserves listings with missing or invalid prices without treating them as zero', () => {
  const comparisons = groupExactCatalogListings([
    makeStore('store-a', makeMedicine({ price: '' })),
    makeStore('store-b', makeMedicine({ id: 2, price: 'not-a-price' })),
  ])

  assert.equal(comparisons.length, 1)
  assert.deepEqual(comparisons[0].listings.map((listing) => listing.price), [null, null])
})

test('computes savings only from available exact generic, strength, form, and route listings', () => {
  const branded = makeMedicine({ id: 1, price: '100.00', brand: 'Brand A' })
  const exactGeneric = makeMedicine({ id: 2, price: '49.00', brand: '', name: 'Paracetamol 500 mg generic' })
  const stores = [
    makeStore('store-a', branded),
    makeStore('store-b', exactGeneric),
    makeStore('store-c', makeMedicine({ id: 3, price: '20.00', route: 'Topical' })),
    makeStore('store-d', makeMedicine({ id: 4, price: '10.00', available: false })),
  ]

  assert.deepEqual(findExactGenericPriceComparison(branded, stores), {
    sourcePrice: 100,
    alternativePrice: 49,
    savingsAmount: 51,
    savingsPercent: 51,
    alternativeName: 'Paracetamol 500 mg generic',
    alternativeStoreName: 'Pharmacy store-b',
    demoOnly: false,
  })
})

test('does not compare mismatched or cross-environment listings', () => {
  const source = makeMedicine({ id: 1, price: '100.00' })
  const stores = [
    makeStore('store-a', source),
    makeStore('store-b', makeMedicine({ id: 2, strength: '250 mg', price: '1.00' })),
    makeStore('demo-store', makeMedicine({ id: 3, price: '2.00' }), { demoOnly: true }),
  ]

  assert.equal(findExactGenericPriceComparison(source, stores), null)
  assert.equal(findExactGenericPriceComparison(makeMedicine({ strength: '' }), stores), null)
})
