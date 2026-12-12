import { useState } from 'react'
import { apiRequest, publicApiRequest } from '../lib/api'
import './AdvancedAiCards.css'

const CONSENT_NOTICE = 'customer-feature-workbench-v1'
const tabs = [
  ['generics', 'Generic alternatives'],
  ['teleconsult', 'Teleconsult'],
  ['abdm', 'ABDM vault'],
  ['labs', 'Lab booking'],
  ['report', 'Lab report'],
  ['orders', 'Multi-store order'],
  ['delivery', 'Delivery quote'],
  ['erasure', 'Account erasure'],
]

function makeIdempotencyKey() {
  return globalThis.crypto?.randomUUID?.() || `request-${Date.now()}`
}

function SyntheticResult({ value }) {
  return value && <pre className="specialized-workbench-output" role="status">{JSON.stringify(value, null, 2)}</pre>
}

export default function CustomerFeatureWorkbench({ isAuthenticated, demoMode = false, medicines = [], stores = [] }) {
  const [activeTab, setActiveTab] = useState('generics')
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [medicineId, setMedicineId] = useState('')
  const [teleconsultConsent, setTeleconsultConsent] = useState(false)
  const [teleconsultSession, setTeleconsultSession] = useState('')
  const [abdmConsent, setAbdmConsent] = useState(false)
  const [labConsent, setLabConsent] = useState(false)
  const [labProvider, setLabProvider] = useState('sample-lab')
  const [labTests, setLabTests] = useState('CBC')
  const [postalCode, setPostalCode] = useState('')
  const [reportConsent, setReportConsent] = useState(false)
  const [reportFile, setReportFile] = useState(null)
  const [orderDetails, setOrderDetails] = useState({
    customer_name: '',
    customer_phone: '',
    delivery_address: '',
  })
  const [orderProductSelections, setOrderProductSelections] = useState(['', ''])
  const [orderConsent, setOrderConsent] = useState(false)
  const [quote, setQuote] = useState({
    tier: 'local',
    origin_lat: '17.385',
    origin_lng: '78.4867',
    destination_lat: '17.395',
    destination_lng: '78.4967',
    cold_chain_required: false,
  })
  const [eraseConfirmation, setEraseConfirmation] = useState('')
  const [eraseAcknowledged, setEraseAcknowledged] = useState(false)

  function resetResult() {
    setResult(null)
    setError('')
  }

  async function withRequest(action) {
    resetResult()
    setBusy(true)
    try {
      setResult(await action())
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The request could not be completed.')
    } finally {
      setBusy(false)
    }
  }

  async function grantConsent(purpose, noticeVersion = CONSENT_NOTICE) {
    if (!isAuthenticated) throw new Error('Sign in with a customer account before granting consent.')
    await apiRequest('/api/customer/consents', {
      method: 'PUT',
      body: { purpose, granted: true, notice_version: noticeVersion },
    })
  }

  async function checkAlternatives(event) {
    event.preventDefault()
    const id = Number(medicineId)
    if (!Number.isSafeInteger(id) || id <= 0) {
      setError('Enter the positive catalog medicine ID shown by the selected pharmacy.')
      return
    }
    await withRequest(() => demoMode
      ? Promise.resolve({
        synthetic: true,
        alternatives: [{ medicine_id: 'DEMO-ALT-01', name: 'Exact ingredient/strength/form sample', strength: 'synthetic only', dosage_form: 'tablet', price_inr: 'not priced', store_name: 'Synthetic store' }],
        jan_aushadhi: [],
        disclaimer: 'Synthetic example only. Confirm the exact product with a pharmacist; this is not a substitution recommendation.',
      })
      : publicApiRequest(`/api/catalog/generic-alternatives?medicine_id=${encodeURIComponent(id)}`))
  }

  async function createTeleconsult(event) {
    event.preventDefault()
    if (!teleconsultConsent) {
      setError('Review and accept the teleconsultation notice first.')
      return
    }
    await withRequest(async () => {
      if (demoMode) {
        const session = { session_id: 'DEMO-SESSION-001', status: 'synthetic_preview', provider_booking_created: false, prescription: null, valid_for_dispensing: false, disclaimer: 'No doctor has been booked. No legal e-prescription or medical advice is provided.' }
        setTeleconsultSession(session.session_id)
        return session
      }
      await grantConsent('teleconsultation')
      const session = await apiRequest('/api/teleconsult/sessions', {
        method: 'POST',
        body: { consent_notice_version: CONSENT_NOTICE },
      })
      setTeleconsultSession(session.session_id)
      return session
    })
  }

  async function previewErx() {
    if (!teleconsultSession) return
    await withRequest(() => demoMode
      ? Promise.resolve({ session_id: teleconsultSession, status: 'synthetic_preview', prescription: null, valid_for_dispensing: false, disclaimer: 'No prescription was generated; this preview is not valid for dispensing.' })
      : apiRequest(`/api/teleconsult/${encodeURIComponent(teleconsultSession)}/issue-erx`, { method: 'POST', body: {} }))
  }

  async function requestAbdm(event) {
    event.preventDefault()
    if (!abdmConsent) {
      setError('Explicitly consent to this no-record-access request first.')
      return
    }
    await withRequest(async () => {
      if (demoMode) return { status: 'synthetic_preview', abha_id_requested: false, health_record_accessed: false, disclaimer: 'Synthetic hand-off only. No ABHA identifier or health record was accessed.' }
      await grantConsent('abdm_health_vault')
      return apiRequest('/api/abdm/consents', {
        method: 'POST',
        body: {
          purpose: 'care_coordination',
          idempotency_key: makeIdempotencyKey(),
          consent_notice_version: CONSENT_NOTICE,
        },
      })
    })
  }

  async function bookLab(event) {
    event.preventDefault()
    if (!labConsent) {
      setError('Explicitly consent to a lab booking request first.')
      return
    }
    await withRequest(async () => {
      if (demoMode) return { status: 'synthetic_preview', booking_confirmed: false, provider_code: labProvider, test_codes: labTests.split(',').map((item) => item.trim()).filter(Boolean), disclaimer: 'No provider was contacted and no appointment was booked.' }
      await grantConsent('lab_booking')
      return apiRequest('/api/labs/bookings', {
        method: 'POST',
        body: {
          provider_code: labProvider,
          idempotency_key: makeIdempotencyKey(),
          test_codes: labTests.split(',').map((item) => item.trim()).filter(Boolean),
          postal_code: postalCode,
          consent_notice_version: CONSENT_NOTICE,
        },
      })
    })
  }

  async function parseReport(event) {
    event.preventDefault()
    if (!reportConsent) {
      setError('Explicitly consent to report processing first.')
      return
    }
    if (!demoMode && !reportFile) {
      setError('Choose a PDF laboratory report.')
      return
    }
    await withRequest(async () => {
      if (demoMode) return {
        synthetic: true,
        source: 'synthetic_biomarker',
        biomarkers: { egfr: 86, creatinine: 0.9, hba1c: 5.8, sgpt_alt: 22, potassium: 4.1 },
        clinical_interpretation: null,
        disclaimer: 'Synthetic example only. No PDF was uploaded, parsed, or stored.',
      }
      await grantConsent('medical_reports')
      const formData = new FormData()
      formData.append('file', reportFile)
      return apiRequest('/api/labs/parse-report', { method: 'POST', body: formData })
    })
  }

  async function submitSplitOrder(event) {
    event.preventDefault()
    if (!orderConsent) {
      setError('Confirm that you want to send an unpaid order request to the selected stores.')
      return
    }
    await withRequest(async () => {
      if (demoMode) return {
        synthetic: true,
        order_group_id: 'DEMO-GROUP-001',
        orders: [{ store_id: 'DEMO-STORE-1', order_id: 'DEMO-ORDER-1' }, { store_id: 'DEMO-STORE-2', order_id: 'DEMO-ORDER-2' }],
        stock_reserved: false,
        payment_status: 'UNPAID',
        delivery_booking_created: false,
        disclaimer: 'Synthetic preview only; no store was contacted and no order or reservation was created.',
      }
      const selectedProducts = orderProductSelections.map((selection) => {
        try {
          return JSON.parse(selection)
        } catch {
          return null
        }
      })
      if (selectedProducts.some((item) => !Array.isArray(item) || item.length !== 2)) {
        throw new Error('Choose two listed medicines before sending a split order request.')
      }
      if (new Set(selectedProducts.map((item) => String(item[0]))).size < 2) {
        throw new Error('Choose items from two different pharmacies to create a multi-store request.')
      }
      if (new Set(selectedProducts.map((item) => Number(item[1]))).size !== selectedProducts.length) {
        throw new Error('Choose different catalog medicines for each store request.')
      }
      const items = selectedProducts.map(([store_id, medicine_id]) => ({
        store_id,
        medicine_id: Number(medicine_id),
        quantity: 1,
      }))
      return apiRequest('/api/orders/split', {
        method: 'POST',
        body: {
          customer_name: orderDetails.customer_name,
          customer_phone: orderDetails.customer_phone,
          delivery_address: orderDetails.delivery_address,
          items,
        },
      })
    })
  }

  async function requestDeliveryQuote(event) {
    event.preventDefault()
    await withRequest(() => demoMode
      ? Promise.resolve({ synthetic: true, tier: quote.tier, delivery_available: true, estimated_minutes: 45, cold_chain_required: quote.cold_chain_required, disclaimer: 'Synthetic quote only; no provider was contacted or dispatch created.' })
      : apiRequest('/api/logistics/quote', {
        method: 'POST',
        body: {
          ...quote,
          origin_lat: Number(quote.origin_lat),
          origin_lng: Number(quote.origin_lng),
          destination_lat: Number(quote.destination_lat),
          destination_lng: Number(quote.destination_lng),
        },
      }))
  }

  async function requestErasure(event) {
    event.preventDefault()
    if (!eraseAcknowledged || eraseConfirmation !== 'ERASE MY ACCOUNT') {
      setError('Review the warning, check the acknowledgement, and type ERASE MY ACCOUNT exactly.')
      return
    }
    await withRequest(() => demoMode
      ? Promise.resolve({
        dry_run: true,
        erasure_completed: false,
        itemized_counts: {
          online_orders_contact_anonymization: 2,
          store_chat_messages: 3,
          caregiver_links: 1,
          user_medicine_cabinet: 2,
          patient_biomarkers: 1,
          patient_vitals_logs: 1,
          insurance_precheck_logs: 1,
          user_push_devices: 0,
          shipments: 0,
        },
        receipt_hash: 'synthetic-receipt-not-written',
        message: 'Synthetic dry-run preview only. No real account data was deleted.',
      })
      : apiRequest('/api/privacy/self-erase', {
        method: 'POST',
        body: { confirmation: eraseConfirmation },
      }))
  }

  function selectTab(id) {
    setActiveTab(id)
    resetResult()
  }

  const catalogSelection = medicines.find((item) => String(item.id) === medicineId)
  const availableProducts = stores.flatMap((store) => (store.medicines || [])
    .filter((medicine) => medicine.available && !medicine.prescription_required)
    .map((medicine) => ({
      value: JSON.stringify([store.id, medicine.id]),
      label: `${medicine.name} · ${store.name}`,
    })))
  return (
    <section className="advanced-ai-card specialized-workbench" aria-labelledby="customer-workbench-title">
      <div className="advanced-ai-card-heading">
        <div>
          <span className="advanced-ai-eyebrow">CUSTOMER SERVICES · AUTHENTICATED APIS</span>
          <h2 id="customer-workbench-title">More health & marketplace tools</h2>
        </div>
        {demoMode && <span className="advanced-ai-badge is-synthetic">Local synthetic previews</span>}
      </div>
      <p className="advanced-ai-disclaimer">Demo actions never contact providers or write customer records. Live actions require customer authentication, applicable consent, and enabled server features.</p>
      <nav className="specialized-workbench-tabs" aria-label="Customer feature tools">
        {tabs.map(([id, label]) => <button key={id} type="button" className={activeTab === id ? 'is-active' : ''} aria-current={activeTab === id ? 'page' : undefined} onClick={() => selectTab(id)}>{label}</button>)}
      </nav>

      {activeTab === 'generics' && <form className="specialized-feature-form" onSubmit={(event) => void checkAlternatives(event)}>
        <h3 className="specialized-workbench-heading">Exact-field public catalog comparison</h3>
        <p className="advanced-ai-disclaimer">Comparison is limited to the exact listed generic ingredient, strength, and dosage form; it is not a substitution recommendation.</p>
        <label>Public catalog item
          {medicines.length ? <select required value={medicineId} onChange={(event) => setMedicineId(event.target.value)}><option value="">Choose an item</option>{medicines.map((item) => <option key={item.id} value={item.id}>{item.name} · ID {item.id}</option>)}</select> : <input required type="number" min="1" value={medicineId} onChange={(event) => setMedicineId(event.target.value)} placeholder="Catalog medicine ID" />}
        </label>
        {catalogSelection && <span className="advanced-ai-disclaimer">Selected: {catalogSelection.name}. Confirm the exact product with the pharmacy.</span>}
        <button className="advanced-ai-secondary-button" type="submit" disabled={busy}>Compare listed alternatives</button>
      </form>}

      {activeTab === 'teleconsult' && <div className="specialized-workbench-panel">
        <h3 className="specialized-workbench-heading">Teleconsult session & e-prescription status</h3>
        <label className="specialized-workbench-consent"><input type="checkbox" checked={teleconsultConsent} onChange={(event) => setTeleconsultConsent(event.target.checked)} /><span>I understand this creates only a request/session record; no clinician is booked automatically.</span></label>
        <button className="advanced-ai-secondary-button" type="button" disabled={busy || !teleconsultConsent} onClick={(event) => void createTeleconsult(event)}>Start consultation preview</button>
        {teleconsultSession && <button className="advanced-ai-secondary-button" type="button" disabled={busy} onClick={() => void previewErx()}>Check e-prescription status</button>}
        <p className="advanced-ai-disclaimer">An e-prescription is never generated by this tool. A qualified clinician must assess and issue any valid prescription.</p>
      </div>}

      {activeTab === 'abdm' && <form className="specialized-workbench-panel" onSubmit={(event) => void requestAbdm(event)}>
        <h3 className="specialized-workbench-heading">ABDM/ABHA consent hand-off</h3>
        <label className="specialized-workbench-consent"><input type="checkbox" checked={abdmConsent} onChange={(event) => setAbdmConsent(event.target.checked)} /><span>I consent to submit a care-coordination request. This request does not access or import health records.</span></label>
        <button className="advanced-ai-secondary-button" type="submit" disabled={busy || !abdmConsent}>Request consent hand-off</button>
      </form>}

      {activeTab === 'labs' && <form className="specialized-feature-form" onSubmit={(event) => void bookLab(event)}>
        <h3 className="specialized-workbench-heading">Laboratory booking request</h3>
        <label>Provider code<input required maxLength={80} value={labProvider} onChange={(event) => setLabProvider(event.target.value)} /></label>
        <label>Test codes (comma-separated)<input required maxLength={500} value={labTests} onChange={(event) => setLabTests(event.target.value)} /></label>
        {!demoMode && <label>Postal code<input required maxLength={12} value={postalCode} onChange={(event) => setPostalCode(event.target.value)} /></label>}
        <label className="specialized-workbench-consent"><input type="checkbox" checked={labConsent} onChange={(event) => setLabConsent(event.target.checked)} /><span>I explicitly request this lab booking preview. No diagnosis or test recommendation is provided.</span></label>
        <button className="advanced-ai-secondary-button" type="submit" disabled={busy || !labConsent}>Submit lab request</button>
      </form>}

      {activeTab === 'report' && <form className="specialized-workbench-panel" onSubmit={(event) => void parseReport(event)}>
        <h3 className="specialized-workbench-heading">Encrypted biomarker transcription</h3>
        <p className="advanced-ai-disclaimer">Supported PDF values are transcribed, not clinically interpreted. Do not upload a report in demo mode.</p>
        {!demoMode && <label className="specialized-workbench-file">PDF report<input required accept="application/pdf,.pdf" type="file" onChange={(event) => setReportFile(event.target.files?.[0] || null)} /></label>}
        <label className="specialized-workbench-consent"><input type="checkbox" checked={reportConsent} onChange={(event) => setReportConsent(event.target.checked)} /><span>I consent to processing and encrypted storage of the extracted biomarker values for my account.</span></label>
        <button className="advanced-ai-secondary-button" type="submit" disabled={busy || !reportConsent}>Parse report / show synthetic fixture</button>
      </form>}

      {activeTab === 'orders' && <form className="specialized-workbench-panel" onSubmit={(event) => void submitSplitOrder(event)}>
        <h3 className="specialized-workbench-heading">Multi-store order split</h3>
        {demoMode ? <p className="advanced-ai-disclaimer">Synthetic preview only; no name, phone, address, order, or stock reservation is used.</p> : <>
          <div className="specialized-feature-form">
            <label>Your name<input required maxLength={100} value={orderDetails.customer_name} onChange={(event) => setOrderDetails((current) => ({ ...current, customer_name: event.target.value }))} autoComplete="name" /></label>
            <label>Phone<input required type="tel" maxLength={32} value={orderDetails.customer_phone} onChange={(event) => setOrderDetails((current) => ({ ...current, customer_phone: event.target.value }))} autoComplete="tel" /></label>
            <label className="specialized-feature-wide">Delivery address<input required maxLength={600} value={orderDetails.delivery_address} onChange={(event) => setOrderDetails((current) => ({ ...current, delivery_address: event.target.value }))} autoComplete="street-address" /></label>
          </div>
          {availableProducts.length > 0 ? orderProductSelections.map((selection, index) => <label key={`split-item-${index}`}>Listed item {index + 1}
            <select required value={selection} onChange={(event) => setOrderProductSelections((current) => current.map((item, itemIndex) => itemIndex === index ? event.target.value : item))}>
              <option value="">Choose a listed item</option>
              {availableProducts.map((product) => <option key={`${index}-${product.value}`} value={product.value}>{product.label}</option>)}
            </select>
          </label>) : <p className="advanced-ai-disclaimer">Search for participating pharmacies in your selected area first. This form only offers currently listed, non-prescription items from two different stores.</p>}
          <label className="specialized-workbench-consent"><input type="checkbox" checked={orderConsent} onChange={(event) => setOrderConsent(event.target.checked)} /><span>I understand this submits real unpaid requests to the listed stores and shares the entered contact/delivery details for fulfilment.</span></label>
        </>}
        {demoMode && <label className="specialized-workbench-consent"><input type="checkbox" checked={orderConsent} onChange={(event) => setOrderConsent(event.target.checked)} /><span>Show a local synthetic split-order preview only.</span></label>}
        <button className="advanced-ai-secondary-button" type="submit" disabled={busy || !orderConsent || (!demoMode && (availableProducts.length === 0 || orderProductSelections.some((selection) => !selection)))}>{demoMode ? 'Preview split flow' : 'Create split order requests'}</button>
      </form>}

      {activeTab === 'delivery' && <form className="specialized-feature-form" onSubmit={(event) => void requestDeliveryQuote(event)}>
        <h3 className="specialized-workbench-heading">Delivery tier quote</h3>
        <label>Delivery tier<select value={quote.tier} onChange={(event) => setQuote((current) => ({ ...current, tier: event.target.value }))}><option value="local">Hyperlocal</option><option value="pan_india">Pan-India</option></select></label>
        <label>Origin latitude<input required type="number" min="-90" max="90" step="any" value={quote.origin_lat} onChange={(event) => setQuote((current) => ({ ...current, origin_lat: event.target.value }))} /></label>
        <label>Origin longitude<input required type="number" min="-180" max="180" step="any" value={quote.origin_lng} onChange={(event) => setQuote((current) => ({ ...current, origin_lng: event.target.value }))} /></label>
        <label>Destination latitude<input required type="number" min="-90" max="90" step="any" value={quote.destination_lat} onChange={(event) => setQuote((current) => ({ ...current, destination_lat: event.target.value }))} /></label>
        <label>Destination longitude<input required type="number" min="-180" max="180" step="any" value={quote.destination_lng} onChange={(event) => setQuote((current) => ({ ...current, destination_lng: event.target.value }))} /></label>
        <label className="specialized-workbench-consent"><input type="checkbox" checked={quote.cold_chain_required} onChange={(event) => setQuote((current) => ({ ...current, cold_chain_required: event.target.checked }))} /><span>Mark as requiring cold-chain handling</span></label>
        <button className="advanced-ai-secondary-button" type="submit" disabled={busy}>Get delivery quote</button>
      </form>}

      {activeTab === 'erasure' && <form className="specialized-workbench-panel" onSubmit={(event) => void requestErasure(event)}>
        <h3 className="specialized-workbench-heading">DPDP account-erasure request</h3>
        <div className="specialized-feature-result is-danger" role="note">
          <strong>This may be irreversible.</strong>
          <p>The server controls dry-run versus enforced erasure. In enforce mode, eligible records may be erased/anonymized and your identity account disabled. Review the itemized server response carefully.</p>
        </div>
        <label className="specialized-workbench-consent"><input type="checkbox" checked={eraseAcknowledged} onChange={(event) => setEraseAcknowledged(event.target.checked)} /><span>I understand this request can affect my account and stored records.</span></label>
        <label>Type ERASE MY ACCOUNT to confirm<input required value={eraseConfirmation} onChange={(event) => setEraseConfirmation(event.target.value)} autoComplete="off" /></label>
        <button className="advanced-ai-secondary-button" type="submit" disabled={busy || !eraseAcknowledged || eraseConfirmation !== 'ERASE MY ACCOUNT'}>Submit erasure request</button>
      </form>}

      {error && <p className="advanced-ai-error" role="alert">{error}</p>}
      {result && <SyntheticResult value={result} />}
      {demoMode && <p className="advanced-ai-disclaimer">Local demo mode: actions above only show deterministic fixtures and do not call the API.</p>}
    </section>
  )
}
