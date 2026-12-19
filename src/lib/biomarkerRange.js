const biomarkerDefinitions = {
  hba1c: {
    label: 'HbA1c',
    names: ['hba1c', 'a1c', 'glycatedhemoglobin'],
  },
  glucose: {
    label: 'Glucose',
    names: [
      'glucose',
      'bloodglucose',
      'fastingbloodglucose',
      'postprandialbloodglucose',
      'randombloodglucose',
      'fastingbloodsugar',
    ],
  },
  egfr: {
    label: 'eGFR',
    names: ['egfr', 'estimatedglomerularfiltrationrate'],
  },
  ldl: {
    label: 'LDL',
    names: ['ldl', 'ldlcholesterol', 'lowdensitylipoprotein'],
  },
}

function normalizeName(value) {
  return String(value || '').toLowerCase().replaceAll(/[^a-z0-9]/g, '')
}

function parseMeasurement(value) {
  const match = String(value ?? '').match(/^\s*(-?\d+(?:\.\d+)?)\s*(?:[a-zA-Z/µμ%]*)\s*$/)
  return match ? Number(match[1]) : null
}

export function parseReferenceInterval(value) {
  const match = String(value || '').match(/^\s*(-?\d+(?:\.\d+)?)\s*(?:-|–|—|to)\s*(-?\d+(?:\.\d+)?)\s*(?:[a-zA-Z/µμ%]*)\s*$/i)
  if (!match) return null
  const low = Number(match[1])
  const high = Number(match[2])
  return Number.isFinite(low) && Number.isFinite(high) && low < high
    ? { low, high }
    : null
}

export function findLatestBiomarkerTests(tests, targetKeys) {
  return targetKeys.map((key) => {
    const definition = biomarkerDefinitions[key]
    if (!definition) return { key, label: key, test: null }
    const test = tests.find((entry) => definition.names.includes(normalizeName(entry.name))) || null
    return { key, label: definition.label, test }
  })
}

export function buildBiomarkerRangeModel(test) {
  const interval = parseReferenceInterval(test?.reference_range)
  const value = parseMeasurement(test?.value)
  if (!interval || value === null) return null

  const status = test.critical === true
    ? 'critical'
    : String(test.status || '').toLowerCase()
  const statusDetails = {
    below: { label: 'Below the report range', className: 'is-low' },
    above: { label: 'Above the report range', className: 'is-high' },
    in_range: { label: 'Within the report range', className: 'is-normal' },
    critical: { label: 'Critical flag printed on report', className: 'is-critical' },
  }[status] || { label: 'Status not classified', className: '' }

  const span = interval.high - interval.low
  const scaleMin = interval.low - span
  const scaleMax = interval.high + span
  const scaleWidth = scaleMax - scaleMin

  return {
    value,
    interval,
    markerPosition: Math.min(100, Math.max(0, ((value - scaleMin) / scaleWidth) * 100)),
    rangeStart: ((interval.low - scaleMin) / scaleWidth) * 100,
    rangeEnd: ((interval.high - scaleMin) / scaleWidth) * 100,
    statusLabel: statusDetails.label,
    statusClassName: statusDetails.className,
  }
}
