import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { apiRequest } from './lib/api'
import { isLocalDemoBuild, isLocalDemoMode } from './lib/localDemoMode'
import { localDemoProviderNames, localDemoReadinessChecks } from './lib/localDemoData'
import {
  customerTabs,
  getFeatureCategories,
  storeTabs,
} from './lib/providerFeatureNavigation'
import {
  getMockMarketplaceScenarios,
  mockMarketplaceProviders,
  runMockMarketplaceAcceptanceSuite,
} from './lib/mockMarketplaceSafety'
import { formatLocalizedDateTime, useLocalization } from './lib/localization'
import './ProviderMockWorkspace.css'

const AIMockWorkbench = lazy(() => import('./AIMockWorkbench'))
const MarketplacePrototype = lazy(() => import('./MarketplacePrototype'))
const MedicineShareOperations = lazy(() => import('./MedicineShareOperations'))
const demoBuildEnabled = import.meta.env.VITE_DEMO_BUILD === 'true'

const workflows = {
  teleconsultation: {
    label: 'Teleconsultation',
    customerLabel: 'Consultation request',
    provider: localDemoProviderNames.teleconsultation,
    flag: 'teleconsultation',
    sequence: ['request_pending_mock', 'time_confirmed_mock', 'session_complete_mock'],
    steps: ['Request saved', 'Time confirmed', 'Session simulation complete'],
  },
  lab_request: {
    label: 'Labs',
    customerLabel: 'Lab request',
    provider: localDemoProviderNames.lab_request,
    flag: 'lab_requests',
    sequence: ['request_pending_mock', 'collection_scheduled_mock', 'sample_received_mock', 'report_ready_mock'],
    steps: ['Request saved', 'Collection scheduled', 'Sample received', 'Fixture report ready'],
  },
  health_record: {
    label: 'Health records',
    customerLabel: 'Record vault',
    provider: localDemoProviderNames.health_record,
    flag: 'health_records',
    sequence: ['record_pending_mock', 'record_saved_mock'],
    steps: ['Record selected', 'Synthetic record saved'],
  },
  payment_request: {
    label: 'Payments',
    customerLabel: 'Payment test',
    provider: localDemoProviderNames.payment_request,
    flag: 'payments',
    sequence: ['checkout_created_mock', 'payment_succeeded_mock', 'refund_issued_mock'],
    steps: ['Test checkout created', 'Mock payment succeeded', 'Mock refund completed'],
  },
  subscription: {
    label: 'Subscriptions',
    customerLabel: 'Store plan',
    provider: localDemoProviderNames.subscription,
    flag: 'subscriptions',
    sequence: ['plan_selected_mock', 'trial_active_mock', 'subscription_cancelled_mock'],
    steps: ['Plan selected', 'Trial active', 'Subscription cancelled'],
  },
  delivery_tracking: {
    label: 'Delivery',
    customerLabel: 'Delivery tracking',
    provider: localDemoProviderNames.delivery_tracking,
    flag: 'delivery_tracking',
    sequence: ['request_queued_mock', 'courier_assigned_mock', 'picked_up_mock', 'out_for_delivery_mock', 'delivered_mock'],
    steps: ['Request queued', 'Mock courier assigned', 'Mock pickup', 'Mock delivery in progress', 'Mock delivery complete'],
  },
  compliance: {
    label: 'Compliance',
    customerLabel: 'Compliance checklist',
    provider: localDemoProviderNames.compliance,
    flag: 'compliance_workflows',
    sequence: ['checklist_open_mock', 'review_started_mock', 'follow_up_mock', 'checklist_complete_mock'],
    steps: ['Checklist open', 'Review started', 'Follow-up needed', 'Checklist marked complete'],
  },
}

const consentPurpose = {
  teleconsultation: 'teleconsultation',
  lab_request: 'lab_requests',
  health_record: 'health_records',
  payment_request: 'payments',
  delivery_tracking: 'delivery_tracking',
}

const initialForm = {
  teleconsultation: 'video',
  lab_request: 'sample_wellness_panel',
  health_record: 'sample_lab_record',
  payment_request: '499',
  subscription: 'starter_monthly',
  delivery_tracking: 'DEMO-ORDER-1001',
  compliance: 'privacy_retention_review',
}

function workflowPath(audience) {
  return audience === 'store'
    ? '/api/store/provider-workflows'
    : '/api/customer/provider-workflows'
}

function SyntheticRuleLab({ phase, mockPreviewOnly = false }) {
  const scenarios = {
    p1: [
      { id: 'schedule', label: 'Prohibited schedule', rule: 'schedule', payload: { schedule: 'NDPS' } },
      { id: 'prescription', label: 'Submitted prescription', rule: 'prescription', payload: { prescription_status: 'submitted' } },
      { id: 'quantity', label: 'Quantity over remaining Rx', rule: 'remaining_quantity', payload: { prescribed_quantity: 10, previously_dispensed: 8, requested: 3 } },
      { id: 'mrp', label: 'Price above MRP', rule: 'mrp', payload: { price_paise: 1235, mrp_paise: 1234 } },
      { id: 'guardian', label: 'Minor guardian consent', rule: 'guardian_consent', payload: { is_minor: true, guardian_verified: false, consent_granted: false } },
      { id: 'payment_credentials', label: 'Payment credential rejection', rule: 'payment_credentials', payload: { card_number: '4111111111111111' } },
    ],
    p2: [
      { id: 'substitution', label: 'Exact-field substitution check', rule: 'substitution', payload: { prescribed_brand: 'MOCK-BRAND', candidate_brand: 'MOCK-GENERIC', composition: 'Mock salt', strength: '500 mg', dosage_form: 'tablet', candidate_composition: 'Mock salt', candidate_strength: '250 mg', candidate_dosage_form: 'tablet', narrow_therapeutic_index: false, pharmacist_consent: true } },
      { id: 'urgent', label: 'Urgent pharmacist review', rule: 'urgent_order', payload: { pharmacist_available: false, identity_verified: true, prescription_valid: true, schedule_allowed: true } },
      { id: 'cold_chain', label: 'Cold-chain excursion', rule: 'cold_chain', payload: { cold_chain_required: true, temperature_evidence_present: true, excursion_reported: true } },
      { id: 'adherence', label: 'User-entered reminder', rule: 'adherence_reminder', payload: { consent_granted: true, schedule_text: 'Take at 8 AM' } },
    ],
    p3: [
      { id: 'abha', label: 'ABHA sandbox consent', rule: 'abha_consent', payload: { purpose_consent: true, abha_sandbox: true, provider_terms_accepted: true, legal_reviewed: true } },
      { id: 'partner', label: 'Partner sandbox gate', rule: 'partner_distribution', payload: { contract_approved: true, sandbox_only: true, consented: true, rate_limited: true } },
      { id: 'model', label: 'AI kill-switch/human override', rule: 'model_governance', payload: { kill_switch_enabled: true, intended_purpose_documented: true, eval_passed: true, human_override_present: true } },
      { id: 'supply', label: 'Synthetic supply preview', rule: 'supply_planning', payload: { synthetic_records: true, cold_chain_evidence: true, approval_present: true } },
    ],
  }
  const [scenarioId, setScenarioId] = useState(scenarios[phase][0].id)
  const [result, setResult] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const selected = scenarios[phase].find((item) => item.id === scenarioId) || scenarios[phase][0]

  async function runScenario() {
    if (mockPreviewOnly) return
    setBusy(true)
    setError('')
    setResult(null)
    try {
      const p1GovernanceRules = new Set(['guardian_consent', 'payment_credentials'])
      const path = phase === 'p1'
        ? (p1GovernanceRules.has(selected.rule) ? '/api/synthetic/p1/governance/evaluate' : '/api/synthetic/p1/evaluate')
        : phase === 'p2'
          ? '/api/synthetic/p2/evaluate'
          : '/api/synthetic/p3/evaluate'
      const response = await apiRequest(path, { method: 'POST', body: { rule: selected.rule, payload: selected.payload } })
      setResult(response)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Synthetic rule could not run.')
    } finally {
      setBusy(false)
    }
  }

  return <section className="provider-rule-lab" aria-labelledby={`provider-${phase}-rule-title`}>
    <header>
      <p className="storefront-eyebrow">{phase.toUpperCase()} · INTERACTIVE MOCK RULE ENGINE</p>
      <h3 id={`provider-${phase}-rule-title`}>{phase.toUpperCase()} synthetic control lab</h3>
      <p>Run a deterministic fixture. Replace this mock source, payload, provider, and approval model before real use.</p>
    </header>
    <div className="provider-rule-controls">
      <label>Scenario
        <select value={scenarioId} onChange={(event) => { setScenarioId(event.target.value); setResult(null); setError('') }}>
          {scenarios[phase].map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
      </label>
      <button type="button" className="storefront-button" onClick={() => void runScenario()} disabled={busy || mockPreviewOnly}>{busy ? 'Running…' : mockPreviewOnly ? 'Preview only' : 'Run mock rule'}</button>
    </div>
    {mockPreviewOnly && <p className="provider-mock-muted" role="note">Server-backed rule evaluations are disabled in staff preview.</p>}
    {error && <p className="provider-mock-alert is-error" role="alert">{error}</p>}
    {result && <article className="provider-rule-result" role="status">
      <strong>{result.outcome}</strong>
      <span>{result.reason_codes?.length ? result.reason_codes.join(', ') : 'No blocking reason codes'}</span>
      <small>MOCK DATA · replace fixture payload/provider before real use</small>
    </article>}
  </section>
}

function nextStatus(item) {
  if (item.kind === 'payment_request' && item.status === 'checkout_created_mock') {
    return item.payload?.outcome === 'failure' ? 'payment_failed_mock' : 'payment_succeeded_mock'
  }
  if (item.kind === 'payment_request' && ['payment_failed_mock', 'payment_cancelled_mock'].includes(item.status)) return item.status
  const sequence = workflows[item.kind]?.sequence || []
  const current = sequence.indexOf(item.status)
  return sequence[Math.min(current + 1, sequence.length - 1)] || item.status
}

function FullFeatureRoadmap() {
  const sections = [
    ['P0 · Compliance foundation', 'Mock readiness marks, region policy, synthetic isolation, release policy, and deployment placeholders.', 'Replace placeholder GCP values and run external licence, legal, privacy, payment, security, and residency review.'],
    ['P1 · MVP', 'Catalog, cart/request, prescription fixture, pharmacist queue, safety rules, consent, privacy, support, and mock acceptance fixtures.', 'Replace mock fixtures with licensed drug data, verified pharmacist/licence sources, real database invariants, and production consent storage.'],
    ['P2 · Service expansion', 'Substitutions, batch/cold-chain previews, care/lab requests, chronic refills, support, voice, languages, delivery, and urgent review fixtures.', 'Replace demo providers and fixtures with approved consultation, lab, courier, notification, voice, and licensed data providers.'],
    ['P3 · Ecosystem', 'ABDM preview, subscriptions, partner APIs, corporate billing, supply planning, trust signals, and AI governance fixtures.', 'Replace sandbox placeholders with official provider credentials and approved contracts, consent flows, accounting, and legal terms.'],
  ]
  const aiModules = [
    ['M1', 'Support agent'], ['M2', 'Report/medicine explainer'], ['M3', 'Symptom triage'],
    ['M4', 'Substitution comparison'], ['M5', 'Conversational ordering'], ['M6', 'Personalisation'],
    ['M7', 'Prescription understanding'], ['M8', 'Clinical safety rules'], ['M9', 'Personal medication agent'],
    ['M10', 'Adherence assistant'], ['M11', 'Therapy-cost comparison'], ['M12', 'Supply planning'],
    ['M13', 'Trust and safety'], ['M14', 'Indic voice-first'], ['M15', 'AI governance'], ['M16', 'ABDM/ABHA insights'],
  ]

  return <section className="provider-roadmap" aria-labelledby="provider-roadmap-title">
    <div className="provider-roadmap-notice" role="note">
      <strong>MOCK DATA · REPLACE BEFORE REAL USE</strong>
      <p>Every feature below is visible and usable only with synthetic fixtures in this environment. Search for integration TODO comments and the data/provider labels on each screen, then replace fixtures with approved real data and providers.</p>
    </div>
    <header>
      <p className="storefront-eyebrow">P0-P3 IMPLEMENTATION MAP</p>
      <h3 id="provider-roadmap-title">Complete feature coverage</h3>
    </header>
    <div className="provider-roadmap-grid items-stretch">
      {sections.map(([title, implemented, replacement]) => <article key={title}>
        <span>VISIBLE MOCK FEATURE</span>
        <h4>{title}</h4>
        <p><strong>Included now:</strong> {implemented}</p>
        <p className="provider-roadmap-replace"><strong>Replace mock data with:</strong> {replacement}</p>
      </article>)}
    </div>
    <div className="provider-roadmap-ai">
      <h4>AI module coverage · M1-M16</h4>
      <ul>{aiModules.map(([id, label]) => <li key={id}><strong>{id}</strong><span>{label}</span><small>MOCK DATA · replace provider/source</small></li>)}</ul>
    </div>
  </section>
}

function MockMarketplaceSafetyLab() {
  const [results, setResults] = useState(null)
  const scenarios = getMockMarketplaceScenarios()

  function runTests() {
    setResults(runMockMarketplaceAcceptanceSuite())
  }

  return <section className="provider-marketplace-lab" aria-labelledby="provider-marketplace-lab-title">
    <header>
      <div>
        <p className="storefront-eyebrow">P1 ACCEPTANCE TEST FIXTURES</p>
        <h3 id="provider-marketplace-lab-title">Marketplace and safety scenarios</h3>
        <p>Run synthetic request checks and see the expected block or pharmacist-review route. These fixtures do not inspect a real cart, prescription, medicine, or patient.</p>
      </div>
      <span className="provider-mock-badge">MOCK DATA ONLY</span>
    </header>
    <div className="provider-marketplace-warning" role="note">
      <strong>Not clinical software · not connected to checkout</strong>
      <p>Passing a test proves only that this local fixture returned its expected result. It does not verify a prescription, identify an interaction, approve a medicine, collect payment, or authorize dispensing. Never enter real health, identity, payment, or licence data.</p>
    </div>
    <div className="provider-marketplace-providers items-stretch" aria-label="Mock provider adapters">
      {mockMarketplaceProviders.map(([service, provider]) => <article key={service}>
        <span>{service}</span>
        <strong>{provider}</strong>
        <small>Fixture only · no external connection</small>
      </article>)}
    </div>
    <div className="provider-marketplace-cases">
      <h4>Acceptance cases</h4>
      <ol>{scenarios.map((scenario) => {
        const result = results?.find((item) => item.scenarioId === scenario.id)
        return <li key={scenario.id}>
          <div>
            <strong>{scenario.label}</strong>
            <small>Expected: {scenario.expected.replaceAll('_', ' ')}</small>
          </div>
          <span className={result ? (result.passed ? 'is-passed' : 'is-failed') : ''}>
            {result ? `${result.passed ? 'PASS' : 'FAIL'} · ${result.decision.replaceAll('_', ' ')}` : 'Not run'}
          </span>
        </li>
      })}</ol>
    </div>
    <button type="button" className="storefront-button" onClick={runTests}>Run synthetic acceptance tests</button>
    {results && <p className="provider-mock-result" role="status">
      {results.filter((result) => result.passed).length} of {results.length} synthetic cases returned their expected result. UI fixture only; backend checkout behavior is not tested.
    </p>}
  </section>
}

export default function ProviderMockWorkspace({
  audience,
  signedIn = true,
  onNavigate,
  mockPreviewOnly = false,
  initialTab = 'pharmacy_os',
  standalone = false,
}) {
  const { language, t } = useLocalization()
  const [activeTab, setActiveTab] = useState(initialTab)
  const [records, setRecords] = useState([])
  const [auditEvents, setAuditEvents] = useState([])
  const categoryTabRefs = useRef([])
  const [consents, setConsents] = useState({})
  const [formValue, setFormValue] = useState(initialForm)
  const [paymentOutcome, setPaymentOutcome] = useState('success')
  const [mobileChecks, setMobileChecks] = useState({})
  const [readinessChecks, setReadinessChecks] = useState({})
  const [aiDryRunComplete, setAiDryRunComplete] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const isStore = audience === 'store'
  const apiLocalDemo = isLocalDemoBuild() && isLocalDemoMode()
  const localDemo = mockPreviewOnly || apiLocalDemo
  const tabs = useMemo(() => {
    if (!demoBuildEnabled) return []
    const availableTabs = (isStore ? storeTabs : customerTabs).filter(([id]) =>
      localDemo || !['marketplace_demo', 'marketplace_safety', 'ai_workbench'].includes(id))
    return standalone ? availableTabs.filter(([id]) => id === initialTab) : availableTabs
  }, [initialTab, isStore, localDemo, standalone])
  const availableCategories = useMemo(() => getFeatureCategories(tabs), [tabs])
  const activeCategory = availableCategories.find((category) => category.tabs.includes(activeTab))
    || availableCategories[0]
  const visibleTabs = tabs.filter(([id]) => activeCategory?.tabs.includes(id))
  const workflow = workflows[activeTab]
  const visibleRecords = useMemo(() => records.filter((record) => record.kind === activeTab), [records, activeTab])
  const consentKey = consentPurpose[activeTab]
  const consentGranted = Boolean(consents[consentKey])

  function selectCategory(category) {
    if (!category.tabs.includes(activeTab)) setActiveTab(category.tabs[0])
    setError('')
    setNotice('')
  }

  function handleCategoryKeyDown(event, index) {
    const lastIndex = availableCategories.length - 1
    const nextIndex = event.key === 'Home'
      ? 0
      : event.key === 'End'
        ? lastIndex
        : event.key === 'ArrowRight'
          ? (index + 1) % availableCategories.length
          : event.key === 'ArrowLeft'
            ? (index - 1 + availableCategories.length) % availableCategories.length
            : null
    if (nextIndex === null) return
    event.preventDefault()
    selectCategory(availableCategories[nextIndex])
    categoryTabRefs.current[nextIndex]?.focus()
  }

  useEffect(() => {
    function selectTabFromHash() {
      const target = window.location.hash.slice(1)
      const matchingTab = tabs.find(([id]) => target === `provider-tab-customer-${id}`)
      if (matchingTab) setActiveTab(matchingTab[0])
    }
    selectTabFromHash()
    window.addEventListener('hashchange', selectTabFromHash)
    return () => window.removeEventListener('hashchange', selectTabFromHash)
  }, [audience, tabs])

  async function refresh() {
    if (standalone) {
      if (!apiLocalDemo || !isStore || mockPreviewOnly) return
      setError('')
      try {
        const readiness = await apiRequest('/api/store/readiness-lab')
        if (!readiness || typeof readiness.checks !== 'object' || Array.isArray(readiness.checks)) {
          throw new Error(t('Mock readiness data returned an invalid response.'))
        }
        setReadinessChecks(readiness.checks)
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : t('Mock readiness data could not be refreshed.'))
      }
      return
    }
    if (mockPreviewOnly) {
      setNotice(t('Mock provider preview refreshed. No external provider was contacted.'))
      return
    }
    if (!apiLocalDemo || (!isStore && !signedIn)) return
    setError('')
    try {
      const [result, consentRows, audit, readiness] = await Promise.all([
        apiRequest(workflowPath(audience)),
        isStore ? Promise.resolve([]) : apiRequest('/api/customer/consents'),
        isStore ? apiRequest('/api/store/provider-workflow-audit') : Promise.resolve([]),
        isStore ? apiRequest('/api/store/readiness-lab') : Promise.resolve({ checks: {} }),
      ])
      if (!Array.isArray(result) || !Array.isArray(consentRows) || !Array.isArray(audit)
        || !readiness || typeof readiness.checks !== 'object' || Array.isArray(readiness.checks)) {
        throw new Error(t('Mock workflow data returned an invalid response.'))
      }
      setRecords(result)
      setAuditEvents(audit)
      setReadinessChecks(readiness.checks)
      if (!isStore) {
        setConsents(Object.fromEntries(consentRows.map((item) => [item.purpose, item.granted === true])))
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('Mock workflow data could not be refreshed.'))
    }
  }

  useEffect(() => {
    let active = true
    if (standalone) {
      if (!apiLocalDemo || !isStore || mockPreviewOnly || initialTab !== 'readiness_lab') return undefined
      apiRequest('/api/store/readiness-lab')
        .then((readiness) => {
          if (!readiness || typeof readiness.checks !== 'object' || Array.isArray(readiness.checks)) {
            throw new Error(t('Mock readiness data returned an invalid response.'))
          }
          if (active) {
            setReadinessChecks(readiness.checks)
            setError('')
          }
        })
        .catch((cause) => {
          if (active) setError(cause instanceof Error ? cause.message : t('Mock readiness data could not be loaded.'))
        })
      return () => { active = false }
    }
    if (mockPreviewOnly) {
      setRecords([])
      setAuditEvents([])
      setReadinessChecks({})
      setError('')
      return undefined
    }
    if (!apiLocalDemo || (!isStore && !signedIn)) return undefined
    Promise.all([
      apiRequest(workflowPath(audience)),
      isStore ? Promise.resolve([]) : apiRequest('/api/customer/consents'),
      isStore ? apiRequest('/api/store/provider-workflow-audit') : Promise.resolve([]),
      isStore ? apiRequest('/api/store/readiness-lab') : Promise.resolve({ checks: {} }),
    ]).then(([result, consentRows, audit, readiness]) => {
      if (!Array.isArray(result) || !Array.isArray(consentRows) || !Array.isArray(audit)
        || !readiness || typeof readiness.checks !== 'object' || Array.isArray(readiness.checks)) {
        throw new Error(t('Mock workflow data returned an invalid response.'))
      }
      if (active) {
        setRecords(result)
        setAuditEvents(audit)
        setReadinessChecks(readiness.checks)
        if (!isStore) setConsents(Object.fromEntries(consentRows.map((item) => [item.purpose, item.granted === true])))
        setError('')
      }
    }).catch((cause) => {
      if (active) setError(cause instanceof Error ? cause.message : t('Mock workflow data could not be loaded.'))
    })
    return () => { active = false }
  }, [audience, initialTab, isStore, apiLocalDemo, signedIn, mockPreviewOnly, standalone, t])

  async function setConsent(granted) {
    setBusy(true)
    setError('')
    try {
      if (mockPreviewOnly) {
        setConsents((current) => ({ ...current, [consentKey]: granted }))
        setNotice(granted ? t('Consent saved for this local mock workflow.') : t('Consent withdrawn.'))
        return
      }
      await apiRequest('/api/customer/consents', {
        method: 'PUT',
        body: { purpose: consentKey, granted, notice_version: 'provider-mock-v1' },
      })
      setConsents((current) => ({ ...current, [consentKey]: granted }))
      setNotice(granted ? t('Consent saved for this local mock workflow.') : t('Consent withdrawn.'))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('Consent could not be saved.'))
    } finally {
      setBusy(false)
    }
  }

  async function submitWorkflow(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    setNotice('')
    const selected = formValue[activeTab]
    const payloadByKind = {
      teleconsultation: { mode: selected, preference: 'General consultation preference · synthetic' },
      lab_request: { service: selected, collection: 'sample_collection_point' },
      health_record: { record_type: selected, source: 'synthetic_fixture' },
      payment_request: { amount_inr: Number(selected), purpose: 'sample_order', test_mode: true, outcome: paymentOutcome },
      subscription: { plan: selected, billing: 'simulation_only' },
      delivery_tracking: { order_reference: selected, fulfillment: 'simulation_only' },
      compliance: { checklist: selected, review: 'simulation_only' },
    }
    try {
      if (mockPreviewOnly) {
        const created = {
          id: `DEMO-${activeTab}-${Date.now()}`,
          kind: activeTab,
          provider: workflows[activeTab].provider,
          reference: `DEMO-${activeTab.toLocaleUpperCase()}-${Date.now()}`,
          payload: payloadByKind[activeTab],
          status: workflows[activeTab].sequence[0],
          created_at: new Date().toISOString(),
        }
        setRecords((current) => [created, ...current])
        setNotice(t('{workflow} mock saved. No external provider was contacted.').replace('{workflow}', t(workflows[activeTab].label)))
        return
      }
      const requestPath = isStore ? '/api/store/provider-workflows' : '/api/customer/provider-workflows'
      const created = await apiRequest(requestPath, {
        method: 'POST',
        body: {
          kind: activeTab,
          provider: workflows[activeTab].provider,
          reference: `DEMO-${activeTab.toLocaleUpperCase()}-${Date.now()}`,
          payload: payloadByKind[activeTab],
        },
      })
      if (isStore) {
        const audit = await apiRequest('/api/store/provider-workflow-audit')
        if (!Array.isArray(audit)) throw new Error(t('Mock audit data returned an invalid response.'))
        setAuditEvents(audit)
      }
      setRecords((current) => [created, ...current])
      setNotice(t('{workflow} mock saved. No external provider was contacted.').replace('{workflow}', t(workflows[activeTab].label)))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('Mock workflow could not be created.'))
    } finally {
      setBusy(false)
    }
  }

  async function advanceRecord(record) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      if (mockPreviewOnly) {
        const updated = { ...record, status: nextStatus(record) }
        setRecords((current) => current.map((item) => item.id === record.id ? updated : item))
        setNotice(t('Mock status advanced. No external provider was contacted.'))
        return
      }
      const updated = await apiRequest(`/api/store/provider-workflows/${encodeURIComponent(record.id)}`, {
        method: 'PATCH',
        body: { status: nextStatus(record) },
      })
      setRecords((current) => current.map((item) => item.id === record.id ? updated : item))
      const audit = await apiRequest('/api/store/provider-workflow-audit')
      if (!Array.isArray(audit)) throw new Error(t('Mock audit data returned an invalid response.'))
      setAuditEvents(audit)
      setNotice(t('Mock status advanced. This did not contact a provider or change a real order.'))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('Mock status could not be updated.'))
    } finally {
      setBusy(false)
    }
  }

  async function saveReadinessCheck(checkId, status) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      if (mockPreviewOnly) {
        setReadinessChecks((current) => ({ ...current, [checkId]: status }))
        setNotice(t('Readiness preview updated in memory only. It does not update the server or verify launch readiness.'))
        return
      }
      const response = await apiRequest('/api/store/readiness-lab', {
        method: 'PUT',
        body: { check_id: checkId, status },
      })
      if (response.mock_only !== true || !response.checks || typeof response.checks !== 'object') {
        throw new Error(t('The local readiness lab returned an invalid response.'))
      }
      setReadinessChecks(response.checks)
      setNotice(t('Local mock test mark saved. It does not verify launch readiness.'))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('The local mock test mark could not be saved.'))
    } finally {
      setBusy(false)
    }
  }

  const title = t(isStore ? 'Pharmacy services & operations' : 'Care, records & services')
  if (!demoBuildEnabled) return null

  return <section className="provider-mock-workspace" id={isStore ? undefined : 'provider-mock-workspace'} aria-labelledby="provider-mock-workspace-title">
    <header className="provider-mock-heading">
      <div>
        <p className="storefront-eyebrow">{t(isStore ? 'PHARMACY OS · LOCAL TEST WORKSPACE' : 'CUSTOMER SERVICES · LOCAL TEST WORKSPACE')}</p>
        <h2 id="provider-mock-workspace-title">{title}</h2>
        <p>{t('Explore each workflow using synthetic records. Nothing here contacts a doctor, laboratory, courier, payment gateway, subscription service, or AI provider.')}</p>
      </div>
      <span className="provider-mock-badge">{t('MOCK DATA ONLY')}</span>
    </header>

    {!standalone && <div className="provider-mock-categories" role="tablist" aria-label={t('Feature categories')}>
      {availableCategories.map((category, index) => <button
        key={category.id}
        type="button"
        role="tab"
        id={`provider-category-tab-${audience}-${category.id}`}
        aria-selected={activeCategory?.id === category.id}
        aria-controls={`provider-category-panel-${audience}`}
        tabIndex={activeCategory?.id === category.id ? 0 : -1}
        className={activeCategory?.id === category.id ? 'is-active' : ''}
        ref={(element) => { categoryTabRefs.current[index] = element }}
        onKeyDown={(event) => handleCategoryKeyDown(event, index)}
        onClick={() => selectCategory(category)}
      >{t(category.label)} <span aria-hidden="true">{category.tabs.length}</span></button>)}
    </div>}

    <div
      className="provider-mock-category-panel"
      role={standalone ? undefined : 'tabpanel'}
      id={`provider-category-panel-${audience}`}
      aria-labelledby={standalone ? undefined : `provider-category-tab-${audience}-${activeCategory?.id}`}
      aria-label={standalone ? t('Readiness lab') : undefined}
      tabIndex={0}
    >
      {!standalone && <div className="provider-mock-tabs items-stretch" role="tablist" aria-label={t('{category} features').replace('{category}', t(activeCategory?.label || 'Features'))}>
        {visibleTabs.map(([id, label]) => <button
          key={id}
          type="button"
          role="tab"
          id={`provider-tab-${audience}-${id}`}
          aria-selected={activeTab === id}
          aria-controls={`provider-panel-${audience}`}
          className={activeTab === id ? 'is-active' : ''}
          onClick={() => { setActiveTab(id); setError(''); setNotice('') }}
        >{t(label)}</button>)}
      </div>}
      {!standalone && <p className="provider-mock-tabs-hint">{t('Choose a category, then select a feature. All features remain available.')}</p>}

      {error && <p className="provider-mock-alert is-error" role="alert">{error}</p>}
      {notice && <p className="provider-mock-alert" role="status">{notice}</p>}

      <div className="provider-mock-panel" role="tabpanel" id={`provider-panel-${audience}`} aria-labelledby={`provider-tab-${audience}-${activeTab}`}>
      {activeTab !== 'roadmap_coverage' && <div className="provider-mock-replacement-note" role="note">
        <strong>MOCK DATA · REPLACE BEFORE REAL USE</strong>
        <span> This screen uses synthetic fixtures only. Replace the labeled mock source/provider with approved real data and integrations.</span>
      </div>}
      {activeTab === 'roadmap_coverage' && <FullFeatureRoadmap />}
      {activeTab === 'p1_rule_lab' && <SyntheticRuleLab phase="p1" mockPreviewOnly={mockPreviewOnly} />}
      {activeTab === 'p2_rule_lab' && <SyntheticRuleLab phase="p2" mockPreviewOnly={mockPreviewOnly} />}
      {activeTab === 'p3_rule_lab' && <SyntheticRuleLab phase="p3" mockPreviewOnly={mockPreviewOnly} />}
      {!localDemo && <div className="provider-mock-info"><strong>{t('Local demo mode required')}</strong><p>{t('Interactive samples are available with the local mock owner/customer sign-in. No production service has been activated.')}</p></div>}
      {!mockPreviewOnly && !isStore && !signedIn && <div className="provider-mock-info"><strong>{t('Sign in to test these mock workflows')}</strong><p>{t('Use the mock customer account. Keep all test entries synthetic.')}</p><a className="storefront-button secondary" href="#customer-account">{t('Customer sign in')}</a></div>}

      {activeTab === 'medicine_share' && (mockPreviewOnly
        ? <div className="provider-mock-info"><strong>{t('Staff preview only')}</strong><p>{t('This operations lab uses store API data, so it is unavailable in the in-memory staff preview.')}</p></div>
        : <Suspense fallback={<p role="status">{t('Loading lab…')}</p>}><MedicineShareOperations /></Suspense>)}

      {activeTab === 'marketplace_demo' && (localDemo
        ? <Suspense fallback={<p role="status">{t('Loading lab…')}</p>}><MarketplacePrototype /></Suspense>
        : <div className="provider-mock-info"><strong>Local demo mode required</strong><p>The full marketplace prototype uses synthetic local data and is available only in the local demo build.</p></div>)}

      {activeTab === 'marketplace_safety' && (localDemo
        ? <MockMarketplaceSafetyLab />
        : <div className="provider-mock-info"><strong>Local demo mode required</strong><p>Synthetic marketplace acceptance fixtures are available only in the local demo build.</p></div>)}

      {activeTab === 'ai_workbench' && (localDemo
        ? <Suspense fallback={<p role="status">{t('Loading lab…')}</p>}><AIMockWorkbench /></Suspense>
        : <div className="provider-mock-info"><strong>Local demo mode required</strong><p>The AI module lab is isolated to the local synthetic demo and makes no provider calls.</p></div>)}

      {activeTab === 'pharmacy_os' && <div className="provider-os-grid items-stretch">
        <article><span>{t('CORE WORKSPACE')}</span><h3>{t('Inventory & sales')}</h3><p>{t('Existing pharmacy records remain separate. Use the current workspace for stock, sales, purchases, bills, staff, and reports.')}</p><button type="button" className="storefront-button secondary" onClick={() => onNavigate?.('Inventory')}>{t('Open inventory')}</button><button type="button" className="storefront-button secondary" onClick={() => onNavigate?.('Sales')}>{t('Open sales')}</button></article>
        <article><span>{t('FULFILLMENT')}</span><h3>{t('Orders & service queues')}</h3><p>{t('Track synthetic requests here; the real order and fulfillment flow is unchanged.')}</p><button type="button" className="storefront-button secondary" onClick={() => onNavigate?.('Online orders')}>{t('Open current orders')}</button><button type="button" className="storefront-button secondary" onClick={() => setActiveTab('delivery_tracking')}>{t('Test delivery workflow')}</button></article>
        <article><span>{t('ACCESS & GOVERNANCE')}</span><h3>{t('Team and privacy')}</h3><p>{t('Use existing role, privacy export, retention, and audit pages for the current supported controls.')}</p><button type="button" className="storefront-button secondary" onClick={() => onNavigate?.('Team access')}>{t('Open team access')}</button><button type="button" className="storefront-button secondary" onClick={() => onNavigate?.('Privacy & data')}>{t('Open privacy & data')}</button></article>
      </div>}

      {activeTab === 'readiness_lab' && <section className="provider-readiness-lab" aria-label={t('Local launch readiness test lab')}>
        <div className="provider-readiness-warning" role="note">
          <strong>{t('Launch status: NOT VERIFIED')}</strong>
          <p>{t('This local lab records synthetic test marks only. It cannot verify licences, certify legal compliance, process real payments, or deploy web or mobile releases.')}</p>
        </div>
        <div className="provider-readiness-links">
          <button type="button" className="storefront-button secondary" onClick={() => onNavigate?.('Profile')}>{t('Open mock licensing workflow')}</button>
          <button type="button" className="storefront-button secondary" onClick={() => setActiveTab('payment_request')}>{t('Open payment simulator')}</button>
          <button type="button" className="storefront-button secondary" onClick={() => setActiveTab('mobile_apps')}>{t('Open mobile test checklist')}</button>
          <a className="storefront-button secondary" href="/compliance.html" target="_blank" rel="noreferrer">{t('Read regulatory readiness notes')}</a>
        </div>
        {!localDemo
          ? <div className="provider-mock-info"><strong>{t('Local demo mode required')}</strong><p>{t('Readiness marks are available only in the local mock workspace and are never deployment approval.')}</p></div>
          : <div className="provider-readiness-groups">{[...new Set(localDemoReadinessChecks.map((item) => item.group))].map((group) => {
            const groupId = group.replaceAll(/\W+/g, '-').toLowerCase()
            return <section key={group} aria-labelledby={`readiness-${groupId}`}>
              <h3 id={`readiness-${groupId}`}>{t(group)}</h3>
              <div className="provider-readiness-grid items-stretch">{localDemoReadinessChecks.filter((item) => item.group === group).map((item) => {
                const status = readinessChecks[item.id] || 'not_tested'
                return <article className="provider-readiness-card" key={item.id}>
                  <div>
                    <span className={`provider-readiness-status status-${status}`}>{t(status === 'mock_complete' ? 'Mock test marked complete' : status === 'follow_up_needed' ? 'Follow-up marked' : 'Not tested')}</span>
                    <h4>{t(item.title)}</h4>
                    <p>{t(item.detail)}</p>
                  </div>
                  <div className="provider-readiness-actions">
                    <button type="button" className="storefront-button secondary" disabled={busy} onClick={() => void saveReadinessCheck(item.id, 'mock_complete')}>{t('Record mock test complete')}</button>
                    <button type="button" className="storefront-button secondary" disabled={busy} onClick={() => void saveReadinessCheck(item.id, 'follow_up_needed')}>{t('Mark for follow-up')}</button>
                    {status !== 'not_tested' && <button type="button" className="provider-readiness-clear" disabled={busy} onClick={() => void saveReadinessCheck(item.id, 'not_tested')}>{t('Clear test mark')}</button>}
                  </div>
                </article>
              })}</div>
            </section>
          })}</div>}
        <p className="provider-mock-muted">{t('{count} of {total} test marks recorded locally. A mock completion is not proof of verification, payment, operational readiness, or approval.').replace('{count}', String(Object.values(readinessChecks).filter((status) => status === 'mock_complete').length)).replace('{total}', String(localDemoReadinessChecks.length))}</p>
      </section>}

      {activeTab === 'mobile_apps' && <div className="provider-mock-info">
        <strong>{t('Capacitor mobile readiness · mock checklist')}</strong>
        <p>{t('The existing Capacitor Android/iOS projects package the responsive web app. This checklist tests screens only; it does not install native builds, request device permissions, or send push notifications.')}</p>
        <div className="provider-checklist">{[
          ['small_screen', 'Small-screen navigation checked'],
          ['offline_copy', 'Low-bandwidth and offline copy reviewed'],
          ['permissions', 'Device permissions checked in a test build'],
          ['store_release', 'Store release checklist reviewed'],
        ].map(([id, label]) => <label key={id}><input type="checkbox" checked={mobileChecks[id] === true} onChange={(event) => setMobileChecks((current) => ({ ...current, [id]: event.target.checked }))} /><span>{t(label)}</span></label>)}</div>
        <p className="provider-mock-muted">{t('Checked {count} of 4 local-only items. Device testing and app-store release still require separate verification.').replace('{count}', String(Object.values(mobileChecks).filter(Boolean).length))}</p>
      </div>}

      {activeTab === 'ai_expansion' && <div className="provider-mock-info">
        <strong>{t('Restricted AI expansion · deterministic dry run')}</strong>
        <p>{t('This test uses fixed copy only. No model is called, no customer details are accepted, and the result is not medical advice.')}</p>
        <button type="button" className="storefront-button secondary" onClick={() => setAiDryRunComplete(true)}>{t('Run safe catalog dry run')}</button>
        {aiDryRunComplete && <div className="provider-mock-result" role="status"><strong>{t('Dry run complete')}</strong><span>{t('Catalog-only mode stayed within the selected synthetic public listing IDs. No recommendation or substitution was generated.')}</span></div>}
      </div>}

      {activeTab === 'delivery_tracking' && <section className="provider-mock-info">
        <strong>{t('Order-linked mock delivery')}</strong>
        <p>{t('Delivery simulations are started from a confirmed mock order in the pharmacy inbox. Each status is attached to that order and appears in the customer request timeline. No courier, live location, payment, or external provider is involved.')}</p>
        {apiLocalDemo && !mockPreviewOnly
          ? isStore
            ? <button type="button" className="storefront-button secondary" onClick={() => onNavigate?.('Online orders')}>{t('Open confirmed orders')}</button>
            : <a className="storefront-button secondary" href="/orders">{t('View my orders')}</a>
          : <p>{t('Open the local demo to test order-linked delivery with synthetic data.')}</p>}
      </section>}

      {workflow && activeTab !== 'delivery_tracking' && <>
        <div className="provider-mock-info">
          <strong>{t(workflow.label)} · {t(isStore ? 'store console' : 'customer request')}</strong>
          <p>{t('Provider')}: {workflow.provider}. {t('Every record and status below is synthetic. No real appointment, sample, payment, subscription, delivery, or compliance decision is created.')}</p>
        </div>
        {localDemo && (mockPreviewOnly || isStore || signedIn) && <form className="provider-mock-form" onSubmit={(event) => void submitWorkflow(event)}>
          {activeTab === 'teleconsultation' && <label>{t('Preferred mode')}<select value={formValue.teleconsultation} onChange={(event) => setFormValue((current) => ({ ...current, teleconsultation: event.target.value }))}><option value="video">{t('Video preference')}</option><option value="audio">{t('Audio preference')}</option><option value="chat">{t('Chat preference')}</option><option value="in_person">{t('In-person preference')}</option></select></label>}
          {activeTab === 'lab_request' && <label>{t('Sample service')}<select value={formValue.lab_request} onChange={(event) => setFormValue((current) => ({ ...current, lab_request: event.target.value }))}><option value="sample_wellness_panel">{t('Sample wellness panel')}</option><option value="sample_collection_only">{t('Sample collection only')}</option><option value="sample_report_import">{t('Sample report import')}</option></select></label>}
          {activeTab === 'health_record' && <label>{t('Fixture category')}<select value={formValue.health_record} onChange={(event) => setFormValue((current) => ({ ...current, health_record: event.target.value }))}><option value="sample_lab_record">{t('Synthetic lab record')}</option><option value="sample_vaccination_record">{t('Synthetic vaccination record')}</option><option value="sample_visit_record">{t('Synthetic visit record')}</option></select></label>}
          {activeTab === 'payment_request' && <label>{t('Mock amount')}<select value={formValue.payment_request} onChange={(event) => setFormValue((current) => ({ ...current, payment_request: event.target.value }))}><option value="99">{t('₹99 sample amount')}</option><option value="499">{t('₹499 sample amount')}</option><option value="999">{t('₹999 sample amount')}</option></select></label>}
          {activeTab === 'payment_request' && <label>{t('Mock checkout outcome')}<select value={paymentOutcome} onChange={(event) => setPaymentOutcome(event.target.value)}><option value="success">{t('Simulate success')}</option><option value="failure">{t('Simulate failure')}</option></select></label>}
          {activeTab === 'subscription' && <label>{t('Sample plan')}<select value={formValue.subscription} onChange={(event) => setFormValue((current) => ({ ...current, subscription: event.target.value }))}><option value="starter_monthly">{t('Starter · sample monthly')}</option><option value="growth_monthly">{t('Growth · sample monthly')}</option><option value="enterprise_monthly">{t('Enterprise · sample monthly')}</option></select></label>}
          {activeTab === 'delivery_tracking' && <label>{t('Synthetic order')}<select value={formValue.delivery_tracking} onChange={(event) => setFormValue((current) => ({ ...current, delivery_tracking: event.target.value }))}><option value="DEMO-ORDER-1001">DEMO-ORDER-1001</option><option value="DEMO-ORDER-1002">DEMO-ORDER-1002</option></select></label>}
          {activeTab === 'compliance' && <label>{t('Checklist item')}<select value={formValue.compliance} onChange={(event) => setFormValue((current) => ({ ...current, compliance: event.target.value }))}><option value="privacy_retention_review">{t('Privacy and retention review')}</option><option value="store_onboarding_review">{t('Store onboarding review')}</option><option value="staff_access_review">{t('Staff access review')}</option><option value="incident_response_drill">{t('Incident response drill')}</option></select></label>}
          {!isStore && consentKey && <label className="provider-consent"><input type="checkbox" checked={consentGranted} onChange={(event) => void setConsent(event.target.checked)} disabled={busy} /><span>{t('Allow this local synthetic workflow for {workflow}. This consent applies only to this browser’s mock data.').replace('{workflow}', t(workflow.label.toLowerCase()))}</span></label>}
          <button type="submit" className="storefront-button" disabled={busy || (!mockPreviewOnly && !isStore && consentKey && !consentGranted)}>{busy ? t('Saving…') : t('Create {workflow} mock').replace('{workflow}', t(workflow.label.toLowerCase()))}</button>
        </form>}
        <div className="provider-mock-records">
          <div className="provider-mock-record-heading"><h3>{t(isStore ? 'Workflow queue' : 'Your mock records')}</h3><button type="button" className="storefront-button secondary" onClick={() => void refresh()} disabled={busy || !localDemo || (!mockPreviewOnly && !isStore && !signedIn)}>{t('Refresh')}</button></div>
          {visibleRecords.map((record) => {
            const stageIndex = workflows[record.kind].sequence.indexOf(record.status)
            const statusLabel = record.kind === 'payment_request' && record.status === 'payment_failed_mock'
              ? t('Mock payment failed')
              : record.kind === 'payment_request' && record.status === 'payment_cancelled_mock'
                ? t('Mock payment cancelled')
              : workflows[record.kind].steps[Math.max(0, stageIndex)] || record.status.replaceAll('_', ' ')
            return <article className="provider-mock-record" key={record.id}>
              <div><strong>{record.reference || `${record.kind} · ${record.id}`}</strong><span>{record.payload?.plan || record.payload?.service || record.payload?.mode || record.payload?.record_type || record.payload?.order_reference || record.payload?.checklist || (record.payload?.amount_inr && `₹${record.payload.amount_inr}`) || t('Synthetic sample')}</span><small>{record.provider || workflow.provider} · {formatLocalizedDateTime(record.created_at, language)}</small></div>
              <div className="provider-mock-record-status"><span>{statusLabel}</span><small>{record.status}</small></div>
              {(isStore || mockPreviewOnly) && localDemo && nextStatus(record) !== record.status && <button type="button" className="storefront-button secondary" disabled={busy} onClick={() => void advanceRecord(record)}>{t('Advance mock status')}</button>}
              <small className="provider-mock-muted">{t('Mock only · no external action')}</small>
            </article>
          })}
          {!visibleRecords.length && <p className="provider-mock-muted">{t('No records in this mock workflow yet.')}</p>}
        </div>
        {isStore && activeTab === 'compliance' && <section className="provider-mock-audit" aria-labelledby="provider-mock-audit-title">
          <h3 id="provider-mock-audit-title">{t('Local workflow audit')}</h3>
          {auditEvents.length ? auditEvents.slice(0, 12).map((event) => <article key={event.id}>
            <strong>{event.action.replaceAll('_', ' ')}</strong>
            <span>{event.kind} · {event.status || t('created')}</span>
            <time>{formatLocalizedDateTime(event.created_at, language)}</time>
          </article>) : <p className="provider-mock-muted">{t('No mock workflow changes recorded yet.')}</p>}
        </section>}
      </>}
      </div>
    </div>
    <p className="provider-mock-footnote">{t('These screens are for local acceptance testing only. Do not enter real health, identity, payment, or licensing data. Mock completion is not evidence of payment, fulfillment, clinical review, verification, or legal compliance.')}</p>
  </section>
}

export function ReadinessDevLab() {
  return <ProviderMockWorkspace audience="store" initialTab="readiness_lab" standalone />
}
