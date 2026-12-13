import { useState } from 'react'
import { apiRequest } from '../lib/api'
import './FdeOnboardingCopilot.css'

export default function FdeOnboardingCopilot({ storeId = '', platformAdmin = false, demoMode = false }) {
  const [selectedFile, setSelectedFile] = useState(null)
  const [catalogText, setCatalogText] = useState('')
  const [adminStoreId, setAdminStoreId] = useState('')
  const [form20Number, setForm20Number] = useState('')
  const [form20Expiry, setForm20Expiry] = useState('')
  const [form21Number, setForm21Number] = useState('')
  const [form21Expiry, setForm21Expiry] = useState('')
  const [coldChainCapable, setColdChainCapable] = useState('')
  const [confirmMetadataStorage, setConfirmMetadataStorage] = useState(false)
  const [result, setResult] = useState(null)
  const [mcpReadiness, setMcpReadiness] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event) {
    event.preventDefault()
    const form = event.currentTarget
    setError('')
    setResult(null)
    setMcpReadiness(null)
    if (demoMode) {
      setError('Catalog normalization requires the authenticated API and is unavailable in local demo mode.')
      return
    }
    if (!selectedFile || !catalogText) {
      setError('Choose a CSV or JSON catalog export first.')
      return
    }
    const targetStoreId = platformAdmin ? adminStoreId.trim() : storeId
    if (!targetStoreId) {
      setError('Enter the store ID to inspect.')
      return
    }
    const complianceMetadata = {}
    if (form20Number || form20Expiry) {
      complianceMetadata.form20 = {
        license_number: form20Number || null,
        expires_on: form20Expiry || null,
      }
    }
    if (form21Number || form21Expiry) {
      complianceMetadata.form21 = {
        license_number: form21Number || null,
        expires_on: form21Expiry || null,
      }
    }
    if (coldChainCapable !== '') {
      complianceMetadata.cold_chain_capable = coldChainCapable === 'true'
    }
    if (Object.keys(complianceMetadata).length && !confirmMetadataStorage) {
      setError('Confirm that the self-reported licence and cold-chain metadata may be stored.')
      return
    }

    setBusy(true)
    try {
      const normalized = await apiRequest('/api/fde/normalize-catalog', {
        method: 'POST',
        body: {
          source_text: catalogText,
          format: selectedFile.name.toLowerCase().endsWith('.json') ? 'json' : 'csv',
          ...(platformAdmin ? { store_id: targetStoreId } : {}),
          ...(Object.keys(complianceMetadata).length
            ? {
              compliance_metadata: complianceMetadata,
              confirm_metadata_storage: confirmMetadataStorage,
            }
            : {}),
        },
      })
      setResult(normalized)
      setCatalogText('')
      setSelectedFile(null)
      form.reset()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The catalog preview could not be completed.')
    } finally {
      setBusy(false)
    }
  }

  async function loadReadiness() {
    setError('')
    setResult(null)
    setMcpReadiness(null)
    if (demoMode) {
      setError('Store readiness requires the authenticated API and is unavailable in local demo mode.')
      return
    }
    const targetStoreId = platformAdmin ? adminStoreId.trim() : storeId
    if (!targetStoreId) {
      setError('Enter the store ID to inspect.')
      return
    }
    setBusy(true)
    try {
      setResult(await apiRequest(`/api/fde/store-readiness/${encodeURIComponent(targetStoreId)}`))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Store readiness could not be loaded.')
    } finally {
      setBusy(false)
    }
  }

  async function runMcpReadinessAudit() {
    setError('')
    setMcpReadiness(null)
    setResult(null)
    if (demoMode) {
      setError('The connected clinic readiness check requires the authenticated API and is unavailable in local preview mode.')
      return
    }
    if (platformAdmin || !storeId) {
      setError('The connected clinic readiness check is available only in the signed-in store owner workspace.')
      return
    }
    setBusy(true)
    try {
      setMcpReadiness(await apiRequest('/api/mcp/tools/call', {
        method: 'POST',
        body: { tool_name: 'mcp_audit_store_readiness', arguments: {} },
      }))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The connected clinic readiness check could not be completed.')
    } finally {
      setBusy(false)
    }
  }

  const rows = result?.normalized_skus || []

  return (
    <section className="fde-onboarding-card" aria-labelledby="fde-onboarding-title">
      <header className="fde-onboarding-heading">
        <div>
          <span className="fde-onboarding-eyebrow">PHARMACY INVENTORY SETUP</span>
          <h2 id="fde-onboarding-title">Smart CSV Inventory Importer</h2>
        </div>
        {result?.score !== undefined && <strong className="fde-readiness-score">{result.score}% readiness</strong>}
        {result?.readiness?.score !== undefined && <strong className="fde-readiness-score">{result.readiness.score}% readiness</strong>}
      </header>
      <p className="fde-onboarding-note">
        Upload a Marg, Vyapar, Medeil, Excel-exported CSV, or JSON file for a preview. Schedule X,
        unverified schedules, and batches with fewer than 180 days to expiry are quarantined. No
        inventory is imported or published.
      </p>
      {demoMode && <p className="fde-onboarding-note">Inventory import, readiness checks, and connected clinic audits require the authenticated service and are unavailable in preview mode.</p>}
      {platformAdmin && <>
        <p className="fde-onboarding-note">Platform-admin access requires a verified MFA claim and is scoped to the selected store.</p>
        <label className="fde-admin-store-id">Store ID
        <input value={adminStoreId} onChange={(event) => setAdminStoreId(event.target.value)} maxLength={128} required />
        </label>
      </>}
      {!platformAdmin && <fieldset className="fde-compliance-fields">
        <legend>Optional self-reported readiness metadata</legend>
        <p>These details are stored with this store and are not independently verified.</p>
        <div className="fde-compliance-grid">
          <label>Form 20 licence number
            <input value={form20Number} onChange={(event) => setForm20Number(event.target.value)} maxLength={80} />
          </label>
          <label>Form 20 expiry
            <input type="date" value={form20Expiry} onChange={(event) => setForm20Expiry(event.target.value)} />
          </label>
          <label>Form 21 licence number
            <input value={form21Number} onChange={(event) => setForm21Number(event.target.value)} maxLength={80} />
          </label>
          <label>Form 21 expiry
            <input type="date" value={form21Expiry} onChange={(event) => setForm21Expiry(event.target.value)} />
          </label>
          <label>Cold-chain capability
            <select value={coldChainCapable} onChange={(event) => setColdChainCapable(event.target.value)}>
              <option value="">Not recorded</option>
              <option value="true">Available</option>
              <option value="false">Not available</option>
            </select>
          </label>
        </div>
        <label className="fde-metadata-consent">
          <input type="checkbox" checked={confirmMetadataStorage} onChange={(event) => setConfirmMetadataStorage(event.target.checked)} />
          <span>I confirm these details are self-reported and may be stored for this store's readiness checklist.</span>
        </label>
      </fieldset>}
      <form className="fde-onboarding-form" onSubmit={(event) => void submit(event)}>
        <label className="fde-file-input">Catalog export
          <input
            type="file"
            accept=".csv,.json,text/csv,application/json"
            required
            onChange={async (event) => {
              const file = event.target.files?.[0]
              if (file && file.size > 1_000_000) {
                event.target.value = ''
                setSelectedFile(null)
                setCatalogText('')
                setError('Catalog files must be 1 MB or smaller.')
                return
              }
              setSelectedFile(file || null)
              setResult(null)
              setError('')
              try {
                setCatalogText(file ? await file.text() : '')
              } catch {
                event.target.value = ''
                setSelectedFile(null)
                setCatalogText('')
                setError('The selected catalog file could not be read.')
              }
            }}
          />
        </label>
        <div className="fde-onboarding-actions">
          <button type="submit" disabled={busy || demoMode}>{busy ? 'Working…' : 'Preview catalog'}</button>
          <button type="button" className="fde-secondary-button" onClick={() => void loadReadiness()} disabled={busy || demoMode}>
            Check readiness
          </button>
          {!platformAdmin && <button type="button" className="fde-secondary-button" onClick={() => void runMcpReadinessAudit()} disabled={busy || demoMode}>
            Run connected clinic readiness check
          </button>}
        </div>
      </form>
      {error && <p className="fde-error" role="alert">{error}</p>}
      {result?.normalized_skus && <p className="fde-result-summary" role="status">
        {result.row_count} rows · {result.quarantined_count} quarantined · inventory unchanged
        {result.compliance_metadata_saved && ' · readiness metadata saved'}
      </p>}
      {result?.checks && <div className="fde-readiness-checks" role="status">
        <p>Form 20 metadata: {result.checks.form_20_metadata_present_and_unexpired ? 'present, expiry current' : 'missing or needs review'}</p>
        <p>Form 21 metadata: {result.checks.form_21_metadata_present_and_unexpired ? 'present, expiry current' : 'missing or needs review'}</p>
        <p>Cold-chain flag: {result.checks.cold_chain_flag_recorded ? 'recorded' : 'not recorded'}</p>
        <p>Catalog completeness: {result.checks.catalog_completeness_percent}%</p>
      </div>}
      {rows.length > 0 && <div className="fde-table-wrap">
        <table className="fde-catalog-table">
          <thead><tr><th>SKU</th><th>Salt / strength</th><th>Expiry</th><th>Compliance</th><th>Match suggestion</th></tr></thead>
          <tbody>{rows.map((row, index) => <tr key={`${row.batch_number || row.brand || 'sku'}-${index}`}>
            <td>{row.brand || 'Name missing'}{row.dosage_form && <small>{row.dosage_form}</small>}</td>
            <td>{row.salt || 'Salt missing'}{row.strength && <small>{row.strength}</small>}</td>
            <td>{row.expiry || 'Not supplied'}{row.days_to_expiry !== null && <small>{row.days_to_expiry} days remaining</small>}</td>
            <td>
              {row.quarantined
                ? <strong className="fde-quarantined">Quarantined: {row.quarantine_reasons.join(', ')}</strong>
                : <span>Review required</span>}
              {row.warnings.length > 0 && <small>{row.warnings.join(', ')}</small>}
            </td>
            <td>{row.match_suggestion
              ? <>{row.match_suggestion.existing_name}<small>{[row.match_suggestion.existing_generic, row.match_suggestion.existing_strength, row.match_suggestion.existing_dosage_form].filter(Boolean).join(' · ') || 'No canonical salt/strength/form available'}</small><small>Existing-catalog suggestion only · human confirmation required · {row.match_suggestion.similarity}</small></>
              : 'No confident match'}</td>
          </tr>)}</tbody>
        </table>
      </div>}
      {result?.warnings && <ul className="fde-readiness-warnings">{result.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>}
      {result?.disclaimer && <p className="fde-onboarding-note">{result.disclaimer}</p>}
      {mcpReadiness && <pre className="fde-mcp-readiness" role="status">{JSON.stringify(mcpReadiness, null, 2)}</pre>}
    </section>
  )
}
