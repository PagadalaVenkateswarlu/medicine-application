import { useState } from 'react'
import { apiRequest } from '../lib/api'
import './MarketParityTools.css'

const CONSENT_NOTICE = 'market-parity-vision-v1'
const LOCAL_DEMO = import.meta.env.VITE_DEMO_BUILD === 'true'
  || import.meta.env.VITE_LOCAL_DEMO_DATA === 'true'

function syntheticResult(scanType) {
  return {
    status: 'synthetic_preview',
    scan_type: scanType,
    candidates: [{ label: 'SYNTHETIC SAMPLE LABEL', strength: 'not extracted', confidence: 0 }],
    image_stored: false,
    image_sent_to_provider: false,
    requires_pharmacist_review: true,
    disclaimer: 'This sample is not derived from the uploaded image. OCR/AI is not enabled; do not use it to identify or dispense medicine.',
  }
}

async function encodeImage(file) {
  const bytes = new Uint8Array(await file.arrayBuffer())
  let binary = ''
  const chunkSize = 0x8000
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize))
  }
  return btoa(binary)
}

export default function VisionPillScanner({ isAuthenticated = false, offline = false }) {
  const [file, setFile] = useState(null)
  const [scanType, setScanType] = useState('blister_pack')
  const [consent, setConsent] = useState(false)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function scan() {
    setError('')
    setResult(null)
    if (!file) {
      setError('Choose a JPEG, PNG, or WebP image first.')
      return
    }
    if (!consent) {
      setError('Confirm the scanner consent notice before continuing.')
      return
    }
    if (file.size > 8 * 1024 * 1024) {
      setError('Images may not exceed 8 MB.')
      return
    }
    setBusy(true)
    try {
      if (LOCAL_DEMO || offline) {
        setResult(syntheticResult(scanType))
        return
      }
      if (!isAuthenticated) throw new Error('Sign in with a verified customer account to use this tool.')
      await apiRequest('/api/customer/consents', {
        method: 'PUT',
        body: { purpose: 'vision_scanner', granted: true, notice_version: CONSENT_NOTICE },
      })
      const imageBase64 = await encodeImage(file)
      const response = await apiRequest('/api/vision/scan', {
        method: 'POST',
        body: {
          scan_type: scanType,
          media_type: file.type,
          image_base64: imageBase64,
          consent_notice_version: CONSENT_NOTICE,
        },
      })
      setResult(response)
    } catch (scanError) {
      setError(scanError.message || 'The scanner request failed.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="market-parity-card" aria-labelledby="vision-scanner-title">
      <h2 id="vision-scanner-title">Prescription &amp; Blister Scanner</h2>
      <p className="market-parity-notice">
        Demo mode uses a synthetic sample. An explicitly configured API can use local Tesseract OCR; photos are not stored or sent to an AI provider, and OCR does not identify medicines.
      </p>
      <div className="market-parity-fields">
        <label>
          Scan type
          <select value={scanType} onChange={(event) => setScanType(event.target.value)}>
            <option value="blister_pack">Blister pack</option>
            <option value="prescription">Prescription</option>
          </select>
        </label>
        <label>
          Image
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(event) => {
              setFile(event.target.files?.[0] || null)
              setResult(null)
              setError('')
            }}
          />
        </label>
      </div>
      {file && <p className="market-parity-muted">Selected: {file.name} ({Math.ceil(file.size / 1024)} KB)</p>}
      <label className="market-parity-consent">
        <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} />
        I understand this synthetic workflow does not identify a medicine or replace pharmacist review.
      </label>
      <button type="button" onClick={scan} disabled={busy}>
        {busy ? 'Reading image…' : LOCAL_DEMO || offline ? 'Run synthetic scan preview' : 'Scan image'}
      </button>
      {!isAuthenticated && !LOCAL_DEMO && <p className="market-parity-muted">A verified customer sign-in is required outside demo mode.</p>}
      {error && <p className="market-parity-error" role="alert">{error}</p>}
      {result && (
        <div className="market-parity-result" role="status">
          {result.status === 'local_ocr' ? (
            <>
              <strong>Unverified OCR text</strong>
              <pre>{result.recognized_text || 'No text detected.'}</pre>
            </>
          ) : (
            <>
              <strong>Sample output — not extracted from your photo</strong>
              <ul>
                {result.candidates.map((candidate, index) => (
                  <li key={`${candidate.label}-${index}`}>{candidate.label}: {candidate.strength}</li>
                ))}
              </ul>
            </>
          )}
          <p>{result.disclaimer}</p>
        </div>
      )}
    </section>
  )
}
