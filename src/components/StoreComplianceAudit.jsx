import { useEffect, useState } from 'react'
import { apiRequest } from '../lib/api'
import './AdvancedAiCards.css'

const demoData = {
  h1: {
    records: [{
      dispensing_date: null,
      patient_reference: 'DEMO-ORDER-001',
      prescriber_name: null,
      prescriber_registration_number: null,
      medicine_name: 'Synthetic H1 sample',
      batch_number: null,
      dispensed_quantity: 1,
      missing_fields: ['dispensing_date', 'prescriber_name', 'prescriber_registration_number', 'batch_number'],
      record_status: 'INCOMPLETE_SOURCE_DATA',
    }],
    export_status: 'INCOMPLETE_SOURCE_DATA',
    disclaimer: 'Synthetic demo. Not a statutory dispensing register.',
  },
  expiry: {
    items: [{
      sku_id: 'DEMO-SKU-001',
      medicine_name: 'Synthetic near-expiry sample',
      batch_number: null,
      expiry_date: '2027-01-15',
      days_until_expiry: 34,
      available_quantity: 12,
      actions: ['EXPIRING_SOON_RETURN_TO_DISTRIBUTOR', 'DO_NOT_DISPATCH_ONLINE'],
      batch_tracking_available: false,
    }],
    source_limitation: 'Synthetic demo; no live inventory or batch records were read.',
    disclaimer: 'Example operational flags only, not legal advice.',
  },
}

function escapeCsv(value) {
  return `"${String(value ?? '').replaceAll('"', '""')}"`
}

function exportRegister(records) {
  const columns = [
    'dispensing_date',
    'patient_reference',
    'prescriber_name',
    'prescriber_registration_number',
    'medicine_name',
    'batch_number',
    'dispensed_quantity',
    'record_status',
  ]
  const csv = [
    columns.join(','),
    ...records.map((record) => columns.map((column) => escapeCsv(record[column])).join(',')),
  ].join('\r\n')
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = 'h1-register-draft.csv'
  anchor.click()
  URL.revokeObjectURL(url)
}

export default function StoreComplianceAudit({ demoMode = false }) {
  const [data, setData] = useState(demoMode ? demoData : null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(!demoMode)

  useEffect(() => {
    if (demoMode) return undefined
    const controller = new AbortController()
    Promise.all([
      apiRequest('/api/store/compliance/h1-register', { signal: controller.signal }),
      apiRequest('/api/store/compliance/near-expiry-actions', { signal: controller.signal }),
    ])
      .then(([h1, expiry]) => setData({ h1, expiry }))
      .catch((cause) => {
        if (cause.name !== 'AbortError') setError(cause instanceof Error ? cause.message : 'Store compliance data could not be loaded.')
      })
      .finally(() => setLoading(false))
    return () => controller.abort()
  }, [demoMode])

  return (
    <section className="advanced-ai-card" aria-labelledby="store-compliance-title">
      <div className="advanced-ai-card-heading">
        <div>
          <span className="advanced-ai-eyebrow">OWNER WORKSPACE · SOURCE DATA LIMITATIONS APPLY</span>
          <h2 id="store-compliance-title">Dispensing & near-expiry review</h2>
        </div>
        {demoMode && <span className="advanced-ai-badge is-preview">Preview Mode</span>}
      </div>
      {loading && <p role="status">Loading owner-scoped audit records…</p>}
      {error && <p className="advanced-ai-error" role="alert">{error}</p>}
      {data && !loading && <>
        <section className="specialized-audit-section" aria-labelledby="h1-register-title">
          <div className="specialized-audit-heading">
            <div><h3 id="h1-register-title">Schedule H1 register draft</h3><span>{data.h1.export_status?.replaceAll('_', ' ')}</span></div>
          </div>
          {!data.h1.records?.length ? <p>No explicitly H1-tagged order items were found.</p> : (
            <div className="specialized-audit-table-wrap">
              <table className="specialized-audit-table">
                <thead><tr><th>Dispensed</th><th>Patient ref.</th><th>Medicine</th><th>Prescriber / reg.</th><th>Batch</th><th>Qty / status</th></tr></thead>
                <tbody>{data.h1.records.map((record, index) => <tr key={`${record.patient_reference}-${index}`}>
                  <td>{record.dispensing_date || 'Missing'}</td>
                  <td>{record.patient_reference}</td>
                  <td>{record.medicine_name || 'Missing'}</td>
                  <td>{[record.prescriber_name, record.prescriber_registration_number].filter(Boolean).join(' · ') || 'Missing'}</td>
                  <td>{record.batch_number || 'Missing'}</td>
                  <td>{record.dispensed_quantity ?? 'Missing'} · {record.record_status.replaceAll('_', ' ')}</td>
                </tr>)}</tbody>
              </table>
            </div>
          )}
          <div className="owner-analytics-action-footer">
            <button type="button" className="advanced-ai-secondary-button" disabled={!data.h1.records?.length} onClick={() => exportRegister(data.h1.records || [])}>Export CSV</button>
          </div>
          <p className="advanced-ai-disclaimer">{data.h1.disclaimer}</p>
        </section>
        <section className="specialized-audit-section" aria-labelledby="expiry-audit-title">
          <h3 id="expiry-audit-title">Near-expiry stock actions</h3>
          {!data.expiry.items?.length ? <p>No items matched the 180-day review window.</p> : <div className="specialized-feature-list">
            {data.expiry.items.map((item) => <article key={item.sku_id}>
              <strong>{item.medicine_name}</strong> · {item.days_until_expiry} days · {item.available_quantity} units
              <small>Batch: {item.batch_number || 'not tracked'} · {item.actions.map((action) => action.replaceAll('_', ' ')).join(' · ')}</small>
            </article>)}
          </div>}
          <p className="advanced-ai-disclaimer">{data.expiry.source_limitation} {data.expiry.disclaimer}</p>
        </section>
      </>}
    </section>
  )
}
