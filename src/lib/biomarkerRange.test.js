import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildBiomarkerRangeModel,
  findLatestBiomarkerTests,
  parseReferenceInterval,
} from './biomarkerRange.js'

test('parses only an explicit numeric report interval', () => {
  assert.deepEqual(parseReferenceInterval('4.0 - 6.0 %'), { low: 4, high: 6 })
  assert.deepEqual(parseReferenceInterval('4–6'), { low: 4, high: 6 })
  assert.equal(parseReferenceInterval('Not provided'), null)
  assert.equal(parseReferenceInterval('greater than 5'), null)
})

test('uses the latest matching report name and its printed status', () => {
  const tests = [
    { name: 'HbA1c', value: '6.1', reference_range: '4.0-6.0', status: 'above' },
    { name: 'Glycated Hemoglobin', value: '5.4', reference_range: '4.0-6.0', status: 'in_range' },
  ]
  const [{ test: latest }] = findLatestBiomarkerTests(tests, ['hba1c'])
  const model = buildBiomarkerRangeModel(latest)

  assert.equal(latest.value, '6.1')
  assert.equal(model.statusLabel, 'Above the report range')
  assert.equal(model.statusClassName, 'is-high')
  assert.ok(Math.abs(model.markerPosition - 68.3333333333) < 0.0001)
})

test('does not classify a result without a parseable source range', () => {
  assert.equal(buildBiomarkerRangeModel({
    value: '126',
    status: 'above',
    reference_range: null,
  }), null)
})

test('only an explicit critical report flag gets the critical color', () => {
  const model = buildBiomarkerRangeModel({
    value: '5',
    status: 'in_range',
    reference_range: '4-6',
    critical: true,
  })
  assert.equal(model.statusClassName, 'is-critical')
})
