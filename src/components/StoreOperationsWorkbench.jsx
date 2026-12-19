import { useEffect, useState } from 'react'
import ModernSubTabs from './ui/ModernSubTabs'
import { apiRequest } from '../lib/api'
import './AdvancedAiCards.css'

const localDemoDataEnabled = import.meta.env.VITE_DEMO_BUILD === 'true'
  && import.meta.env.VITE_LOCAL_DEMO_DATA === 'true'
  && import.meta.env.VITE_DEV_AUTH_BYPASS === 'true'

const tabs = [
  ['erp', 'POS / ERP stock sync'],
  ['copilot', 'Pharmacist verification'],
  ['shipments', 'Shipment & telemetry'],
]

function makeIdempotencyKey() {
  return globalThis.crypto?.randomUUID?.() || `inventory-${Date.now()}`
}

function ResponsePanel({ value }) {
  return value && <pre className="specialized-workbench-output" role="status">{JSON.stringify(value, null, 2)}</pre>
}

export default function StoreOperationsWorkbench({
  medicines = [],
  demoMode: requestedDemoMode = false,
  initialTab,
}) {
  const demoMode = localDemoDataEnabled && requestedDemoMode
  const [activeTab, setActiveTab] = useState(() => {
    if (initialTab && ['erp', 'copilot', 'shipments'].includes(initialTab)) return initialTab
    const tab = new URL(window.location.href).searchParams.get('tool')
    return ['erp', 'copilot', 'shipments'].includes(tab) ? tab : 'erp'
  })
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [applyConfirmed, setApplyConfirmed] = useState(false)
  const [medicineId, setMedicineId] = useState('')
  const [stock, setStock] = useState('')
  const [price, setPrice] = useState('')
  const [providerCode, setProviderCode] = useState('manual-pos')
  const [copilotItems, setCopilotItems] = useState('[{"name":"Dolo","strength":"500 mg","ambiguous":true}]')
  const [orderId, setOrderId] = useState('')
  const [coldChain, setColdChain] = useState(false)
  const [shipmentId, setShipmentId] = useState('')
  const [shipmentConfirmed, setShipmentConfirmed] = useState(false)

  useEffect(() => {
    if (initialTab) return undefined
    function syncTab() {
      const tab = new URL(window.location.href).searchParams.get('tool')
      if (['erp', 'copilot', 'shipments'].includes(tab)) setActiveTab(tab)
    }
    syncTab()
    window.addEventListener('popstate', syncTab)
    return () => window.removeEventListener('popstate', syncTab)
  }, [initialTab])

  function selectTab(tab) {
    setActiveTab(tab)
    setResult(null)
    setError('')
    const url = new URL(window.location.href)
    url.searchParams.set('tool', tab)
    window.history.pushState({}, '', `${url.pathname}${url.search}${url.hash}`)
  }

  async function run(action) {
    setResult(null)
    setError('')
    setBusy(true)
    try {
      setResult(await action())
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The request could not be completed.')
    } finally {
      setBusy(false)
    }
  }

  async function submitInventorySync(event) {
    event.preventDefault()
    if (!applyConfirmed) {
      setError('Confirm that the live POS sync will update this store inventory.')
      return
    }
    const id = Number(medicineId)
    const quantity = Number(stock)
    const unitPrice = price === '' ? null : Number(price)
    if (!Number.isSafeInteger(id) || id <= 0 || !Number.isSafeInteger(quantity) || quantity < 0
      || (unitPrice !== null && (!Number.isFinite(unitPrice) || unitPrice < 0))) {
      setError('Enter a valid medicine ID, non-negative whole stock quantity, and optional non-negative price.')
      return
    }
    await run(() => demoMode
      ? Promise.resolve({
        status: 'synthetic_preview',
        updated_count: 1,
        inventory_changed: false,
        provider_code: providerCode,
        items: [{ medicine_id: id, stock: quantity, price: unitPrice }],
        disclaimer: 'Local demo only. No inventory or ERP system was updated.',
      })
      : apiRequest('/api/store/erp/sync-inventory', {
        method: 'POST',
        body: {
          provider_code,
          idempotency_key: makeIdempotencyKey(),
          items: [{ medicine_id: id, stock: quantity, price: unitPrice }],
        },
      }))
  }

  async function submitCopilot(event) {
    event.preventDefault()
    let items
    try {
      items = JSON.parse(copilotItems)
    } catch {
      setError('Prescription items must be valid JSON.')
      return
    }
    if (!Array.isArray(items)) {
      setError('Prescription items must be a JSON array.')
      return
    }
    await run(() => demoMode
      ? Promise.resolve({
        mode: 'deterministic_lasa_rules',
        synthetic: true,
        verified_operator: false,
        lasa_warnings: [{ brand_pair: 'Synthetic Look-Alike A / Synthetic Look-Alike B', instruction: 'Double-check exact strength and active ingredient against the original prescription.', requires_double_check: true }],
        draft_doctor_clarification: { subject: 'Clarification requested on prescription', message: 'Please confirm the medicine name, active ingredient, strength, dosage form, route, frequency, and duration before processing.' },
        disclaimer: 'Synthetic example only. No prescription has been approved or changed.',
      })
      : apiRequest('/api/pharmacist/copilot-assist', {
        method: 'POST',
        body: { items },
      }))
  }

  async function createShipment(event) {
    event.preventDefault()
    const id = Number(orderId)
    if (!shipmentConfirmed || !Number.isSafeInteger(id) || id <= 0) {
      setError('Enter a valid confirmed order ID and authorize shipment-record creation.')
      return
    }
    await run(async () => {
      if (demoMode) {
        const preview = { shipment_id: 'DEMO-SHIPMENT-001', status: 'OUT_FOR_DELIVERY', mode: 'simulated_gps', synthetic: true, idempotent_replay: false, shipment_created: false, disclaimer: 'Local preview only. No order or shipment record was changed.' }
        setShipmentId(preview.shipment_id)
        return preview
      }
      const created = await apiRequest(`/api/orders/${id}/shipments`, {
        method: 'POST',
        body: { cold_chain_required: coldChain },
      })
      setShipmentId(created.shipment_id)
      return created
    })
  }

  async function loadTelemetry() {
    if (!shipmentId) {
      setError('Create or enter a shipment ID first.')
      return
    }
    await run(() => demoMode
      ? Promise.resolve({
        shipment_id: shipmentId,
        status: 'OUT_FOR_DELIVERY',
        mode: 'simulated_gps',
        synthetic: true,
        latitude: 17.385,
        longitude: 78.4867,
        eta_minutes: 24,
        cold_chain_temp_c: coldChain ? 4.2 : null,
        disclaimer: 'Synthetic telemetry only. No rider, delivery, or cold-chain sensor is connected.',
      })
      : apiRequest(`/api/shipments/${encodeURIComponent(shipmentId)}/telemetry`))
  }

  return (
    <section className="advanced-ai-card specialized-workbench" aria-labelledby="store-operations-workbench-title">
      <div className="advanced-ai-card-heading">
        <div>
          <span className="advanced-ai-eyebrow">STORE OWNER · PHARMACY OPERATIONS</span>
          <h2 id="store-operations-workbench-title">Inventory, verification & dispatch tools</h2>
        </div>
        {demoMode && <span className="advanced-ai-badge is-preview">Preview Mode</span>}
      </div>
      <p className="advanced-ai-disclaimer">Live operations are owner-authenticated and store-scoped by the API. Demo mode never changes stock, orders, or dispatch records.</p>
      <ModernSubTabs
        label="Store operations tools"
        value={activeTab}
        onChange={selectTab}
        className="specialized-workbench-tabs"
        tabs={tabs.map(([id, label]) => ({ id, label }))}
      />

      {activeTab === 'erp' && <form className="specialized-feature-form" onSubmit={(event) => void submitInventorySync(event)}>
        <h3 className="specialized-workbench-heading">POS / ERP inventory synchronization</h3>
        <p className="advanced-ai-disclaimer specialized-feature-wide">Applying a live sync replaces the listed stock quantity and, if entered, the price for this medicine. Use only a trusted provider payload.</p>
        <label>Medicine
          {medicines.length ? <select required value={medicineId} onChange={(event) => setMedicineId(event.target.value)}><option value="">Choose inventory item</option>{medicines.map((item) => <option key={item.id} value={item.id}>{item.name} · ID {item.id}</option>)}</select> : <input required type="number" min="1" value={medicineId} onChange={(event) => setMedicineId(event.target.value)} placeholder="Medicine ID" />}
        </label>
        <label>Provider code<input required maxLength={80} value={providerCode} onChange={(event) => setProviderCode(event.target.value)} /></label>
        <label>New stock quantity<input required type="number" min="0" step="1" value={stock} onChange={(event) => setStock(event.target.value)} /></label>
        <label>New unit price (optional)<input type="number" min="0" step="0.01" value={price} onChange={(event) => setPrice(event.target.value)} /></label>
        <label className="specialized-workbench-consent specialized-feature-wide"><input type="checkbox" checked={applyConfirmed} onChange={(event) => setApplyConfirmed(event.target.checked)} /><span>I reviewed this payload and authorize the inventory update in live mode.</span></label>
        <div className="owner-analytics-action-footer specialized-feature-wide">
          <button className="advanced-ai-secondary-button" type="submit" disabled={busy || !applyConfirmed}>{demoMode ? 'Preview sync (no changes)' : 'Apply inventory sync'}</button>
        </div>
      </form>}

      {activeTab === 'copilot' && <form className="specialized-workbench-panel" onSubmit={(event) => void submitCopilot(event)}>
        <h3 className="specialized-workbench-heading">Prescription double-check co-pilot</h3>
        <p className="advanced-ai-disclaimer">Enter only the minimum medicine text needed. The service checks for possible look-alike name risks and ambiguity; it never approves, substitutes, or prescribes.</p>
        <label>Extracted items JSON<textarea required rows={6} value={copilotItems} onChange={(event) => setCopilotItems(event.target.value)} /></label>
        <div className="owner-analytics-action-footer">
          <button className="advanced-ai-secondary-button" type="submit" disabled={busy}>Run Look-Alike Name Safety Check</button>
        </div>
      </form>}

      {activeTab === 'shipments' && <div className="specialized-workbench-panel">
        <h3 className="specialized-workbench-heading">Shipment record & telemetry</h3>
        <p className="advanced-ai-disclaimer">The live API can create a store shipment record, but no courier dispatch provider is connected. Telemetry may be synthetic and must never be used as proof of delivery or cold-chain compliance.</p>
        <form className="specialized-feature-form" onSubmit={(event) => void createShipment(event)}>
          <label>Confirmed order ID<input required type="number" min="1" step="1" value={orderId} onChange={(event) => setOrderId(event.target.value)} /></label>
          <label className="specialized-workbench-consent"><input type="checkbox" checked={coldChain} onChange={(event) => setColdChain(event.target.checked)} /><span>Preview cold-chain shipment status</span></label>
          <label className="specialized-workbench-consent specialized-feature-wide"><input type="checkbox" checked={shipmentConfirmed} onChange={(event) => setShipmentConfirmed(event.target.checked)} /><span>I confirm this is a store-owned confirmed order and authorize creation of its shipment record.</span></label>
          <div className="owner-analytics-action-footer specialized-feature-wide">
            <button className="advanced-ai-secondary-button" type="submit" disabled={busy || !shipmentConfirmed}>{demoMode ? 'Preview shipment (no changes)' : 'Create shipment record'}</button>
          </div>
        </form>
        <label>Shipment ID<input value={shipmentId} onChange={(event) => setShipmentId(event.target.value)} placeholder="Shipment UUID" /></label>
        <button className="advanced-ai-secondary-button" type="button" onClick={() => void loadTelemetry()} disabled={busy || !shipmentId}>Load telemetry</button>
      </div>}

      {error && <p className="advanced-ai-error" role="alert">{error}</p>}
      <ResponsePanel value={result} />
      {demoMode && <p className="advanced-ai-disclaimer">Local demo mode: no backend operation or provider request is made.</p>}
    </section>
  )
}
