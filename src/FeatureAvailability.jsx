import { useEffect, useState } from 'react'
import { loadFeatureFlags } from './lib/featureFlags'
import { useLocalization } from './lib/localization'
import { isLocalDemoBuild } from './lib/localDemoMode'

const featureCatalog = [
  {
    id: 'ai_chat',
    requires: ['ai_chat', 'claude_catalog_match'],
    audiences: ['customer'],
    title: 'AI catalog assistant',
    readiness: 'Partial',
    details: 'Catalog-only product matching is available with explicit consent; live Claude configuration is required.',
    customerTarget: 'ai-assistant',
  },
  {
    id: 'prescription_scan',
    audiences: ['customer', 'store'],
    title: 'Prescription upload and review',
    readiness: 'Synthetic testing only',
    details: 'Development and allowlisted staging can simulate this workflow with test records. No mock decision verifies a pharmacist or authorizes dispensing; production routes are disabled.',
    customerTarget: 'prescription-scan',
  },
  {
    id: 'medication_reminders',
    audiences: ['customer'],
    title: 'Dose reminders and refills',
    readiness: 'Partial',
    details: 'Dose tracking is in-app. Cabinet expiry alerts appear when opened; background delivery, SMS and remote push are not configured.',
    customerTarget: 'dose-reminders',
  },
  {
    id: 'medical_reports',
    audiences: ['customer'],
    title: 'Medical report transcription',
    readiness: 'Partial',
    details: 'Local demo capture, confirmation, listing, consent revocation, and deletion use synthetic fixtures only. There is no clinical interpretation, report trend analysis, or provider-validated extraction.',
    customerTarget: 'medical-reports',
  },
  {
    id: 'interaction_checker',
    audiences: ['customer'],
    title: 'Interaction checker',
    readiness: 'Synthetic testing only',
    details: 'Local demo accepts synthetic item IDs and displays a workflow fixture only. It does not assess medicines or replace a licensed interaction database and pharmacist review.',
    customerTarget: 'interaction-checker',
  },
  {
    id: 'symptom_check',
    audiences: ['customer'],
    title: 'Non-clinical health support',
    readiness: 'Partial',
    details: 'Directs customers to professional care. The app does not assess symptoms, diagnose conditions, or recommend treatment.',
    customerTarget: 'symptom-check',
  },
  {
    id: 'family_profiles',
    audiences: ['customer'],
    title: 'Family profiles and allergy guard',
    readiness: 'Partial',
    details: 'Local demo profile selection and its API-level listed-name match block are testable, and encrypted profile allergies fail closed in the order handler. This is not a complete allergy or clinical safety assessment; real-data consent, deletion, and broader safety validation remain incomplete.',
  },
  {
    id: 'alternatives',
    audiences: ['customer'],
    title: 'Catalog alternatives',
    readiness: 'Partial',
    details: 'Matching is incomplete; never substitute a prescribed product automatically.',
  },
  {
    id: 'health_tracker',
    audiences: ['customer'],
    title: 'Health tracker',
    readiness: 'Synthetic testing only',
    details: 'Local demo supports consent-gated synthetic home readings with validation and browser-local deletion on consent withdrawal. Device sync, clinical interpretation, provider sharing, and production health-data controls are not complete.',
  },
  {
    id: 'care_access',
    audiences: ['customer'],
    title: 'Care access',
    readiness: 'Scaffold',
    details: 'No doctor consultation booking provider is connected.',
  },
  {
    id: 'emergency_card',
    audiences: ['customer'],
    title: 'Emergency card',
    readiness: 'API scaffold',
    details: 'Storage exists; customer sharing and lock-screen workflows are not complete.',
  },
  {
    id: 'medicine_cabinet',
    requires: ['medicine_cabinet'],
    audiences: ['customer'],
    title: 'Medicine cabinet and safety assessment',
    readiness: 'Partial',
    details: 'Private manual logging and expiry assessment are available. Optional photos use encrypted API storage after separate consent; local Tesseract OCR is an untrusted text draft only. SMS/push and sharing are unavailable.',
  },
  {
    id: 'medicine_recall_admin',
    requires: ['medicine_recall_admin'],
    audiences: ['store'],
    title: 'Medicine recall registry',
    readiness: 'Partial',
    details: 'Manual recall records and audit history are available; an authoritative live recall feed is not configured.',
  },
  {
    id: 'clinic_verification_mock',
    requires: ['clinic_verification_mock'],
    audiences: ['store'],
    title: 'Clinic and pharmacy verification',
    readiness: 'Synthetic testing only',
    details: 'Metadata-only submission and mock admin review are available in development and allowlisted staging; this does not verify a license or authorize listings.',
  },
  {
    id: 'caregiver_alerts',
    audiences: ['customer'],
    title: 'Caregiver alerts',
    readiness: 'Synthetic testing only',
    details: 'Local demo supports a synthetic invite/accept/revoke lifecycle, separate reminder and cabinet summary consent, and an in-browser alert simulation. It verifies no real identity and sends no external notification; production sharing and messaging remain gated.',
  },
  {
    id: 'owner_insights',
    audiences: ['store'],
    title: 'Store owner insights',
    readiness: 'Partial',
    details: 'Deterministic insight endpoints exist; the complete dashboard and supplier workflow are incomplete.',
  },
  {
    id: 'optional_extras',
    audiences: ['customer'],
    title: 'Optional health extras',
    readiness: 'Scaffold',
    details: 'Provider integrations for consults, vaccines, wearables, insurance and cold-chain are not configured.',
  },
  {
    id: 'mobile_apps',
    audiences: ['customer', 'store'],
    title: 'Mobile apps',
    readiness: 'Scaffold',
    details: 'The local mock page checks mobile and release readiness. The Capacitor shell still needs device testing, provider auth, push configuration, and store review.',
    customerTarget: 'provider-tab-customer-mobile_apps',
  },
  {
    id: 'teleconsultation',
    audiences: ['customer', 'store'],
    title: 'Teleconsultation',
    readiness: 'Provider-ready',
    details: 'Local consultation requests and status changes are simulated. No video, provider scheduling, clinical notes, or prescribing is connected.',
    customerTarget: 'provider-tab-customer-teleconsultation',
  },
  {
    id: 'lab_requests',
    audiences: ['customer', 'store'],
    title: 'Lab requests',
    readiness: 'Provider-ready',
    details: 'Local sample requests and lifecycle states are simulated. External collection, real results, and delivery require a licensed provider.',
    customerTarget: 'provider-tab-customer-lab_request',
  },
  {
    id: 'health_records',
    audiences: ['customer'],
    title: 'Health records',
    readiness: 'Synthetic testing only',
    details: 'Local demo supports consent-gated synthetic package preview, JSON export, simulated-not-sent handoff, deletion, and consent revocation. No live ABHA/ABDM recipient or standards-conformant transfer is connected.',
    customerTarget: 'provider-tab-customer-health_record',
  },
  {
    id: 'payments',
    audiences: ['customer', 'store'],
    title: 'Payments',
    readiness: 'Scaffold',
    details: 'The local demo links simulated payment, failure, and refund states to a confirmed mock pharmacy bill. No payment details or funds are collected; live gateway setup, merchant onboarding, and settlement reconciliation remain unavailable.',
    customerTarget: 'provider-tab-customer-payment_request',
  },
  {
    id: 'subscriptions',
    audiences: ['store'],
    title: 'Subscriptions',
    readiness: 'Scaffold',
    details: 'Sample tenant plans and lifecycle states are simulated locally. No subscription billing or commercial access control is enabled.',
  },
  {
    id: 'delivery_tracking',
    audiences: ['customer', 'store'],
    title: 'Delivery and tracking',
    readiness: 'Synthetic testing only',
    details: 'The local demo links simulated delivery milestones to a confirmed mock order and shows them to the customer. No courier, live location, stock reservation, proof of delivery, or real fulfillment is configured.',
    customerTarget: 'provider-tab-customer-delivery_tracking',
  },
  {
    id: 'pharmacy_os',
    audiences: ['store'],
    title: 'Complete Pharmacy OS',
    readiness: 'Partial',
    details: 'Inventory, sales, purchases, bills, staff, orders, and privacy workflows exist; external channel and fulfillment integrations remain separate.',
  },
  {
    id: 'compliance_workflows',
    audiences: ['store', 'customer'],
    title: 'Compliance workflows',
    readiness: 'Partial',
    details: 'Local review checklists and synthetic audit events are testable. This is not a legal, pharmacy, tax, or security certification.',
  },
  {
    id: 'ai_expansion',
    audiences: ['customer', 'store'],
    title: 'AI expansion',
    readiness: 'Restricted',
    details: 'The local dry run is fixed and catalog-only. No model is called; diagnosis, medical recommendations, and autonomous actions are excluded.',
    customerTarget: 'provider-tab-customer-ai_expansion',
  },
  {
    id: 'agent_platform',
    audiences: ['customer', 'store'],
    title: 'Support coordinator',
    readiness: 'Limited read-only',
    details: 'A deterministic router can retrieve reviewed app-help text and the signed-in customer’s latest request status. It cannot make purchases, change requests, or provide medical advice. Connected clinic tools beyond the limited read-only set are unavailable.',
    customerTarget: 'agent-platform',
  },
  {
    id: 'availability_agent',
    audiences: ['customer', 'store'],
    title: 'Availability agent',
    readiness: 'Partial',
    details: 'Catalog availability foundations exist; partner stock and back-in-stock integrations are not configured.',
  },
  {
    id: 'concierge_agent',
    requires: ['agent_platform', 'concierge_agent'],
    audiences: ['customer', 'store'],
    title: 'Concierge plans',
    readiness: 'Partial',
    details: 'Approval-plan UI exists; allergy checks and action execution are incomplete.',
  },
  {
    id: 'rag_answers',
    audiences: ['customer', 'store'],
    title: 'Answers with trusted sources',
    readiness: 'Limited app help',
    details: 'Answers retrieve reviewed app-help passages and display their source/version. This is extractive retrieval, not a generative model; clinical questions are handed off. Production source ingestion and multilingual retrieval are not configured.',
  },
  {
    id: 'order_recovery_agent',
    audiences: ['customer', 'store'],
    title: 'Order recovery',
    readiness: 'Partial',
    details: 'Recovery proposals exist; courier, slot-change and refund integrations are not configured.',
  },
  {
    id: 'pharmacist_copilot',
    audiences: ['store'],
    title: 'Pharmacist copilot',
    readiness: 'Partial',
    details: 'The prescription queue is available; automated summaries and source links are incomplete.',
  },
  {
    id: 'agent_evals',
    audiences: ['store'],
    title: 'Agent evaluation and rollout',
    readiness: 'Scaffold',
    details: 'Metrics and kill-switch APIs exist; golden evaluations and a rollout dashboard are incomplete.',
  },
  {
    id: 'advanced_security',
    audiences: ['store'],
    title: 'Advanced security controls',
    readiness: 'Partial',
    details: 'TOTP enrollment and challenges are implemented; production still requires Identity Platform policy and shared rate limiting.',
  },
]

export function FeatureAvailabilityGrid({ audience, features: providedFeatures, error: providedError = '' }) {
  const { t } = useLocalization()
  const localDemoBuild = isLocalDemoBuild()
  const hasProvidedFeatures = providedFeatures !== undefined
  const [loadedFeatures, setLoadedFeatures] = useState(null)
  const [loadError, setLoadError] = useState('')

  useEffect(() => {
    if (hasProvidedFeatures) return undefined
    let active = true
    loadFeatureFlags().then((result) => {
      if (active) setLoadedFeatures(result)
    }).catch((cause) => {
      if (active) setLoadError(cause instanceof Error ? cause.message : t('Feature availability could not be loaded.'))
    })
    return () => { active = false }
  }, [hasProvidedFeatures, t])

  const features = hasProvidedFeatures ? providedFeatures : loadedFeatures
  const error = hasProvidedFeatures ? providedError : loadError
  const visibleFeatures = featureCatalog.filter((feature) => feature.audiences.includes(audience))

  return <>
    {error && <p className="feature-availability-error" role="alert">{error} {t('Feature states are unavailable; no features were enabled.')}</p>}
    <div className="feature-availability-grid items-stretch">
      {visibleFeatures.map((feature) => {
        const requiredFlags = feature.requires || [feature.id]
        const enabled = features !== null && features !== undefined
          && requiredFlags.every((flag) => features[flag] === true)
        const state = error ? 'unavailable' : features === null ? 'checking' : enabled ? 'enabled' : 'disabled'
        const stateLabel = {
          unavailable: t('Status unavailable'),
          checking: t('Checking'),
          enabled: localDemoBuild ? t('Mock flow on') : t('Flag on'),
          disabled: localDemoBuild ? t('Mock flow unavailable') : t('Flag off'),
        }[state]

        return <article className="feature-availability-card" key={`${audience}-${feature.id}`}>
          <div className="feature-availability-card-heading">
            <h3>{t(feature.title)}</h3>
            <span className="feature-availability-readiness">{t(feature.readiness)}</span>
          </div>
          <span className={`feature-availability-state state-${state}`}>{stateLabel}</span>
          <p>{t(feature.details)}</p>
          {enabled && audience === 'customer' && feature.customerTarget && <a className="feature-availability-open" href={`#${feature.customerTarget}`}>{t('Open feature')}</a>}
        </article>
      })}
    </div>
    <p className="feature-availability-footnote">{localDemoBuild
      ? t('Mock flags only expose local UI and synthetic responses. They do not contact providers, enable clinical services, or make a feature production-ready.')
      : t('Feature flags are read-only here and remain controlled by the backend environment. A flag being on does not confirm that an external provider or clinical review is configured.')}</p>
  </>
}

export function StoreFeatureAvailability() {
  const { t } = useLocalization()
  return <section className="storefront-advanced-care feature-availability-page" aria-labelledby="store-feature-availability-title">
    <div>
      <p className="storefront-eyebrow">{t('STORE FEATURE STATUS')}</p>
      <h2 id="store-feature-availability-title">{t('Feature availability and readiness')}</h2>
      <p>{t('Review the pharmacy-facing features, their server-side flag state, and what still needs configuration before use.')}</p>
    </div>
    <FeatureAvailabilityGrid audience="store" />
  </section>
}
