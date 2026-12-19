import { buildBiomarkerRangeModel, findLatestBiomarkerTests } from '../lib/biomarkerRange'

function RangeBar({ label, test }) {
  const model = buildBiomarkerRangeModel(test)

  if (!test) {
    return <article className="health-hub-range-card">
      <strong>{label}</strong>
      <p>No confirmed report result found.</p>
    </article>
  }

  if (!model) {
    return <article className="health-hub-range-card">
      <strong>{label}</strong>
      <p className="tabular-clinical">{test.value || 'Value not recorded'} {test.unit || ''}</p>
      <small>No parseable report-provided reference interval; no classification is shown.</small>
    </article>
  }

  return <article className={`health-hub-range-card ${model.statusClassName}`}>
    <div className="health-hub-range-heading">
      <strong>{label}</strong>
      <span className="tabular-clinical">{test.value} {test.unit || ''}</span>
    </div>
    <div
      className="health-hub-range-track"
      role="img"
      aria-label={`${label}: ${model.statusLabel}; report reference range ${test.reference_range}`}
    >
      <span className="health-hub-range-low" style={{ width: `${model.rangeStart}%` }} />
      <span className="health-hub-range-normal" style={{ width: `${model.rangeEnd - model.rangeStart}%` }} />
      <span className="health-hub-range-high" />
      {model.statusClassName && <span className="health-hub-range-marker" style={{ left: `${model.markerPosition}%` }} />}
    </div>
    <div className="health-hub-range-legend" aria-hidden="true">
      <span>Low</span><span>Report range</span><span>High</span>
    </div>
    <div className="health-hub-range-meta">
      <span>{model.statusLabel}</span>
      <small>Printed range: {test.reference_range}</small>
    </div>
  </article>
}

export default function BiomarkerRangeBars({
  tests = [],
  targets,
  loading = false,
  error = '',
  note = '',
}) {
  const entries = findLatestBiomarkerTests(tests, targets)

  return (
    <section className="health-hub-range-section" aria-label="Lab report ranges">
      <div>
        <h3>Lab-reported ranges</h3>
        <p>Bars use the latest confirmed report's own reference interval. They are not a diagnosis.</p>
      </div>
      {loading && <p role="status">Loading confirmed report ranges…</p>}
      {error && <p className="health-hub-error" role="alert">{error}</p>}
      {note && !loading && <p role="note">{note}</p>}
      {!loading && !error && <div className="health-hub-range-grid">
        {entries.map(({ key, label, test }) => <RangeBar key={key} label={label} test={test} />)}
      </div>}
    </section>
  )
}
