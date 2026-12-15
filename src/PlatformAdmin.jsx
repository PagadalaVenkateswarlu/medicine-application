import { useCallback, useEffect, useState } from 'react'
import { apiRequest } from './lib/api'
import ClinicVerificationAdmin from './ClinicVerificationAdmin'
import PharmacovigilanceSignals from './components/PharmacovigilanceSignals'
import { isLocalDemoBuild } from './lib/localDemoMode'
import AdminFeedbackTriagePanel from './components/admin/AdminFeedbackTriagePanel'
import { formatLocalizedDateTime, useLocalization } from './lib/localization'
import './PlatformAdmin.css'

const emptyRecall = {
  country_code: 'IN',
  medicine_name: '',
  manufacturer: '',
  batch_number: '',
  recall_reason: '',
  source_title: '',
  source_url: '',
  effective_date: '',
}

function formatMessage(message, values) {
  return message.replace(/\{(\w+)\}/g, (placeholder, key) => (
    Object.hasOwn(values, key) ? String(values[key]) : placeholder
  ))
}

function formatDate(value, language, t) {
  if (!value) return t('Not specified')
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? value : formatLocalizedDateTime(parsed, language)
}

async function fetchRecallAdminData(countryFilter, t) {
  const featureResponse = await apiRequest('/api/features')
  const offlineDemo = featureResponse.offline_demo === true
  if (typeof featureResponse.features?.medicine_recall_admin !== 'boolean') {
    throw new Error(t('The server returned invalid recall-administration feature status.'))
  }
  if (!featureResponse.features.medicine_recall_admin) {
    return { enabled: false, items: [], auditItems: [], offlineDemo }
  }
  const [recalls, audit] = await Promise.all([
    apiRequest(`/api/admin/recalls?country_code=${encodeURIComponent(countryFilter)}&limit=100`),
    apiRequest('/api/admin/recall-audit?limit=100'),
  ])
  if (!Array.isArray(recalls.items) || !Array.isArray(audit.items)) {
    throw new Error(t('The server returned an invalid recall registry response.'))
  }
  return { enabled: true, items: recalls.items, auditItems: audit.items, offlineDemo }
}

export default function PlatformAdmin() {
  const { language, t } = useLocalization()
  const [enabled, setEnabled] = useState(null)
  const [offlineDemo, setOfflineDemo] = useState(false)
  const [items, setItems] = useState([])
  const [auditItems, setAuditItems] = useState([])
  const [countryFilter, setCountryFilter] = useState('IN')
  const [form, setForm] = useState(emptyRecall)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [busyRecallId, setBusyRecallId] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const load = useCallback(async () => {
    try {
      const data = await fetchRecallAdminData(countryFilter, t)
      setEnabled(data.enabled)
      setOfflineDemo(data.offlineDemo)
      setItems(data.items)
      setAuditItems(data.auditItems)
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : t('Could not load the recall registry.'))
    } finally {
      setLoading(false)
    }
  }, [countryFilter, t])

  useEffect(() => {
    let active = true
    async function loadInitialData() {
      try {
        const data = await fetchRecallAdminData(countryFilter, t)
        if (!active) return
        setEnabled(data.enabled)
        setOfflineDemo(data.offlineDemo)
        setItems(data.items)
        setAuditItems(data.auditItems)
        setError('')
      } catch (loadError) {
        if (!active) return
        setError(loadError instanceof Error ? loadError.message : t('Could not load the recall registry.'))
      } finally {
        if (active) setLoading(false)
      }
    }
    void loadInitialData()
    return () => { active = false }
  }, [countryFilter, t])

  async function refreshAudit() {
    try {
      const audit = await apiRequest('/api/admin/recall-audit?limit=100')
      if (!Array.isArray(audit.items)) throw new Error(t('The server returned invalid audit history.'))
      setAuditItems(audit.items)
    } catch (refreshError) {
      const detail = refreshError instanceof Error ? refreshError.message : t('Unexpected error')
      setError(formatMessage(t('The change was saved, but audit history could not be refreshed. {error}'), { error: detail }))
    }
  }

  async function submitRecall(event) {
    event.preventDefault()
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const body = {
        ...form,
        country_code: form.country_code.trim().toUpperCase(),
        medicine_name: form.medicine_name.trim(),
        manufacturer: form.manufacturer.trim() || null,
        batch_number: form.batch_number.trim() || null,
        recall_reason: form.recall_reason.trim(),
        source_title: form.source_title.trim(),
        effective_date: form.effective_date || null,
      }
      const created = await apiRequest('/api/admin/recalls', { method: 'POST', body })
      if (created.country_code === countryFilter) {
        setItems((current) => [created, ...current])
      }
      setForm(emptyRecall)
      setNotice(created.country_code === countryFilter
        ? t('Recall record added. Its source has not been independently verified.')
        : formatMessage(
            t('Recall record added for {countryCode}. Set the country filter to view it; its source has not been independently verified.'),
            { countryCode: created.country_code },
          ))
      await refreshAudit()
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : t('Could not save this recall record.'))
    } finally {
      setSaving(false)
    }
  }

  async function changeStatus(recall) {
    setBusyRecallId(recall.id)
    setError('')
    setNotice('')
    try {
      const updated = await apiRequest(`/api/admin/recalls/${recall.id}/status`, {
        method: 'PUT',
        body: { is_active: !recall.is_active },
      })
      setItems((current) => current.map((item) => item.id === updated.id ? updated : item))
      setNotice(updated.is_active ? t('Recall record activated.') : t('Recall record deactivated.'))
      await refreshAudit()
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : t('Could not update this recall record.'))
    } finally {
      setBusyRecallId(null)
    }
  }

  return <section className="platform-admin-page">
    <header className="platform-admin-heading">
      <div>
        <span className="section-eyebrow">{t('PLATFORM ADMINISTRATION')}</span>
        <h1>{t('Recall registry')}</h1>
        <p>{t('Record and review manually entered recall notices.')}</p>
      </div>
      <button className="secondary-button" type="button" onClick={() => { setLoading(true); setError(''); void load() }} disabled={loading}>{t('Refresh records')}</button>
    </header>

    <div className="platform-admin-warning" role="note">
      <strong>{t('Development and safety boundary')}</strong>
      <p>{t('Entries are staff-entered and are not checked against an authoritative live recall feed. A record does not make any cabinet medicine safe or eligible to share; Medicine Share listing and transfer remain disabled.')}</p>
    </div>
    {offlineDemo && <p className="platform-admin-empty" role="note">{t('MOCK DEMO ONLY. Recall records and review actions are synthetic and saved only on this device. No authoritative recall source is queried.')}</p>}

    {error && <p className="auth-alert auth-alert-error" role="alert">{error}</p>}
    {notice && <p className="auth-alert" role="status">{notice}</p>}
    {enabled === false && <div className="platform-admin-empty">
      <strong>{t('Recall administration is disabled')}</strong>
      <p>{t('Enable')} <code>FEATURE_MEDICINE_RECALL_ADMIN</code> {t('in the API environment to use this panel.')}</p>
    </div>}
    {enabled && <>
      <form className="platform-admin-form" onSubmit={submitRecall}>
        <div className="platform-admin-section-title">
          <div><h2>{t('Add a recall record')}</h2><p>{t('Enter a traceable source; HTTPS is required, but the source is not verified automatically.')}</p></div>
        </div>
        <div className="platform-admin-fields">
          <label>{t('Country code')}
            <input required minLength="2" maxLength="2" pattern="[A-Za-z]{2}" autoComplete="off" value={form.country_code} onChange={(event) => setForm({ ...form, country_code: event.target.value })} />
          </label>
          <label>{t('Medicine name')}
            <input required maxLength="160" value={form.medicine_name} onChange={(event) => setForm({ ...form, medicine_name: event.target.value })} />
          </label>
          <label>{t('Manufacturer')} <span>({t('optional')})</span>
            <input maxLength="120" value={form.manufacturer} onChange={(event) => setForm({ ...form, manufacturer: event.target.value })} />
          </label>
          <label>{t('Batch number')} <span>({t('optional')})</span>
            <input maxLength="80" value={form.batch_number} onChange={(event) => setForm({ ...form, batch_number: event.target.value })} />
          </label>
          <label className="platform-admin-wide">{t('Recall reason')}
            <textarea required maxLength="500" rows="3" value={form.recall_reason} onChange={(event) => setForm({ ...form, recall_reason: event.target.value })} />
          </label>
          <label>{t('Source title')}
            <input required maxLength="180" value={form.source_title} onChange={(event) => setForm({ ...form, source_title: event.target.value })} />
          </label>
          <label>{t('Effective date')} <span>({t('optional')})</span>
            <input type="date" value={form.effective_date} onChange={(event) => setForm({ ...form, effective_date: event.target.value })} />
          </label>
          <label className="platform-admin-wide">{t('Source URL (HTTPS)')}
            <input required type="url" maxLength="2048" placeholder="https://" value={form.source_url} onChange={(event) => setForm({ ...form, source_url: event.target.value })} />
          </label>
        </div>
        <div className="platform-admin-form-actions">
          <button className="primary-button" type="submit" disabled={saving}>{saving ? t('Saving...') : t('Add mock recall record')}</button>
        </div>
      </form>

      <section className="platform-admin-section">
        <div className="platform-admin-section-title">
          <div><h2>{t('Recall records')}</h2><p>{t('Newest first | up to 100 records by country.')}</p></div>
          <label className="platform-admin-country-filter">{t('Country filter')}
            <input minLength="2" maxLength="2" pattern="[A-Za-z]{2}" value={countryFilter} onChange={(event) => { setLoading(true); setError(''); setCountryFilter(event.target.value.toUpperCase()) }} aria-label={t('Filter recall records by two-letter country code')} />
          </label>
        </div>
        {loading ? <p className="platform-admin-loading">{t('Loading recall records...')}</p> : items.length === 0
          ? <div className="platform-admin-empty"><strong>{t('No recall records yet')}</strong><p>{t('New records will appear here after they are saved.')}</p></div>
          : <div className="platform-admin-records">{items.map((item) => <article className="platform-admin-record" key={item.id}>
            <div className="platform-admin-record-top">
              <div><span className={`platform-admin-status ${item.is_active ? 'is-active' : ''}`}>{item.is_active ? t('Active') : t('Inactive')}</span><h3>{item.medicine_name}</h3></div>
              <button className="secondary-button" type="button" disabled={busyRecallId === item.id} onClick={() => void changeStatus(item)}>{busyRecallId === item.id ? t('Updating...') : item.is_active ? t('Deactivate') : t('Activate')}</button>
            </div>
            <p>{item.recall_reason}</p>
            <dl className="platform-admin-details">
              <div><dt>{t('Country')}</dt><dd>{item.country_code}</dd></div>
              <div><dt>{t('Manufacturer')}</dt><dd>{item.manufacturer || t('Not specified')}</dd></div>
              <div><dt>{t('Batch')}</dt><dd>{item.batch_number || t('Not specified')}</dd></div>
              <div><dt>{t('Effective')}</dt><dd>{item.effective_date || t('Not specified')}</dd></div>
            </dl>
            <a href={item.source_url} target="_blank" rel="noreferrer">{item.source_title} {t('(opens in new tab)')}</a>
            <small>{formatMessage(t('Created {date} | record #{id}'), { date: formatDate(item.created_at, language, t), id: item.id })}</small>
          </article>)}</div>}
      </section>

      <section className="platform-admin-section">
        <div className="platform-admin-section-title"><div><h2>{t('Recent audit activity')}</h2><p>{t('Record creation and status changes are append-only for the application role.')}</p></div></div>
        {auditItems.length === 0 ? <div className="platform-admin-empty"><strong>{t('No audit events yet')}</strong></div> : <div className="platform-admin-audit">
          {auditItems.map((event) => <div className="platform-admin-audit-row" key={event.id}>
            <strong>{event.action}</strong><span>{event.medicine_name} | #{event.recall_id}</span><small>{formatMessage(t('{date} | admin {actorUid}'), { date: formatDate(event.created_at, language, t), actorUid: event.actor_uid })}</small>
          </div>)}
        </div>}
      </section>
    </>}
    <AdminFeedbackTriagePanel />
    <PharmacovigilanceSignals
      demoMode={isLocalDemoBuild() || import.meta.env.VITE_DEMO_BUILD === 'true' || import.meta.env.VITE_LOCAL_DEMO_DATA === 'true'}
    />
    <ClinicVerificationAdmin />
  </section>
}
