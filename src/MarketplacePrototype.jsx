import { useMemo, useState } from 'react'
import { evaluateMockOrderLine } from './lib/mockMarketplaceSafety'
import './MarketplacePrototype.css'

const products = [
  { id: 'DEMO-SKU-001', name: 'DEMO ONLY · Product Alpha', brand: 'Sample brand A', generic: 'Synthetic ingredient A', strength: 'TEST STRENGTH', form: 'tablet', category: 'OTC test fixture', schedule: 'OTC', price: 42, mrp: 48, unit: 'per sample pack', manufacturer: 'DEMO Manufacturer North', batch: 'DEMO-BATCH-A1', expiry: '2030-12', available: 18, coldChain: false },
  { id: 'DEMO-SKU-002', name: 'DEMO ONLY · Product Beta', brand: 'Sample brand B', generic: 'Synthetic ingredient B', strength: 'TEST STRENGTH', form: 'capsule', category: 'Prescription test fixture', schedule: 'H', price: 86, mrp: 92, unit: 'per sample pack', manufacturer: 'DEMO Manufacturer East', batch: 'DEMO-BATCH-B2', expiry: '2030-08', available: 7, coldChain: false },
  { id: 'DEMO-SKU-003', name: 'DEMO ONLY · Product Gamma', brand: 'Sample brand C', generic: 'Synthetic ingredient C', strength: 'TEST STRENGTH', form: 'device', category: 'Device test fixture', schedule: 'OTC', price: 310, mrp: 350, unit: 'per sample unit', manufacturer: 'DEMO Manufacturer South', batch: 'DEMO-BATCH-C3', expiry: '2031-02', available: 3, coldChain: true },
  { id: 'DEMO-SKU-005', name: 'DEMO ONLY · Product Delta', brand: 'Sample brand D', generic: 'Synthetic wellness ingredient D', strength: 'TEST STRENGTH', form: 'sample', category: 'Supplement test fixture', schedule: 'OTC', price: 55, mrp: 60, unit: 'per sample pack', manufacturer: 'DEMO Manufacturer West', batch: 'DEMO-BATCH-D4', expiry: '2030-10', available: 12, coldChain: false },
  { id: 'DEMO-SKU-006', name: 'DEMO ONLY · Product Epsilon', brand: 'Sample brand E', generic: 'Synthetic traditional product E', strength: 'TEST STRENGTH', form: 'sample', category: 'Ayush test fixture', schedule: 'OTC', price: 70, mrp: 75, unit: 'per sample pack', manufacturer: 'DEMO Manufacturer Central', batch: 'DEMO-BATCH-E5', expiry: '2030-06', available: 9, coldChain: false },
  { id: 'DEMO-SKU-007', name: 'DEMO ONLY · Product Zeta', brand: 'Sample brand Z', generic: 'Synthetic test ingredient Z', strength: 'TEST STRENGTH', form: 'tablet', category: 'Prescription H1 test fixture', schedule: 'H1', price: 95, mrp: 100, unit: 'per sample pack', manufacturer: 'DEMO Manufacturer North', batch: 'DEMO-BATCH-Z7', expiry: '2030-04', available: 2, coldChain: false },
  { id: 'DEMO-SKU-004', name: 'DEMO ONLY · Restricted Schedule Fixture', brand: 'No brand', generic: 'Synthetic restricted test substance', strength: 'NOT A REAL PRODUCT', form: 'fixture', category: 'Prohibited test fixture', schedule: 'X', price: 0, mrp: 0, unit: 'not for sale', manufacturer: 'DEMO Fixture', batch: 'DEMO-BATCH-X0', expiry: '2030-01', available: 0, coldChain: false },
]

const pharmacies = [
  { id: 'DEMO-STORE-001', name: 'DEMO ONLY · Green Cross Test Pharmacy', area: 'Sample locality A', distance: '1.2 km', license: 'DEMO-LICENCE-0001', pharmacist: 'DEMO Pharmacist One', products: 4, pickup: true, delivery: true },
  { id: 'DEMO-STORE-002', name: 'DEMO ONLY · Community Care Test Pharmacy', area: 'Sample locality B', distance: '3.8 km', license: 'DEMO-LICENCE-0002', pharmacist: 'DEMO Pharmacist Two', products: 2, pickup: true, delivery: false },
  { id: 'DEMO-STORE-003', name: 'DEMO ONLY · Cold Chain Test Pharmacy', area: 'Sample locality C', distance: '5.1 km', license: 'DEMO-LICENCE-0003', pharmacist: 'DEMO Pharmacist Three', products: 1, pickup: false, delivery: true },
]

const areas = [
  ['shop', 'Catalog & orders'],
  ['safety', 'Prescription & safety'],
  ['care', 'Care & adherence'],
  ['services', 'Services & integrations'],
  ['trust', 'Privacy & operations'],
]

const serviceOptions = [
  'ECG', 'Physiotherapy', 'Elder care', 'Nursing', 'Dialysis at home',
  'Pet care', 'Women’s care',
]

const triageDisclaimer = 'This assistant is informational only. It cannot assess symptoms, diagnose, recommend medicines, or provide treatment advice. For an emergency call 112. This is not an emergency service.'

function Panel({ title, eyebrow, children, className = '' }) {
  return <section className={`marketplace-prototype-panel ${className}`}>
    {eyebrow && <p className="marketplace-prototype-eyebrow">{eyebrow}</p>}
    <h3>{title}</h3>
    {children}
  </section>
}

function MockResult({ children, tone = 'info' }) {
  return <p className={`marketplace-prototype-result is-${tone}`} role="status">{children}</p>
}

export default function MarketplacePrototype() {
  const [activeArea, setActiveArea] = useState('shop')
  const [testRole, setTestRole] = useState('patient')
  const [query, setQuery] = useState('')
  const [catalogCategory, setCatalogCategory] = useState('all')
  const [selectedProductId, setSelectedProductId] = useState(products[0].id)
  const [selectedStoreId, setSelectedStoreId] = useState(pharmacies[0].id)
  const [cart, setCart] = useState([])
  const [fulfilment, setFulfilment] = useState('same_day')
  const [paymentOutcome, setPaymentOutcome] = useState('success')
  const [paymentMethod, setPaymentMethod] = useState('upi')
  const [networkMode, setNetworkMode] = useState('online')
  const [orderResult, setOrderResult] = useState('')
  const [orderMockState, setOrderMockState] = useState('none')
  const [couponCode, setCouponCode] = useState('')
  const [sampleAddress, setSampleAddress] = useState('DEMO ADDRESS A')
  const [invoicePreview, setInvoicePreview] = useState(false)
  const [prescriptionStatus, setPrescriptionStatus] = useState('missing')
  const [prescriptionPatientMatch, setPrescriptionPatientMatch] = useState(true)
  const [prescriptionQuantity, setPrescriptionQuantity] = useState(1)
  const [safetyFlags, setSafetyFlags] = useState([])
  const [safetyResult, setSafetyResult] = useState('')
  const [ocrPreview, setOcrPreview] = useState(false)
  const [prescriptionReviewed, setPrescriptionReviewed] = useState(false)
  const [substitutionConsent, setSubstitutionConsent] = useState(false)
  const [packConfirmed, setPackConfirmed] = useState(false)
  const [qrChecked, setQrChecked] = useState(false)
  const [coldChainChecked, setColdChainChecked] = useState(false)
  const [batchImportResult, setBatchImportResult] = useState('')
  const [urgentReview, setUrgentReview] = useState('')
  const [recordType, setRecordType] = useState('Synthetic test record')
  const [profileAgeGroup, setProfileAgeGroup] = useState('adult')
  const [guardianConsent, setGuardianConsent] = useState(false)
  const [vitalValue, setVitalValue] = useState('')
  const [vitals, setVitals] = useState([])
  const [doseText, setDoseText] = useState('')
  const [reminderTime, setReminderTime] = useState('08:00')
  const [reminders, setReminders] = useState([])
  const [caregiverConsent, setCaregiverConsent] = useState(false)
  const [caregiverDetail, setCaregiverDetail] = useState('status_only')
  const [monthlyPlan, setMonthlyPlan] = useState('sample_monthly')
  const [refillConfirmed, setRefillConfirmed] = useState(false)
  const [consultMode, setConsultMode] = useState('chat')
  const [consultation, setConsultation] = useState('')
  const [ePrescriptionFixture, setEPrescriptionFixture] = useState('')
  const [labType, setLabType] = useState('sample_collection')
  const [labRequest, setLabRequest] = useState('')
  const [supportTopic, setSupportTopic] = useState('order_status')
  const [supportTicket, setSupportTicket] = useState('')
  const [extraService, setExtraService] = useState(serviceOptions[0])
  const [extraRequest, setExtraRequest] = useState('')
  const [language, setLanguage] = useState('English')
  const [voicePreview, setVoicePreview] = useState('')
  const [abdmConsent, setAbdmConsent] = useState(false)
  const [corporatePreview, setCorporatePreview] = useState(false)
  const [grievance, setGrievance] = useState('')
  const [grievanceResult, setGrievanceResult] = useState('')
  const [consents, setConsents] = useState({
    catalog: true,
    prescription: false,
    care: false,
    caregiver: false,
    communications: false,
  })
  const [audit, setAudit] = useState([])
  const [notice, setNotice] = useState('')

  const selectedProduct = products.find((product) => product.id === selectedProductId) || products[0]
  const selectedStore = pharmacies.find((store) => store.id === selectedStoreId) || pharmacies[0]
  const filteredProducts = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase()
    return products.filter((product) =>
      (catalogCategory === 'all' || product.category === catalogCategory)
      && (!needle || `${product.name} ${product.brand} ${product.generic} ${product.category}`.toLocaleLowerCase().includes(needle)))
  }, [catalogCategory, query])

  function recordAudit(action, detail = '') {
    setAudit((current) => [{
      id: `DEMO-AUDIT-${Date.now()}`,
      action,
      detail,
      at: new Date().toISOString(),
    }, ...current].slice(0, 30))
  }

  function setConsent(key, value) {
    setConsents((current) => ({ ...current, [key]: value }))
    recordAudit(value ? 'consent_granted_mock' : 'consent_withdrawn_mock', key)
  }

  function addToCart(product) {
    if (product.schedule === 'X' || product.available < 1) {
      setOrderResult('Blocked: this synthetic fixture is prohibited or unavailable. No override is offered.')
      return
    }
    setCart((current) => {
      const existing = current.find((line) => line.productId === product.id)
      if (existing) return current.map((line) => line.productId === product.id ? { ...line, quantity: Math.min(product.available, line.quantity + 1) } : line)
      return [...current, { productId: product.id, quantity: 1 }]
    })
    setOrderResult('')
    recordAudit('cart_item_added_mock', product.id)
  }

  function evaluateCart() {
    setOrderMockState('none')
    if (!cart.length) {
      setOrderResult('Add a synthetic listed item to test the request flow.')
      return
    }
    if (fulfilment === 'pickup' && !selectedStore.pickup) {
      setOrderResult('BLOCKED · This synthetic store fixture does not offer pickup.')
      return
    }
    if (fulfilment !== 'pickup' && !selectedStore.delivery) {
      setOrderResult('BLOCKED · This synthetic store fixture does not offer delivery.')
      return
    }
    if (fulfilment === 'express' && Number.parseFloat(selectedStore.distance) > 5) {
      setOrderResult('BLOCKED · Express test radius is 5 km; choose another synthetic store or fulfilment fixture.')
      return
    }
    const assessments = cart.map((line) => {
      const product = products.find((item) => item.id === line.productId)
      return evaluateMockOrderLine({
        schedule: safetyFlags.includes('prohibited') ? 'X' : product.schedule,
        prescriptionStatus: safetyFlags.includes('expired_rx') ? 'expired' : prescriptionStatus,
        patientMatch: prescriptionPatientMatch && prescriptionStatus !== 'mismatch',
        prescribedQuantity: prescriptionQuantity,
        requestedQuantity: line.quantity,
        availableQuantity: product.available,
        safetyFlags: safetyFlags.filter((flag) => flag !== 'prohibited' && flag !== 'expired_rx'),
      })
    })
    const blocked = assessments.find((assessment) => assessment.decision === 'blocked')
    if (blocked) {
      const messages = {
        prohibited_schedule: 'Prohibited schedule fixture. No override path.',
        prescription_expired: 'Prescription-required fixture has an expired prescription.',
        prescription_already_used: 'Prescription fixture was already used.',
        prescription_patient_mismatch: 'Synthetic prescription patient does not match the test profile.',
        verified_prescription_required: 'A prescription-required fixture needs a verified, current, patient-matched prescription before a request can proceed.',
        quantity_exceeds_prescribed_amount: 'Requested quantity exceeds the synthetic prescribed quantity.',
        insufficient_mock_stock: 'The selected pharmacy has insufficient synthetic stock.',
        invalid_quantity: 'Enter a positive whole-number quantity.',
      }
      setOrderResult(`BLOCKED · ${messages[blocked.reason] || 'This synthetic request did not pass the mock checks.'}`)
      return
    }
    if (assessments.some((assessment) => assessment.decision === 'pharmacist_review')) {
      setOrderResult('PHARMACIST REVIEW · Synthetic context flags require human review. No clinical assessment or advice was generated.')
      recordAudit('safety_review_required_mock', safetyFlags.join(','))
      return
    }
    if (networkMode === 'offline') {
      setOrderMockState('offline_queued_mock')
      setOrderResult('OFFLINE QUEUE · synthetic request saved in this page session for a sync test. No server, inventory, or real order was changed.')
      recordAudit('offline_request_queued_mock')
      return
    }
    setOrderMockState('request_pending_mock')
    setOrderResult(`REQUEST ONLY · ${selectedStore.name} must confirm availability and complete pharmacist review. No stock was reserved, payment collected, or delivery scheduled.`)
    recordAudit('order_request_created_mock', selectedStore.id)
  }

  function simulatePayment() {
    if (!orderResult.startsWith('REQUEST ONLY')) {
      setOrderResult('Run a valid request fixture first. No payment details are accepted in this demo.')
      return
    }
    const result = paymentOutcome === 'success' ? 'Mock payment succeeded' : 'Mock payment failed'
    setOrderMockState(paymentOutcome === 'success' ? 'payment_succeeded_mock' : 'payment_failed_mock')
    setOrderResult(`${result} · ${paymentMethod.toUpperCase()} fixture only. No gateway was opened, credentials collected, or funds moved.`)
    recordAudit(`payment_${paymentOutcome}_mock`, paymentMethod)
  }

  function syncOfflineRequest() {
    if (orderMockState !== 'offline_queued_mock' || networkMode !== 'online') return
    setOrderMockState('request_pending_mock')
    setOrderResult('SYNCED · the local synthetic request moved to the mock queue. This is not a real API sync or stock reservation.')
    recordAudit('offline_request_synced_mock')
  }

  function simulateOrderUpdate(nextState) {
    if (orderMockState === 'none') {
      setOrderResult('Create a mock request before testing order updates.')
      return
    }
    setOrderMockState(nextState)
    const copy = {
      cancelled_mock: 'Request cancelled in the local fixture. No pharmacy was notified.',
      refund_issued_mock: 'Refund status simulated. No funds moved and no provider callback occurred.',
      picked_up_mock: 'Pickup state simulated. No store handover occurred.',
      delivered_mock: 'Delivery state simulated. No courier was contacted.',
    }
    setOrderResult(copy[nextState])
    recordAudit(nextState, 'Synthetic order timeline')
  }

  function savePrescriptionFixture() {
    if (!consents.prescription) {
      setSafetyResult('Grant the separate synthetic prescription-processing consent first.')
      return
    }
    if (!ocrPreview || !prescriptionReviewed) {
      setSafetyResult('Run the synthetic OCR preview and confirm every displayed field before submitting this mock review.')
      return
    }
    if (prescriptionStatus === 'expired' || prescriptionStatus === 'reused' || prescriptionStatus === 'mismatch') {
      setSafetyResult('BLOCKED · Expired, reused, or patient-mismatched prescription fixture. The review flow cannot override these checks.')
      recordAudit('prescription_blocked_mock', prescriptionStatus)
      return
    }
    setPrescriptionStatus(prescriptionPatientMatch ? 'verified' : 'mismatch')
    setSafetyResult(prescriptionPatientMatch
      ? 'MOCK REVIEW COMPLETE · Synthetic-only prescriber record, patient match, expiry, reuse, and quantity flags are fixtures—not a verified prescription.'
      : 'BLOCKED · Synthetic patient mismatch. The test case cannot progress.')
    recordAudit('prescription_review_mock', prescriptionPatientMatch ? 'synthetic_match' : 'synthetic_mismatch')
  }

  function runSafetyReview() {
    if (safetyFlags.includes('prohibited')) {
      setSafetyResult('BLOCKED · Prohibited Schedule X/NDPS fixture. No human or administrator override is available.')
    } else if (safetyFlags.includes('expired_rx')) {
      setSafetyResult('BLOCKED · Expired prescription fixture.')
    } else if (safetyFlags.length) {
      setSafetyResult('PHARMACIST REVIEW · A synthetic rule flag requires a qualified human decision. This fixture provides no diagnosis, dose, substitute, or treatment advice.')
    } else {
      setSafetyResult('NO SYNTHETIC FLAGS · This is not clinical clearance, does not establish safety, and cannot authorize fulfilment.')
    }
    recordAudit('safety_rules_tested_mock', safetyFlags.join(',') || 'no_flags')
  }

  function addVital(event) {
    event.preventDefault()
    if (!consents.care) return
    if (profileAgeGroup === 'minor' && !guardianConsent) {
      setNotice('Blocked in mock flow: synthetic minor profile needs the guardian-consent fixture before saving.')
      return
    }
    if (!vitalValue.trim()) return
    setVitals((current) => [{ id: Date.now(), type: recordType, value: vitalValue.trim(), at: new Date().toISOString() }, ...current])
    setVitalValue('')
    recordAudit('synthetic_vital_saved', recordType)
  }

  function addReminder(event) {
    event.preventDefault()
    if (!consents.care || !doseText.trim()) return
    setReminders((current) => [{ id: Date.now(), text: doseText, time: reminderTime, status: 'saved_mock' }, ...current])
    setDoseText('')
    recordAudit('reminder_saved_mock', 'User-entered schedule text')
  }

  function submitGrievance(event) {
    event.preventDefault()
    if (!grievance.trim()) return
    const reference = `DEMO-TICKET-${Date.now().toString().slice(-6)}`
    setGrievanceResult(`${reference} · synthetic ticket created. No external contact was sent.`)
    recordAudit('grievance_created_mock', reference)
    setGrievance('')
  }

  function downloadExport() {
    const payload = {
      mock_only: true,
      exported_at: new Date().toISOString(),
      product_ids: cart.map((line) => line.productId),
      vitals,
      reminders,
      audit,
      notice: 'Synthetic local prototype data only. This is not a legal data export.',
    }
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'medvaidyaready-mock-export.json'
    link.click()
    URL.revokeObjectURL(url)
    recordAudit('mock_export_downloaded')
  }

  function resetPrototype() {
    setActiveArea('shop')
    setTestRole('patient')
    setQuery('')
    setCatalogCategory('all')
    setSelectedProductId(products[0].id)
    setSelectedStoreId(pharmacies[0].id)
    setCart([])
    setOrderResult('')
    setPrescriptionStatus('missing')
    setPrescriptionPatientMatch(true)
    setPrescriptionQuantity(1)
    setPrescriptionReviewed(false)
    setOcrPreview(false)
    setSafetyFlags([])
    setSafetyResult('')
    setVitals([])
    setVitalValue('')
    setProfileAgeGroup('adult')
    setGuardianConsent(false)
    setReminders([])
    setDoseText('')
    setConsultation('')
    setLabRequest('')
    setSupportTicket('')
    setExtraRequest('')
    setGrievanceResult('')
    setCouponCode('')
    setSampleAddress('DEMO ADDRESS A')
    setBatchImportResult('')
    setUrgentReview('')
    setEPrescriptionFixture('')
    setOrderMockState('none')
    setInvoicePreview(false)
    setPaymentOutcome('success')
    setFulfilment('same_day')
    setPaymentMethod('upi')
    setNetworkMode('online')
    setRefillConfirmed(false)
    setCaregiverConsent(false)
    setCaregiverDetail('status_only')
    setSubstitutionConsent(false)
    setPackConfirmed(false)
    setQrChecked(false)
    setColdChainChecked(false)
    setConsultMode('chat')
    setLabRequest('')
    setLabType('sample_collection')
    setSupportTopic('order_status')
    setLanguage('English')
    setVoicePreview('')
    setAbdmConsent(false)
    setCorporatePreview(false)
    setGrievance('')
    setConsents({ catalog: true, prescription: false, care: false, caregiver: false, communications: false })
    setConsents({ catalog: true, prescription: false, care: false, caregiver: false, communications: false })
    setAudit([])
    setNotice('Synthetic prototype state cleared from this page.')
  }

  return <section className="marketplace-prototype" aria-labelledby="marketplace-prototype-title">
    <header className="marketplace-prototype-header">
      <div>
        <p className="marketplace-prototype-eyebrow">FULL FEATURE WALKTHROUGH · LOCAL SYNTHETIC DATA</p>
        <h2 id="marketplace-prototype-title">Medicine Marketplace Prototype</h2>
        <p>Exercise customer, pharmacy, care, support, privacy, and provider journeys with fictional fixtures. Nothing here contacts external services or changes live inventory or orders.</p>
      </div>
      <span className="marketplace-prototype-badge">MOCK ONLY</span>
    </header>

    <div className="marketplace-prototype-guard" role="note">
      <strong>Testing environment, not a real pharmacy service</strong>
      <span>Use no real patient, medicine, prescription, address, licence, or payment information. Synthetic approvals are not clinical review, legal verification, payment, fulfilment, or launch approval. Medical decisions remain with a qualified professional.</span>
    </div>
    <div className="marketplace-prototype-replacement" role="note">
      <strong>MOCK DATA · REPLACE BEFORE REAL USE</strong>
      <span> Replace every DEMO/MOCK label, fixture API, synthetic catalogue, and provider name in this screen with approved real data and integrations. Keep clinical decisions, dispensing, payment, and dispatch server-side and human-reviewed.</span>
    </div>
    <div className="marketplace-prototype-links" aria-label="Prototype boundaries">
      <span>API fixture: DEMO only</span><span>Drug source: synthetic</span><span>Prescriber registry: synthetic</span><span>Payment: simulation only</span><span>Courier: simulation only</span>
      <label className="marketplace-prototype-role">Preview role<select value={testRole} onChange={(event) => { setTestRole(event.target.value); setNotice(`Role preview changed to ${event.target.value}. This does not authenticate or change server permissions.`) }}><option value="patient">Patient</option><option value="caregiver">Caregiver</option><option value="pharmacist">Pharmacist</option><option value="pharmacy">Partner pharmacy</option><option value="delivery">Delivery partner</option><option value="doctor">Doctor</option><option value="support">Support agent</option><option value="admin">Compliance admin</option></select></label>
    </div>
    <p className="marketplace-prototype-help">Role preview is for interface testing only; it is not authentication, authorization, a licence check, or permission to access real records.</p>

    {notice && <MockResult>{notice}</MockResult>}
    <nav className="marketplace-prototype-tabs items-stretch" role="tablist" aria-label="Prototype feature groups">
      {areas.map(([id, label]) => <button key={id} type="button" role="tab" id={`prototype-tab-${id}`} aria-selected={activeArea === id} aria-controls={`prototype-panel-${id}`} className={activeArea === id ? 'is-active' : ''} onClick={() => { setActiveArea(id); setNotice('') }}>{label}</button>)}
    </nav>

    <div className="marketplace-prototype-body" role="tabpanel" id={`prototype-panel-${activeArea}`} aria-labelledby={`prototype-tab-${activeArea}`}>
      {activeArea === 'shop' && <>
        <Panel title="Catalog and pharmacy discovery" eyebrow="A1 · B6">
          <label className="marketplace-prototype-field">Search synthetic catalog
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search sample name, brand, or category" />
          </label>
          <label className="marketplace-prototype-field">Catalog category<select value={catalogCategory} onChange={(event) => setCatalogCategory(event.target.value)}><option value="all">All synthetic categories</option>{[...new Set(products.map((product) => product.category))].map((category) => <option key={category}>{category}</option>)}</select></label>
          <div className="marketplace-prototype-columns">
            <div className="marketplace-prototype-list" aria-label="Synthetic catalog products">
              {filteredProducts.map((product) => <article key={product.id} className={selectedProductId === product.id ? 'is-selected' : ''}>
                <button type="button" className="marketplace-prototype-product-select" onClick={() => setSelectedProductId(product.id)}>
                  <strong>{product.name}</strong><span>{product.strength} · {product.form} · {product.schedule}</span><small>{product.category} · {product.available} mock units shown</small>
                </button>
                <button type="button" className="marketplace-prototype-small-button" disabled={product.schedule === 'X' || product.available < 1} onClick={() => addToCart(product)}>Add sample</button>
              </article>)}
              {!filteredProducts.length && <div><p>No synthetic products match this text.</p>{['prodcut alpha', 'product alpa'].includes(query.trim().toLocaleLowerCase()) && <button type="button" className="marketplace-prototype-text-button" onClick={() => setQuery('Product Alpha')}>Possible spelling: Product Alpha · select to search this listing</button>}</div>}
            </div>
            <div className="marketplace-prototype-detail">
              <p className="marketplace-prototype-eyebrow">TEST FIXTURE · {selectedProduct.id}</p>
              <h4>{selectedProduct.name}</h4>
              <p>Brand: {selectedProduct.brand} · Generic: {selectedProduct.generic}</p>
              <p>Manufacturer: {selectedProduct.manufacturer}</p>
              <p>Price: ₹{selectedProduct.price} {selectedProduct.unit} · MRP fixture ₹{selectedProduct.mrp}</p>
              <p>Schedule label: {selectedProduct.schedule} · {['H', 'H1'].includes(selectedProduct.schedule) ? 'Prescription-required test fixture' : 'Not a real saleable product'}</p>
              <p>Uses, doses, interactions, and contraindications: <strong>not supplied by this synthetic fixture.</strong></p>
              <label className="marketplace-prototype-check"><input type="checkbox" checked={substitutionConsent} onChange={(event) => setSubstitutionConsent(event.target.checked)} /><span>Test explicit comparison consent (no therapeutic equivalence is asserted)</span></label>
              {substitutionConsent && <MockResult>Comparison preview only: Brand A fixture ₹42 / sample pack; generic fixture ₹36 / sample pack. No clinical equivalence is established.</MockResult>}
              <button type="button" className="marketplace-prototype-text-button" onClick={() => { setActiveArea('trust'); setNotice('Store and pharmacist identity below are synthetic licence fixtures.') }}>View test pharmacy credentials</button>
            </div>
          </div>
          <h4>Nearby test pharmacies</h4>
          <div className="marketplace-prototype-pharmacies">{pharmacies.map((store) => <button type="button" key={store.id} className={selectedStoreId === store.id ? 'is-selected' : ''} onClick={() => setSelectedStoreId(store.id)}><strong>{store.name}</strong><span>{store.area} · {store.distance}</span><small>{store.products} sample listings · pickup {store.pickup ? 'available' : 'not available'} · delivery {store.delivery ? 'available' : 'not available'}</small></button>)}</div>
          <button type="button" className="marketplace-prototype-text-button" onClick={() => setNotice(`Mock directions to ${selectedStore.name} · ${selectedStore.distance}. No maps provider was called and the location is fictional.`)}>Preview map route for selected test pharmacy</button>
        </Panel>
        <Panel title="Cart, fulfilment, and payment simulation" eyebrow="A2 · A4">
          {!cart.length
            ? <p>Your synthetic cart is empty. Add a product fixture above.</p>
            : <div className="marketplace-prototype-cart">{cart.map((line) => {
              const product = products.find((item) => item.id === line.productId)
              return <article key={line.productId}><div><strong>{product.name}</strong><span>{product.schedule} · {product.strength}</span></div><label>Quantity<input type="number" min="1" max="20" value={line.quantity} onChange={(event) => setCart((current) => current.map((item) => item.productId === line.productId ? { ...item, quantity: Number(event.target.value) || 1 } : item))} /></label><strong>₹{product.price * line.quantity} mock</strong><button type="button" className="marketplace-prototype-text-button" onClick={() => setCart((current) => current.filter((item) => item.productId !== line.productId))}>Remove</button></article>
            })}</div>}
          <div className="marketplace-prototype-inline-fields">
            <label>Fulfilment fixture<select value={fulfilment} onChange={(event) => setFulfilment(event.target.value)}><option value="scheduled">Scheduled</option><option value="same_day">Same-day sample</option><option value="express">Express sample</option><option value="pickup">Store pickup</option></select></label>
            <label>Payment method fixture<select value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)}><option value="upi">UPI sandbox fixture</option><option value="card">Card sandbox fixture</option><option value="netbanking">Netbanking fixture</option><option value="wallet">Wallet fixture</option><option value="cod">Cash on delivery fixture</option></select></label>
            <label>Payment result fixture<select value={paymentOutcome} onChange={(event) => setPaymentOutcome(event.target.value)}><option value="success">Simulate success</option><option value="failure">Simulate failure</option></select></label>
            <label>Network mode<select value={networkMode} onChange={(event) => setNetworkMode(event.target.value)}><option value="online">Online test</option><option value="offline">Offline queue test</option></select></label>
            <label>Prescribed test quantity<input type="number" min="1" max="20" value={prescriptionQuantity} onChange={(event) => setPrescriptionQuantity(Number(event.target.value) || 1)} /></label>
            <label>Coupon fixture<input value={couponCode} onChange={(event) => setCouponCode(event.target.value.toUpperCase())} placeholder="Try DEMO10" /></label>
            <label>Saved address fixture<select value={sampleAddress} onChange={(event) => setSampleAddress(event.target.value)}><option>DEMO ADDRESS A</option><option>DEMO ADDRESS B</option></select></label>
          </div>
          {couponCode && <MockResult>{couponCode === 'DEMO10' ? 'DEMO10 coupon fixture applied for preview only.' : 'Coupon not recognized in the synthetic catalogue.'} Taxes are illustrative and require accounting review.</MockResult>}
          <div className="marketplace-prototype-actions"><button type="button" className="storefront-button" disabled={!['patient', 'caregiver'].includes(testRole)} onClick={evaluateCart}>Check and create mock request</button><button type="button" className="storefront-button secondary" disabled={!['patient', 'caregiver'].includes(testRole)} onClick={simulatePayment}>Simulate payment outcome</button><button type="button" className="storefront-button secondary" onClick={() => setInvoicePreview(true)}>Preview GST invoice fixture</button><button type="button" className="storefront-button secondary" disabled={orderMockState !== 'offline_queued_mock' || networkMode !== 'online'} onClick={syncOfflineRequest}>Sync queued request</button></div>
          {orderResult && <MockResult tone={orderResult.startsWith('BLOCKED') ? 'danger' : orderResult.startsWith('PHARMACIST') ? 'warning' : 'info'}>{orderResult}</MockResult>}
          {invoicePreview && <MockResult>DEMO TAX INVOICE PREVIEW · {sampleAddress} · synthetic line items only · GSTIN/HSN/tax values are not validated and this is not a valid invoice.</MockResult>}
          <p className="marketplace-prototype-footnote">Address values are fictional. GST, returns, merchant-specific rules, and fulfilment terms require review and real provider integration.</p>
          <div className="marketplace-prototype-actions">
            <button type="button" className="marketplace-prototype-small-button" disabled={orderMockState === 'none'} onClick={() => simulateOrderUpdate('cancelled_mock')}>Simulate cancellation</button>
            <button type="button" className="marketplace-prototype-small-button" disabled={orderMockState === 'none'} onClick={() => simulateOrderUpdate('refund_issued_mock')}>Simulate return / refund</button>
            <button type="button" className="marketplace-prototype-small-button" disabled={testRole !== 'delivery' || orderMockState === 'none'} onClick={() => simulateOrderUpdate('picked_up_mock')}>Courier pickup state</button>
            <button type="button" className="marketplace-prototype-small-button" disabled={testRole !== 'delivery' || orderMockState === 'none'} onClick={() => simulateOrderUpdate('delivered_mock')}>Courier delivered state</button>
          </div>
          <p className="marketplace-prototype-help">Order test state: {orderMockState.replaceAll('_', ' ')} · {fulfilment} fulfilment fixture. Actions never contact a courier, bank, or store. The cancellation/refund preview is a test state, not a financial or legal policy.</p>
        </Panel>
        <Panel title="Batch, expiry, and cold-chain evidence" eyebrow="B5">
          <p>{selectedProduct.batch} · expiry fixture {selectedProduct.expiry} · storage {selectedProduct.coldChain ? 'cold-chain sample' : 'ambient sample'}.</p>
          <div className="marketplace-prototype-actions"><button type="button" className="storefront-button secondary" disabled={testRole !== 'admin' && testRole !== 'pharmacist'} onClick={() => { setBatchImportResult('DEMO LIST IMPORTED · 2 synthetic NSQ/spurious rows · no authoritative CDSCO feed contacted'); recordAudit('synthetic_batch_list_imported') }}>Import monthly mock batch list</button><button type="button" className="storefront-button secondary" onClick={() => setNotice('Batch query ran against the synthetic local fixture only.')}>Check sample batch</button></div>
          {batchImportResult && <MockResult tone="warning">{batchImportResult} · alert template queued within the 24-hour test window. No real batch has been flagged.</MockResult>}
          <div className="marketplace-prototype-checks">
            <label className="marketplace-prototype-check"><input type="checkbox" checked={packConfirmed} onChange={(event) => setPackConfirmed(event.target.checked)} /><span>Mark sample dispatch pack photo fixture reviewed</span></label>
            <label className="marketplace-prototype-check"><input type="checkbox" checked={qrChecked} onChange={(event) => setQrChecked(event.target.checked)} /><span>Simulate QR fixture check</span></label>
            <label className="marketplace-prototype-check"><input type="checkbox" checked={coldChainChecked} onChange={(event) => setColdChainChecked(event.target.checked)} /><span>Review synthetic temperature logger proof</span></label>
          </div>
          <MockResult>{packConfirmed || qrChecked || coldChainChecked ? 'Fixture evidence marked for UI testing only. It does not establish authenticity, a valid batch, temperature compliance, or delivery time.' : 'No mock evidence reviewed yet.'}</MockResult>
        </Panel>
      </>}

      {activeArea === 'safety' && <>
        <Panel title="Clinical safety rules test" eyebrow="B1">
          <p>Choose fictional flags to check routing. These controls do not evaluate a person or medicine and never return a treatment recommendation.</p>
          <div className="marketplace-prototype-checks">
            {[
              ['allergy', 'Synthetic allergy flag'],
              ['pregnancy', 'Synthetic pregnancy/lactation flag'],
              ['age', 'Synthetic age-limit flag'],
              ['renal', 'Synthetic renal-function flag'],
              ['hepatic', 'Synthetic hepatic-function flag'],
              ['interaction', 'Synthetic interaction/duplicate-therapy flag'],
              ['narrow_therapeutic_index', 'Synthetic narrow-therapeutic-index warning'],
              ['dose_limit', 'Synthetic dose-limit flag'],
              ['frequency_limit', 'Synthetic frequency-limit flag'],
              ['duration_limit', 'Synthetic duration-limit flag'],
              ['expired_rx', 'Expired prescription fixture'],
              ['prohibited', 'Prohibited Schedule X/NDPS fixture'],
            ].map(([key, label]) => <label className="marketplace-prototype-check" key={key}><input type="checkbox" checked={safetyFlags.includes(key)} onChange={(event) => setSafetyFlags((current) => event.target.checked ? [...current, key] : current.filter((item) => item !== key))} /><span>{label}</span></label>)}
          </div>
          <div className="marketplace-prototype-actions"><button type="button" className="storefront-button" onClick={runSafetyReview}>Run synthetic safety route</button><button type="button" className="storefront-button secondary" disabled={testRole !== 'patient' && testRole !== 'caregiver'} onClick={() => { setUrgentReview(`DEMO-URGENT-${Date.now().toString().slice(-5)} · pharmacist fast-lane review requested`); recordAudit('urgent_review_requested_mock') }}>Request urgent pharmacist review</button></div>
          {safetyResult && <MockResult tone={safetyResult.startsWith('BLOCKED') ? 'danger' : safetyResult.startsWith('PHARMACIST') ? 'warning' : 'info'}>{safetyResult}</MockResult>}
          {urgentReview && <MockResult tone="warning">{urgentReview} · no dispensing priority is guaranteed. Severe symptoms, overdose, or self-harm: call 112; Tele-MANAS 14416 for mental-health support. This is not an emergency service.</MockResult>}
        </Panel>
        <Panel title="Prescription upload, OCR, and e-Rx review" eyebrow="A3 · B2">
          <p>Upload is represented by a synthetic fixture only; no file selector accepts real prescriptions. Test patient, prescriber, expiry, reuse, and quantity fields below.</p>
          <div className="marketplace-prototype-inline-fields">
            <label>Prescription fixture status<select value={prescriptionStatus} onChange={(event) => setPrescriptionStatus(event.target.value)}><option value="missing">Missing</option><option value="scanned">Scanned, unreviewed</option><option value="verified">Synthetic pharmacist-reviewed</option><option value="expired">Expired</option><option value="reused">Already used fixture</option><option value="mismatch">Patient mismatch fixture</option></select></label>
            <label>Test patient match<select value={String(prescriptionPatientMatch)} onChange={(event) => setPrescriptionPatientMatch(event.target.value === 'true')}><option value="true">Match</option><option value="false">Mismatch</option></select></label>
            <label>Unique Rx identifier<input value="DEMO-RX-001" readOnly aria-label="Synthetic prescription ID" /></label>
            <label>Prescriber registry source<input value="DEMO ONLY · Sample Registration Registry" readOnly /></label>
          </div>
          <div className="marketplace-prototype-actions"><button type="button" className="storefront-button secondary" disabled={!consents.prescription} onClick={() => { setOcrPreview(true); setPrescriptionReviewed(false); setPrescriptionStatus('scanned'); recordAudit('synthetic_ocr_preview') }}>Preview synthetic OCR fields</button><button type="button" className="storefront-button" disabled={testRole !== 'pharmacist' || !consents.prescription || !ocrPreview || !prescriptionReviewed} onClick={savePrescriptionFixture}>Submit synthetic pharmacist review</button></div>
          {testRole !== 'pharmacist' && <p className="marketplace-prototype-help">Switch the role preview to Pharmacist to test the human-review action. This role switch is not authorization.</p>}
          {!consents.prescription && <p className="marketplace-prototype-help">Grant Prescription processing consent in Privacy & operations to exercise this synthetic flow.</p>}
          {ocrPreview && <div className="marketplace-prototype-extraction"><strong>Extracted fixture fields · confidence is synthetic</strong><ul><li>Product: DEMO ITEM A · confidence 0.88</li><li>Strength: TEST DATA ONLY · confidence 0.67</li><li>Quantity: 1 test unit · confidence 0.41 (human confirmation required)</li><li>Prescriber: DEMO REGISTERED PERSON · not an actual registration lookup</li><li>Expiry: synthetic future date · no real prescription document</li></ul><label className="marketplace-prototype-check"><input type="checkbox" checked={prescriptionReviewed} onChange={(event) => setPrescriptionReviewed(event.target.checked)} /><span>I reviewed and confirmed every synthetic field shown above.</span></label></div>}
          {safetyResult && <MockResult>{safetyResult}</MockResult>}
          <p>Every review state remains synthetic and cannot authorize a real order, dispensing, or prescription reuse.</p>
        </Panel>
        <Panel title="Patient information pack preview" eyebrow="B3">
          <p>This preview tests placement and language selection, not medicine instructions. No dose, duration, contraindication, interaction, or missed-dose advice is generated.</p>
          <div className="marketplace-prototype-info-pack"><strong>DEMO ONLY · Sample Patient Information Pack</strong><span>Product: DEMO ITEM A · label source: synthetic fixture</span><span>Use the pharmacist-reviewed leaflet supplied by the dispensing pharmacy.</span><span>Missed dose: check with your doctor or pharmacist.</span><span>Not medical advice. This is not an emergency service and does not replace 112.</span><span>Language preview: {language} · translation needs fluent and clinical review.</span></div>
          <button type="button" className="storefront-button secondary" onClick={() => setNotice('Synthetic information pack preview displayed; no clinical copy was used.')}>Preview in-app / print layout</button>
        </Panel>
      </>}

      {activeArea === 'care' && <>
        <Panel title="Health locker and family records" eyebrow="A7 · B11">
          <p>Store test-only records under separate purposes. No diagnosis or inferred condition is captured.</p>
          <label className="marketplace-prototype-field">Family profile age group<select value={profileAgeGroup} onChange={(event) => setProfileAgeGroup(event.target.value)}><option value="adult">Adult test profile</option><option value="minor">Minor test profile</option></select></label>
          {profileAgeGroup === 'minor' && <label className="marketplace-prototype-check"><input type="checkbox" checked={guardianConsent} onChange={(event) => setGuardianConsent(event.target.checked)} /><span>Simulate verified guardian consent fixture (not legally verified)</span></label>}
          <label className="marketplace-prototype-field">Synthetic record type<select value={recordType} onChange={(event) => setRecordType(event.target.value)}><option>Synthetic test record</option><option>Synthetic visit record</option><option>Synthetic vaccination record</option><option>Synthetic lab record</option></select></label>
          <form className="marketplace-prototype-inline-fields" onSubmit={addVital}><label>Test value (not interpreted)<input value={vitalValue} onChange={(event) => setVitalValue(event.target.value)} placeholder="Enter fixture value" required /></label><button type="submit" className="storefront-button" disabled={!consents.care}>Save synthetic record</button></form>
          {!consents.care && <p className="marketplace-prototype-help">Grant Care records consent in Privacy & operations to save local test records.</p>}
          {vitals.map((item) => <p className="marketplace-prototype-list-row" key={item.id}><strong>{item.type}</strong> · {item.value} · saved locally as a test fixture</p>)}
          <button type="button" className="storefront-button secondary" onClick={() => setNotice('Family profile fixture opened. The profile belongs to a fictional test household.')}>Open family profile fixture</button>
        </Panel>
        <Panel title="Dose and refill reminders" eyebrow="A7 · B7">
          <p>Reminder text is user-entered and replayed verbatim. This browser preview does not ring, schedule native alarms, send messages, or sync offline.</p>
          <form className="marketplace-prototype-inline-fields" onSubmit={addReminder}>
            <label>Exact schedule text<input value={doseText} onChange={(event) => setDoseText(event.target.value)} placeholder="Enter your own test text" required /></label>
            <label>Local time<input type="time" value={reminderTime} onChange={(event) => setReminderTime(event.target.value)} required /></label>
            <button type="submit" className="storefront-button" disabled={!consents.care}>Save reminder fixture</button>
          </form>
          {reminders.map((item) => <article className="marketplace-prototype-list-row" key={item.id}><strong>{item.time}</strong> · {item.text}<div className="marketplace-prototype-actions"><button type="button" className="marketplace-prototype-small-button" onClick={() => { setReminders((current) => current.map((reminder) => reminder.id === item.id ? { ...reminder, status: 'taken_mock' } : reminder)); recordAudit('dose_taken_mock') }}>Taken</button><button type="button" className="marketplace-prototype-small-button" onClick={() => { setReminders((current) => current.map((reminder) => reminder.id === item.id ? { ...reminder, status: 'snoozed_mock' } : reminder)); recordAudit('dose_snoozed_mock') }}>Snooze</button><button type="button" className="marketplace-prototype-small-button" onClick={() => { setReminders((current) => current.map((reminder) => reminder.id === item.id ? { ...reminder, status: 'skipped_mock' } : reminder)); recordAudit('dose_skipped_mock') }}>Skip</button><span>{item.status}</span></div></article>)}
          <p className="marketplace-prototype-help">Missed-dose text: check with your doctor or pharmacist. Caregiver status is hidden unless the patient allows it.</p>
        </Panel>
        <Panel title="Caregiver access and missed-dose alerts" eyebrow="B7">
          <label className="marketplace-prototype-check"><input type="checkbox" checked={caregiverConsent} onChange={(event) => setCaregiverConsent(event.target.checked)} /><span>Link a synthetic caregiver and opt in to simulated alerts</span></label>
          <label className="marketplace-prototype-field">Caregiver visibility<select value={caregiverDetail} onChange={(event) => setCaregiverDetail(event.target.value)}><option value="status_only">Status only (Morning dose missed)</option><option value="medicine_allowed">Medicine name allowed by patient</option></select></label>
          <button type="button" className="storefront-button secondary" disabled={!caregiverConsent || !consents.caregiver} onClick={() => { setNotice(`Mock caregiver alert: ${caregiverDetail === 'status_only' ? 'Morning dose missed' : 'DEMO ITEM A · status only'}. STOP opt-out included. No SMS/WhatsApp was sent.`); recordAudit('caregiver_alert_mock') }}>Simulate caregiver alert</button>
          {(!caregiverConsent || !consents.caregiver) && <p className="marketplace-prototype-help">Link opt-in and caregiver notification consent are both required to test the simulated alert.</p>}
        </Panel>
        <Panel title="Doctor consultation and lab booking" eyebrow="A5 · A6">
          <div className="marketplace-prototype-inline-fields"><label>Consultation mode<select value={consultMode} onChange={(event) => setConsultMode(event.target.value)}><option value="chat">Chat simulation</option><option value="audio">Audio simulation</option><option value="video">Video simulation</option></select></label><button type="button" className="storefront-button" onClick={() => { setConsultation(`DEMO-CONSULT-${Date.now().toString().slice(-5)} · request pending mock`); recordAudit('consultation_requested_mock', consultMode) }}>Request mock consultation</button></div>
          {consultation && <MockResult>{consultation} · no clinician or video provider contacted; no e-prescription generated.</MockResult>}
          <div className="marketplace-prototype-actions"><button type="button" className="storefront-button secondary" disabled={testRole !== 'doctor' || !consultation || !consents.prescription} onClick={() => { setEPrescriptionFixture(`DEMO-EPRESCRIPTION-${Date.now().toString().slice(-5)} · issued test fixture · pharmacist review still required`); setPrescriptionStatus('scanned'); recordAudit('eprescription_issued_mock') }}>Issue synthetic e-prescription</button></div>
          {(testRole !== 'doctor' || !consents.prescription) && <p className="marketplace-prototype-help">Switch role preview to Doctor and grant prescription-processing consent to test this fixture. This does not authenticate a clinician.</p>}
          {ePrescriptionFixture && <MockResult>{ePrescriptionFixture}</MockResult>}
          <div className="marketplace-prototype-inline-fields"><label>Lab fixture<select value={labType} onChange={(event) => setLabType(event.target.value)}><option value="sample_collection">Sample collection booking</option><option value="sample_test">Synthetic test request</option><option value="report_import">Synthetic report import</option></select></label><button type="button" className="storefront-button secondary" onClick={() => { setLabRequest(`DEMO-LAB-${Date.now().toString().slice(-5)} · ${labType} pending`); recordAudit('lab_request_mock', labType) }}>Create lab request</button><button type="button" className="storefront-button secondary" disabled={!labRequest} onClick={() => { setLabRequest((current) => `${current.split(' · ')[0]} · synthetic report fixture ready (not interpreted)`); recordAudit('synthetic_lab_report_ready') }}>Advance sample report</button></div>
          {labRequest && <MockResult>{labRequest} · no sample, real report, or appointment exists.</MockResult>}
        </Panel>
        <Panel title="Chronic refill and membership plan" eyebrow="A8 · A9 · B13">
          <label className="marketplace-prototype-field">Monthly fixture plan<select value={monthlyPlan} onChange={(event) => setMonthlyPlan(event.target.value)}><option value="sample_monthly">Sample monthly basket</option><option value="sample_delivery">Sample free-delivery membership</option><option value="sample_pharmacist">Sample pharmacist-access plan</option></select></label>
          <label className="marketplace-prototype-check"><input type="checkbox" checked={refillConfirmed} onChange={(event) => setRefillConfirmed(event.target.checked)} /><span>Explicitly confirm this synthetic refill preview (no automatic ordering)</span></label>
          <button type="button" className="storefront-button" disabled={!refillConfirmed} onClick={() => { setNotice(`${monthlyPlan} preview created. No payment, recurring charge, or order is scheduled.`); recordAudit('refill_preview_mock', monthlyPlan) }}>Preview confirmed refill</button>
          <p>Wallet: 120 DEMO points · membership: sample fixture only · rupee value/cashback is not redeemable.</p>
        </Panel>
      </>}

      {activeArea === 'services' && <>
        <Panel title="Non-clinical information assistant" eyebrow="A13">
          <p>{triageDisclaimer}</p>
          <div className="marketplace-prototype-info-pack"><strong>Approved-library fixture</strong><span>Choose an app workflow, store listing, privacy, or order-status topic for a sample answer.</span><span>Health questions are handed to a qualified pharmacist/doctor. No symptoms are assessed in this prototype.</span></div>
          <button type="button" className="storefront-button secondary" onClick={() => setNotice('Information response: this demo can explain app workflows only. For health concerns contact a qualified healthcare professional; call 112 for emergencies.')}>Preview bounded assistant response</button>
        </Panel>
        <Panel title="Support, call, WhatsApp, and grievance routes" eyebrow="A10 · B12">
          <label className="marketplace-prototype-field">Support topic<select value={supportTopic} onChange={(event) => setSupportTopic(event.target.value)}><option value="order_status">Order status</option><option value="privacy_request">Privacy request</option><option value="pharmacy_complaint">Pharmacy complaint</option><option value="payment_issue">Mock payment issue</option></select></label>
          <div className="marketplace-prototype-actions"><button type="button" className="storefront-button" onClick={() => { setSupportTicket(`DEMO-SUPPORT-${Date.now().toString().slice(-5)} · ${supportTopic} · response target: synthetic SLA`); recordAudit('support_ticket_mock', supportTopic) }}>Open support ticket</button><button type="button" className="storefront-button secondary" onClick={() => setNotice('Call and WhatsApp destinations are mock-only. No contact was started.')}>Preview call / WhatsApp options</button></div>
          {supportTicket && <MockResult>{supportTicket} · no real agent was notified and no 24×7 SLA is claimed.</MockResult>}
          <label className="marketplace-prototype-check"><input type="checkbox" checked={consents.communications} onChange={(event) => setConsent('communications', event.target.checked)} /><span>Opt in to synthetic SMS/WhatsApp template testing</span></label>
          <div className="marketplace-prototype-inline-fields"><label>Monthly message spend cap fixture (₹)<input type="number" min="0" max="500" defaultValue="100" /></label><label>Template status<select defaultValue="not_registered"><option value="not_registered">DLT template not registered</option><option value="mock_registered">Synthetic template approval fixture</option></select></label><button type="button" className="storefront-button secondary" disabled={!consents.communications} onClick={() => { setNotice('Mock communication template queued with STOP opt-out. No message was sent; DLT approval was not checked.'); recordAudit('message_template_test_mock') }}>Test notification template</button></div>
          <form className="marketplace-prototype-inline-fields" onSubmit={submitGrievance}><label>Grievance test text<input value={grievance} onChange={(event) => setGrievance(event.target.value)} placeholder="Synthetic issue only" required /></label><button type="submit" className="storefront-button secondary">Create grievance fixture</button></form>
          {grievanceResult && <MockResult>{grievanceResult}</MockResult>}
        </Panel>
        <Panel title="Regional language, voice, and accessibility" eyebrow="B8">
          <div className="marketplace-prototype-inline-fields"><label>Language preview<select value={language} onChange={(event) => setLanguage(event.target.value)}><option>English</option><option>Hindi</option><option>Telugu</option><option>Tamil</option><option>Bengali</option><option>Marathi</option><option>Kannada</option></select></label><button type="button" className="storefront-button secondary" onClick={() => { setVoicePreview('DEMO ONLY · Sample medicine request transcript'); setNotice('Voice transcript fixture selected. No microphone was opened.') }}>Insert voice transcript fixture</button></div>
          {voicePreview && <MockResult>{voicePreview} · language {language}</MockResult>}
          <div className="marketplace-prototype-checks">{['Large text preview', 'Keyboard focus check', 'Screen-reader labels reviewed', 'Reduced-motion preference'].map((label) => <label className="marketplace-prototype-check" key={label}><input type="checkbox" /><span>{label} · local visual check</span></label>)}</div>
          <p>Translation labels are prototype copy and require fluent review; this panel does not claim WCAG 2.2 AA conformance.</p>
        </Panel>
        <Panel title="Additional care services" eyebrow="A11">
          <div className="marketplace-prototype-inline-fields"><label>Service fixture<select value={extraService} onChange={(event) => setExtraService(event.target.value)}>{serviceOptions.map((service) => <option key={service}>{service}</option>)}</select></label><button type="button" className="storefront-button" onClick={() => { setExtraRequest(`DEMO-SERVICE-${Date.now().toString().slice(-5)} · ${extraService} request pending`); recordAudit('optional_service_mock', extraService) }}>Request sample service</button></div>
          {extraRequest && <MockResult>{extraRequest} · no provider was contacted.</MockResult>}
        </Panel>
        <Panel title="Partner API, widget, and corporate invoice" eyebrow="A12">
          <p>Test an integration preview without creating credentials, exposing a real API key, or sending data.</p>
          <pre className="marketplace-prototype-code"><code>{'<script src="https://demo.invalid/medicine-widget.js" data-mode="synthetic"></script>'}</code></pre>
          <div className="marketplace-prototype-actions"><button type="button" className="storefront-button secondary" onClick={() => setNotice('Widget preview loaded from a local fixture. No network request was made.')}>Preview partner widget</button><button type="button" className="storefront-button secondary" onClick={() => setCorporatePreview(true)}>Create claim-ready invoice preview</button></div>
          {corporatePreview && <MockResult>DEMO INVOICE · synthetic items only · GST/tax figures not validated · not valid for a claim or accounting record.</MockResult>}
          <p>Insurer billing and wearables/device partners remain sandbox-only. Never paste production credentials into this screen.</p>
        </Panel>
      </>}

      {activeArea === 'trust' && <>
        <Panel title="Purpose-based consent and privacy" eyebrow="B11">
          <p>Each purpose is independent. Revoke a purpose to stop the corresponding mock flow. Consent here applies only to this page's temporary synthetic state.</p>
          <div className="marketplace-prototype-checks">
            {[
              ['catalog', 'Public catalog test preferences'],
              ['prescription', 'Synthetic prescription processing'],
              ['care', 'Synthetic health records and reminders'],
              ['caregiver', 'Caregiver status notifications'],
              ['communications', 'Mock SMS/WhatsApp templates'],
            ].map(([key, label]) => <label className="marketplace-prototype-check" key={key}><input type="checkbox" checked={consents[key]} onChange={(event) => setConsent(key, event.target.checked)} /><span>{label}</span></label>)}
          </div>
          <div className="marketplace-prototype-actions"><button type="button" className="storefront-button secondary" onClick={downloadExport}>Export synthetic test data</button><button type="button" className="storefront-button danger" onClick={resetPrototype}>Clear prototype data</button></div>
          <p>This is not a backend data-access/deletion workflow, legal consent record, parental-consent verification, or breach-response mechanism.</p>
        </Panel>
        <Panel title="Pharmacy credentials, responsible pharmacist, and audit" eyebrow="B12">
          <div className="marketplace-prototype-pharmacies">{pharmacies.map((store) => <article key={store.id}><strong>{store.name}</strong><span>Licence: {store.license} · status: DEMO UNVERIFIED</span><span>Responsible pharmacist: {store.pharmacist} · DEMO ONLY</span><small>No authority check or licence evidence is connected.</small></article>)}</div>
          <h4>Local audit timeline</h4>
          {!audit.length ? <p>No actions recorded during this prototype session.</p> : <ol className="marketplace-prototype-audit">{audit.map((entry) => <li key={entry.id}><strong>{entry.action.replaceAll('_', ' ')}</strong><span>{entry.detail || 'synthetic event'}</span><time>{new Date(entry.at).toLocaleString()}</time></li>)}</ol>}
        </Panel>
        <Panel title="ABDM/ABHA sandbox consent" eyebrow="B10">
          <label className="marketplace-prototype-check"><input type="checkbox" checked={abdmConsent} onChange={(event) => setAbdmConsent(event.target.checked)} /><span>Consent to preview a synthetic ABDM sandbox connection (no ABHA ID)</span></label>
          <button type="button" className="storefront-button secondary" disabled={!abdmConsent} onClick={() => { setNotice('ABDM sandbox fixture connected for this preview only. No ABHA authentication, record import, or write-back occurred.'); recordAudit('abdm_sandbox_preview_mock') }}>Preview consent handoff</button>
        </Panel>
      </>}
    </div>

    <footer className="marketplace-prototype-footer">
      <span>Local, in-memory synthetic prototype · not production-ready · existing marketplace routes remain separate</span>
      <button type="button" className="marketplace-prototype-text-button" onClick={resetPrototype}>Reset this prototype</button>
    </footer>
  </section>
}
