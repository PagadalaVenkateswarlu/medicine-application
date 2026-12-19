import { useEffect, useState } from 'react'
import { apiRequest } from '../lib/api'
import './AdvancedAiCards.css'

const localDemoDataEnabled = import.meta.env.VITE_DEMO_BUILD === 'true'
  && import.meta.env.VITE_LOCAL_DEMO_DATA === 'true'
  && import.meta.env.VITE_DEV_AUTH_BYPASS === 'true'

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

function localMonthValue() {
  const date = new Date()
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}

function recordMonth(record) {
  const date = new Date(record.createdAt || record.date)
  return Number.isNaN(date.getTime())
    ? ''
    : `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}

function exportGstr1Draft(records, month) {
  const columns = [
    'invoice_date',
    'invoice_reference',
    'medicine_name',
    'quantity',
    'gross_amount',
    'gst_slab_percent',
    'taxable_value',
    'cgst_amount',
    'sgst_amount',
    'record_status',
  ]
  const csv = [
    columns.join(','),
    ...records.map((record) => columns.map((column) => {
      if (column === 'invoice_date') return escapeCsv(record.createdAt || record.date)
      if (column === 'invoice_reference') return escapeCsv(record.reference)
      if (column === 'medicine_name') return escapeCsv(record.medicine)
      if (column === 'gross_amount') return escapeCsv(record.amount)
      if (column === 'gst_slab_percent') return escapeCsv(record.gst_slab ?? record.gstSlab ?? '')
      if (column === 'record_status') return escapeCsv('INCOMPLETE_TAX_SOURCE_DATA')
      return escapeCsv(record[column] ?? '')
    }).join(',')),
  ].join('\r\n')
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `gstr-1-draft-${month}.csv`
  anchor.click()
  URL.revokeObjectURL(url)
}

export default function StoreComplianceAudit({ demoMode = false, sales = [] }) {
  const localDemoMode = localDemoDataEnabled && demoMode
  const [data, setData] = useState(localDemoMode ? demoData : null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(!localDemoMode)
  const [selectedMonth, setSelectedMonth] = useState(localMonthValue)
  const [receiptSettings, setReceiptSettings] = useState({
    form20_license_number: '',
    form21_license_number: '',
    gstin: '',
    upi_vpa: '',
  })
  const [receiptSettingsLoading, setReceiptSettingsLoading] = useState(!localDemoMode)
  const [receiptSettingsBusy, setReceiptSettingsBusy] = useState(false)
  const [receiptSettingsError, setReceiptSettingsError] = useState('')
  const [receiptSettingsMessage, setReceiptSettingsMessage] = useState('')
  const [confirmSelfReported, setConfirmSelfReported] = useState(false)

  useEffect(() => {
    if (localDemoMode) return undefined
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
  }, [localDemoMode])

  useEffect(() => {
    if (localDemoMode) return undefined
    let active = true
    apiRequest('/api/store/compliance/receipt-settings')
      .then((response) => {
        if (active) setReceiptSettings({
          form20_license_number: response.form20_license_number || '',
          form21_license_number: response.form21_license_number || '',
          gstin: response.gstin || '',
          upi_vpa: response.upi_vpa || '',
        })
      })
      .catch((cause) => {
        if (active) setReceiptSettingsError(cause instanceof Error ? cause.message : 'Store receipt settings could not be loaded.')
      })
      .finally(() => {
        if (active) setReceiptSettingsLoading(false)
      })
    return () => { active = false }
  }, [localDemoMode])

  async function saveReceiptSettings(event) {
    event.preventDefault()
    setReceiptSettingsError('')
    setReceiptSettingsMessage('')
    if (!confirmSelfReported) {
      setReceiptSettingsError('Confirm that these identifiers are self-reported before saving.')
      return
    }
    setReceiptSettingsBusy(true)
    const form = new FormData(event.currentTarget)
    try {
      const saved = await apiRequest('/api/store/compliance/receipt-settings', {
        method: 'PUT',
        body: {
          form20_license_number: String(form.get('form20_license_number') || '').trim() || null,
          form21_license_number: String(form.get('form21_license_number') || '').trim() || null,
          gstin: String(form.get('gstin') || '').trim() || null,
          upi_vpa: String(form.get('upi_vpa') || '').trim() || null,
          confirm_self_reported: confirmSelfReported,
        },
      })
      setReceiptSettings({
        form20_license_number: saved.form20_license_number || '',
        form21_license_number: saved.form21_license_number || '',
        gstin: saved.gstin || '',
        upi_vpa: saved.upi_vpa || '',
      })
      setReceiptSettingsMessage('Self-reported store receipt settings saved. These values are not independently verified.')
    } catch (cause) {
      setReceiptSettingsError(cause instanceof Error ? cause.message : 'Store receipt settings could not be saved.')
    } finally {
      setReceiptSettingsBusy(false)
    }
  }

  const monthSales = sales.filter((record) => recordMonth(record) === selectedMonth)
  const knownSlabAmounts = [5, 12, 18].map((rate) => ({
    rate,
    gross: monthSales
      .filter((record) => Number(record.gst_slab ?? record.gstSlab) === rate)
      .reduce((sum, record) => sum + Number(record.amount || 0), 0),
    count: monthSales.filter((record) => Number(record.gst_slab ?? record.gstSlab) === rate).length,
  }))
  const unclassifiedSales = monthSales.filter((record) =>
    ![5, 12, 18].includes(Number(record.gst_slab ?? record.gstSlab)))
  const unclassifiedGross = unclassifiedSales.reduce((sum, record) => sum + Number(record.amount || 0), 0)

  return (
    <section className="advanced-ai-card" aria-labelledby="store-compliance-title">
      <div className="advanced-ai-card-heading">
        <div>
          <span className="advanced-ai-eyebrow">OWNER WORKSPACE · SOURCE DATA LIMITATIONS APPLY</span>
          <h2 id="store-compliance-title">Dispensing & near-expiry review</h2>
        </div>
        {localDemoMode && <span className="advanced-ai-badge is-preview">Preview Mode</span>}
      </div>
      {loading && <p role="status">Loading owner-scoped audit records…</p>}
      {error && <p className="advanced-ai-error" role="alert">{error}</p>}
      {data && !loading && <>
        <section className="specialized-audit-section" aria-labelledby="receipt-settings-title">
          <div className="specialized-audit-heading">
            <div><h3 id="receipt-settings-title">Store receipt identifiers</h3><span>Owner-entered, not independently verified</span></div>
          </div>
          {receiptSettingsLoading && <p role="status">Loading private store receipt settings…</p>}
          {localDemoMode && <p className="advanced-ai-disclaimer">Receipt settings require the authenticated owner API and are unavailable in local demo mode.</p>}
          {receiptSettingsError && <p className="advanced-ai-error" role="alert">{receiptSettingsError}</p>}
          {receiptSettingsMessage && <p role="status">{receiptSettingsMessage}</p>}
          {!localDemoMode && !receiptSettingsLoading && <form className="receipt-settings-form" onSubmit={(event) => void saveReceiptSettings(event)}>
            <label>Form 20 drug licence number<input name="form20_license_number" maxLength="80" value={receiptSettings.form20_license_number} onChange={(event) => setReceiptSettings((current) => ({ ...current, form20_license_number: event.target.value }))} /></label>
            <label>Form 21 drug licence number<input name="form21_license_number" maxLength="80" value={receiptSettings.form21_license_number} onChange={(event) => setReceiptSettings((current) => ({ ...current, form21_license_number: event.target.value }))} /></label>
            <label>GSTIN<input name="gstin" maxLength="15" pattern="[0-9]{2}[A-Za-z]{5}[0-9]{4}[A-Za-z][1-9A-Za-z]Z[0-9A-Za-z]" value={receiptSettings.gstin} onChange={(event) => setReceiptSettings((current) => ({ ...current, gstin: event.target.value }))} /></label>
            <label>UPI ID for receipt QR<input name="upi_vpa" maxLength="128" pattern="[A-Za-z0-9][A-Za-z0-9._-]{1,63}@[A-Za-z0-9][A-Za-z0-9.-]{1,63}" value={receiptSettings.upi_vpa} onChange={(event) => setReceiptSettings((current) => ({ ...current, upi_vpa: event.target.value }))} placeholder="merchant@bank" /></label>
            <label className="receipt-settings-consent"><input type="checkbox" checked={confirmSelfReported} onChange={(event) => setConfirmSelfReported(event.target.checked)} /><span>I confirm these are self-reported store details and authorize private storage for receipts.</span></label>
            <p className="advanced-ai-disclaimer">The QR provides direct payment instructions only; the app does not collect, verify, or reconcile payments. Do not enter UPI PINs, OTPs, or payment credentials.</p>
            <button type="submit" className="advanced-ai-secondary-button" disabled={receiptSettingsBusy || !confirmSelfReported}>{receiptSettingsBusy ? 'Saving…' : 'Save receipt settings'}</button>
          </form>}
        </section>

        <section className="specialized-audit-section" aria-labelledby="gst-draft-title">
          <div className="specialized-audit-heading">
            <div><h3 id="gst-draft-title">Monthly GST slab export · draft</h3><span>Not a statutory GSTR-1 return</span></div>
            <label className="gst-period-select">Month
              <input type="month" value={selectedMonth} onChange={(event) => setSelectedMonth(event.target.value)} />
            </label>
          </div>
          <div className="gst-slab-summary">
            {knownSlabAmounts.map(({ rate, count, gross }) => (
              <article key={rate}>
                <strong>{rate}% slab</strong>
                <span>{count ? `₹${gross.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} gross · ${count} bills` : 'No sales with this recorded slab'}</span>
              </article>
            ))}
            <article className="is-unclassified">
              <strong>Unclassified sales</strong>
              <span>₹{unclassifiedGross.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} gross · {unclassifiedSales.length} bills</span>
            </article>
          </div>
          <div className="owner-analytics-action-footer">
            <button type="button" className="advanced-ai-secondary-button" disabled={!monthSales.length || localDemoMode} onClick={() => exportGstr1Draft(monthSales, selectedMonth)}>Export GSTR-1 draft CSV</button>
          </div>
          <p className="advanced-ai-disclaimer">The optional POS GST slab is owner-entered. The app does not capture tax-inclusive/exclusive price basis, taxable values, or CGST/SGST splits. The CSV includes recorded gross amounts and leaves unavailable tax fields blank; reconcile with your books and a qualified tax professional before filing.</p>
        </section>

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
