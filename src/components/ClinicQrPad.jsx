import { useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { apiRequest } from '../lib/api'
import './MarketParityTools.css'

const CONSENT_NOTICE = 'market-parity-clinic-pad-v1'
const LOCAL_DEMO = import.meta.env.VITE_DEMO_BUILD === 'true'
  || import.meta.env.VITE_LOCAL_DEMO_DATA === 'true'

function makeDemoCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(18))
  return `DEMO-${Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')}`
}

export default function ClinicQrPad({ isAuthenticated = false, offline = false }) {
  const [consent, setConsent] = useState(false)
  const [share, setShare] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function createShare() {
    setError('')
    setShare(null)
    if (!consent) {
      setError('Confirm the synthetic QR notice before creating a code.')
      return
    }
    setBusy(true)
    try {
      if (LOCAL_DEMO || offline) {
        const code = makeDemoCode()
        setShare({
          code,
          value: code,
          disclaimer: 'Synthetic QR only. It contains no health details and is not a prescription.',
        })
        return
      }
      if (!isAuthenticated) throw new Error('Sign in with a verified customer account to create a QR code.')
      await apiRequest('/api/customer/consents', {
        method: 'PUT',
        body: { purpose: 'clinic_pad', granted: true, notice_version: CONSENT_NOTICE },
      })
      const result = await apiRequest('/api/clinic-pad/sessions', {
        method: 'POST',
        body: { consent_notice_version: CONSENT_NOTICE },
      })
      const apiOrigin = (import.meta.env.VITE_API_BASE_URL || window.location.origin).replace(/\/+$/, '')
      setShare({
        code: result.share_code,
        value: `${apiOrigin}/api/clinic-pad/resolve/${encodeURIComponent(result.share_code)}`,
        disclaimer: result.disclaimer,
      })
    } catch (requestError) {
      setError(requestError.message || 'Could not create the QR preview.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="market-parity-card" aria-labelledby="clinic-qr-title">
      <h2 id="clinic-qr-title">Clinic Pad QR Preview</h2>
      <p className="market-parity-notice">
        A short-lived synthetic code only. It shares no patient details and cannot create or authorize an e-prescription.
      </p>
      <label className="market-parity-consent">
        <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} />
        I understand this is a demonstration code, not a medical document.
      </label>
      <button type="button" onClick={createShare} disabled={busy}>
        {busy ? 'Creating…' : 'Create synthetic QR code'}
      </button>
      {!isAuthenticated && !LOCAL_DEMO && <p className="market-parity-muted">A verified customer sign-in is required outside demo mode.</p>}
      {error && <p className="market-parity-error" role="alert">{error}</p>}
      {share && (
        <div className="market-parity-qr" role="status">
          <QRCodeSVG value={share.value} size={192} title="Synthetic clinic pad code" />
          <p className="market-parity-muted">Code expires after 15 minutes. Do not treat it as a prescription.</p>
          <p>{share.disclaimer}</p>
        </div>
      )}
    </section>
  )
}
