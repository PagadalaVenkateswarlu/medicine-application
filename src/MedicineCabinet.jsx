import { useEffect, useState } from 'react'
import { apiRequest } from './lib/api'
import { translateTemplate, useLocalization } from './lib/localization'
import './MedicineCabinet.css'

const offlineDemoEnabled = import.meta.env.VITE_DEMO_BUILD === 'true'
  && import.meta.env.VITE_LOCAL_DEMO_DATA === 'true'
  && import.meta.env.VITE_DEV_AUTH_BYPASS === 'true'

const emptyForm = {
  medicine_name: '',
  strength: '',
  expiry_date: '',
  quantity: '1',
  pack_condition: '',
  storage_type: '',
  batch_number: '',
  is_controlled: false,
  is_injectable: false,
  prescription_required: false,
}
const consentNoticeVersion = 'medicine-cabinet-2026-12-07-v1'
const photoConsentNoticeVersion = 'medicine-cabinet-photo-2026-12-16-v1'
const maximumPackPhotoBytes = 5 * 1024 * 1024
const packPhotoMediaTypes = new Set(['image/jpeg', 'image/png', 'image/webp'])

function reasonMessage(reasons, code) {
  return reasons.find((reason) => reason.code === code)?.message
}

export default function MedicineCabinet() {
  const { t } = useLocalization()
  const offlineDemo = offlineDemoEnabled
  const [items, setItems] = useState([])
  const [detailsExpanded, setDetailsExpanded] = useState(false)
  const [form, setForm] = useState(emptyForm)
  const [formOpen, setFormOpen] = useState(false)
  const [packPhoto, setPackPhoto] = useState(null)
  const [packPhotoInputKey, setPackPhotoInputKey] = useState(0)
  const [ocrText, setOcrText] = useState('')
  const [ocrBusy, setOcrBusy] = useState(false)
  const [capabilities, setCapabilities] = useState(null)
  const [savedPhoto, setSavedPhoto] = useState(null)
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [consentGranted, setConsentGranted] = useState(false)
  const [photoConsentGranted, setPhotoConsentGranted] = useState(false)
  const [consentChecked, setConsentChecked] = useState(false)
  const [consentBusy, setConsentBusy] = useState(false)
  const [photoConsentChecked, setPhotoConsentChecked] = useState(false)
  const [photoConsentBusy, setPhotoConsentBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    if (!packPhoto?.previewUrl) return undefined
    const url = packPhoto.previewUrl
    return () => URL.revokeObjectURL(url)
  }, [packPhoto?.previewUrl])

  useEffect(() => {
    if (!savedPhoto?.url) return undefined
    const url = savedPhoto.url
    return () => URL.revokeObjectURL(url)
  }, [savedPhoto?.url])

  useEffect(() => {
    let active = true
    void apiRequest('/api/customer/consents')
      .then(async (records) => {
        const consent = records.find((record) => record.purpose === 'medicine_cabinet' && record.granted)
        const photoConsent = records.find((record) => record.purpose === 'medicine_cabinet_photo' && record.granted)
        if (!active) return
        setConsentGranted(Boolean(consent))
        setPhotoConsentGranted(Boolean(photoConsent))
        if (!consent) return
        const [cabinetItems, providerCapabilities] = await Promise.all([
          apiRequest('/api/medicine-cabinet'),
          apiRequest('/api/medicine-cabinet/capabilities'),
        ])
        if (active) {
          setItems(cabinetItems)
          setCapabilities(providerCapabilities)
        }
      })
      .catch((cause) => {
        if (active) setError(cause instanceof Error ? cause.message : t('Could not load your medicine cabinet or consent status.'))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [t])

  async function updateConsent(granted) {
    if (!granted && !window.confirm(t('Revoke cabinet consent and permanently delete all medicines saved here?'))) return
    setConsentBusy(true)
    setError('')
    setNotice('')
    try {
      await apiRequest('/api/customer/consents', {
        method: 'PUT',
        body: {
          purpose: 'medicine_cabinet',
          granted,
          notice_version: consentNoticeVersion,
        },
      })
      setConsentGranted(granted)
      setConsentChecked(false)
      setFormOpen(false)
      if (!granted) {
        setPhotoConsentGranted(false)
        setItems([])
        setSavedPhoto(null)
      }
      setNotice(granted
        ? t('Cabinet consent recorded. You can now save private medicine details.')
        : t('Consent revoked and saved cabinet items deleted.'))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('Could not update cabinet consent.'))
    } finally {
      setConsentBusy(false)
    }
  }

  async function updatePhotoConsent(granted) {
    if (!granted && !window.confirm(t('Revoke photo/OCR consent and permanently delete saved cabinet photos?'))) return
    setPhotoConsentBusy(true)
    setError('')
    setNotice('')
    try {
      await apiRequest('/api/customer/consents', {
        method: 'PUT',
        body: {
          purpose: 'medicine_cabinet_photo',
          granted,
          notice_version: photoConsentNoticeVersion,
        },
      })
      setPhotoConsentGranted(granted)
      setPhotoConsentChecked(false)
      setOcrText('')
      setSavedPhoto(null)
      if (!granted) {
        setItems((current) => current.map((item) => ({ ...item, photo_available: false })))
      }
      setNotice(granted
        ? offlineDemo
          ? t('Mock photo consent recorded. The selected image stays on this device and OCR text is simulated.')
          : t('Photo consent recorded. Secure photo storage and local OCR are available only when configured.')
        : t('Photo consent revoked and saved cabinet photos deleted.'))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('Could not update photo consent.'))
    } finally {
      setPhotoConsentBusy(false)
    }
  }

  async function addItem(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const created = await apiRequest('/api/medicine-cabinet', {
        method: 'POST',
        body: {
          ...form,
          medicine_name: form.medicine_name.trim(),
          strength: form.strength.trim() || null,
          expiry_date: form.expiry_date.trim(),
          quantity: Number(form.quantity),
          batch_number: form.batch_number.trim() || null,
        },
      })
      let savedItem = created
      let savedNotice = t('Medicine saved to your private cabinet.')
      if (packPhoto && photoConsentGranted && capabilities?.photo_storage_available) {
        try {
          await apiRequest(`/api/medicine-cabinet/${created.id}/photo`, {
            method: 'PUT',
            body: packPhoto.file,
          })
          savedItem = { ...created, photo_available: true }
          savedNotice = offlineDemo
            ? t('Mock medicine and photo saved on this device.')
            : t('Medicine and encrypted photo saved to your private cabinet.')
        } catch (cause) {
          savedNotice = translateTemplate(t, 'Medicine saved, but its photo was not saved: {reason}', {
            reason: cause instanceof Error ? cause.message : t('photo upload failed.'),
          })
        }
      } else if (packPhoto) {
        savedNotice = photoConsentGranted
          ? t('Medicine saved. Photo storage is unavailable, so the photo was only previewed on this device.')
          : t('Medicine saved. The photo was only previewed on this device; photo consent was not granted.')
      }
      setItems((current) => [...current, savedItem].sort((left, right) => left.expiry_date.localeCompare(right.expiry_date)))
      setForm(emptyForm)
      setFormOpen(false)
      setPackPhoto(null)
      setPackPhotoInputKey((current) => current + 1)
      setOcrText('')
      setNotice(savedNotice)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('Could not save this medicine.'))
    } finally {
      setBusy(false)
    }
  }

  function choosePackPhoto(event) {
    const file = event.target.files?.[0]
    setError('')
    setOcrText('')
    if (!file) {
      setPackPhoto(null)
      return
    }
    if (!packPhotoMediaTypes.has(file.type)) {
      setPackPhoto(null)
      setPackPhotoInputKey((current) => current + 1)
      setError(t('Choose a JPEG, PNG, or WebP pack photo.'))
      return
    }
    if (file.size < 1 || file.size > maximumPackPhotoBytes) {
      setPackPhoto(null)
      setPackPhotoInputKey((current) => current + 1)
      setError(t('Pack photos must be non-empty and no larger than 5 MB.'))
      return
    }
    try {
      setPackPhoto({
        previewUrl: URL.createObjectURL(file),
        mediaType: file.type,
        sizeBytes: file.size,
        file,
      })
    } catch (previewError) {
      setPackPhoto(null)
      setError(previewError instanceof Error
        ? translateTemplate(t, 'Could not preview this image: {reason}', { reason: previewError.message })
        : t('Could not preview this image.'))
    }
  }

  async function runLocalOcr() {
    if (!packPhoto || !photoConsentGranted) return
    setOcrBusy(true)
    setError('')
    setOcrText('')
    try {
      const result = await apiRequest('/api/medicine-cabinet/ocr', {
        method: 'POST',
        body: packPhoto.file,
      })
      setOcrText(result.text || t('No readable text was found. Enter the details manually.'))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('Local OCR could not read this photo.'))
    } finally {
      setOcrBusy(false)
    }
  }

  async function viewSavedPhoto(item) {
    setError('')
    try {
      const image = await apiRequest(`/api/medicine-cabinet/${item.id}/photo`, {
        responseType: 'blob',
      })
      setSavedPhoto({ itemId: item.id, url: URL.createObjectURL(image) })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('Could not load the saved photo.'))
    }
  }

  async function removeSavedPhoto(item) {
    setError('')
    try {
      await apiRequest(`/api/medicine-cabinet/${item.id}/photo`, { method: 'DELETE' })
      setItems((current) => current.map((entry) => entry.id === item.id
        ? { ...entry, photo_available: false }
        : entry))
      if (savedPhoto?.itemId === item.id) setSavedPhoto(null)
      setNotice(t('Saved medicine photo deleted.'))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('Could not delete the saved photo.'))
    }
  }

  async function attachPhotoToItem(item, event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (!packPhotoMediaTypes.has(file.type)) {
      setError(t('Choose a JPEG, PNG, or WebP pack photo.'))
      return
    }
    if (file.size < 1 || file.size > maximumPackPhotoBytes) {
      setError(t('Pack photos must be non-empty and no larger than 5 MB.'))
      return
    }
    setError('')
    try {
      await apiRequest(`/api/medicine-cabinet/${item.id}/photo`, {
        method: 'PUT',
        body: file,
      })
      setItems((current) => current.map((entry) => entry.id === item.id
        ? { ...entry, photo_available: true }
        : entry))
      setNotice(offlineDemo ? t('Mock photo saved on this device.') : t('Encrypted photo saved to your private cabinet.'))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('Could not save this photo.'))
    }
  }

  async function removeItem(item) {
    if (!window.confirm(t('Remove {medicineName} from your cabinet?').replace('{medicineName}', item.medicine_name))) return
    setError('')
    try {
      await apiRequest(`/api/medicine-cabinet/${item.id}`, { method: 'DELETE' })
      setItems((current) => current.filter((entry) => entry.id !== item.id))
      setNotice(t('Medicine removed from your cabinet.'))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('Could not remove this medicine.'))
    }
  }

  const sealedCount = items.filter((item) => item.pack_condition === 'sealed').length
  const expiringCount = items.filter((item) => item.status === 'Expiring soon').length
  const expiryReminders = items.filter((item) => item.expiry_reminder)
  const orderNotificationLabel = capabilities === null
    ? t('Status unavailable')
    : capabilities.order_notifications === 'mock_simulated'
      ? t('Mock event log · no messages are sent')
      : capabilities.order_notifications === 'store_dashboard_only'
      ? t('Store dashboard only · external email suppressed')
      : t('Store dashboard and configured email')
  const photoStorageLabel = capabilities === null
    ? t('Status unavailable')
    : capabilities.photo_mode === 'local_mock'
      ? t('Mock-only local device storage')
    : capabilities.photo_storage_available
      ? photoConsentGranted ? t('Configured · separate consent required') : t('Configured · photo consent required')
      : t('Unavailable · valid encryption keyring required')
  const ocrAvailabilityLabel = capabilities === null
    ? t('Status unavailable')
    : capabilities.ocr_mode === 'mock_text'
      ? t('Mock text only · image is not processed')
    : capabilities.ocr_available
      ? t('Available · local text draft only')
      : t('Unavailable · Tesseract not installed on API host')

  return <section className="medicine-cabinet" id="medicine-cabinet" aria-labelledby="medicine-cabinet-title">
    <header className="medicine-cabinet-heading">
      <div>
        <p className="storefront-eyebrow">{t('PRIVATE MEDICINE RECORDS')}</p>
        <h2 id="medicine-cabinet-title">{t('My cabinet')}</h2>
        <p>{t('Track pack details and expiry dates. This private cabinet does not list or transfer medicines.')}</p>
      </div>
      {consentGranted && <button className="storefront-button" type="button" onClick={() => {
        if (formOpen) {
          setPackPhoto(null)
          setOcrText('')
          setPackPhotoInputKey((current) => current + 1)
        }
        setFormOpen(!formOpen)
      }} aria-expanded={formOpen}>
        {formOpen ? t('Close form') : t('Log a medicine')}
      </button>}
    </header>

    <div className="medicine-cabinet-stats" aria-label={t('Medicine cabinet summary')}>
      <div><strong>{sealedCount}</strong><span>{t('Sealed')}</span></div>
      <div><strong>{expiringCount}</strong><span>{t('Expiring soon')}</span></div>
      <div><strong>0</strong><span>{t('Shared · unavailable')}</span></div>
    </div>

    <p className="medicine-cabinet-disclaimer">{items[0]?.safety_check?.disclaimer || t("Always follow your doctor's advice before use.")}</p>
    {offlineDemo && <p className="storefront-alert" role="note">{t('MOCK DEMO ONLY. Cabinet entries, consent choices, photos, and simulated notifications stay on this device. OCR returns fixture text and does not process the selected image. Do not enter real personal or health information.')}</p>}
    <p className="medicine-cabinet-privacy">{t('Sharing remains disabled pending country-specific legal review and authoritative recall and clinic checks. Expiry notices appear in the app when this cabinet is opened; background delivery is not configured. In mock mode, SMS and push events are recorded as simulations only and no message is sent. Mock photos stay in this browser or app storage; production photos require separate consent, an encryption keyring, and the database migration. Production OCR runs locally on the API host; every extracted detail must be checked and entered manually.')}</p>

    {consentGranted && <section className="medicine-cabinet-services" aria-labelledby="medicine-cabinet-services-title">
      <h3 id="medicine-cabinet-services-title">{t('Notification and photo services')}</h3>
      <div className="medicine-cabinet-service-grid">
        <div><strong>{t('Expiry reminders')}</strong><span>{t('In-app when cabinet is opened')}</span></div>
        <div><strong>{t('Order/request alerts')}</strong><span>{orderNotificationLabel}</span></div>
        <div><strong>{t('SMS and remote push')}</strong><span>{capabilities?.offline_demo ? t('Mock only · no messages sent') : t('Off · no provider configured')}</span></div>
        <div><strong>{offlineDemo ? t('Local mock pack photos') : t('Encrypted pack photos')}</strong><span>{photoStorageLabel}</span></div>
        <div><strong>{t('Local OCR')}</strong><span>{ocrAvailabilityLabel}</span></div>
      </div>
      <p>{t('These controls do not send data to SMS, push, cloud-OCR, or AI providers. Mock delivery events are simulations only; production delivery requires separately approved providers.')}</p>
    </section>}

    {consentGranted && expiryReminders.length > 0 && <section className="medicine-cabinet-reminders" aria-labelledby="medicine-cabinet-reminders-title" role="status" aria-live="polite">
      <div><h3 id="medicine-cabinet-reminders-title">{t('Expiry reminders')}</h3><p>{t('In-app only. No SMS or push notification is sent.')}</p></div>
      <ul>{expiryReminders.map((item) => {
        const reminder = item.expiry_reminder
        const expiryText = reminder.days_remaining === 0
          ? t('expires today')
          : t('expires in {count} {unit}').replace('{count}', reminder.days_remaining).replace('{unit}', t(reminder.days_remaining === 1 ? 'day' : 'days'))
        return <li key={item.id}><strong>{t('{count}-day reminder').replace('{count}', reminder.window_days)}</strong><span>{item.medicine_name} · {expiryText}</span></li>
      })}</ul>
    </section>}

    {consentGranted && <section className="medicine-cabinet-consent medicine-cabinet-photo-consent" aria-labelledby="medicine-cabinet-photo-consent-title">
    <h3 id="medicine-cabinet-photo-consent-title">{t('Optional pack-photo and OCR consent')}</h3>
    <p>{offlineDemo
      ? t('A selected sample image is stored only in this device’s local demo storage. The OCR button returns fixture text; it does not inspect the image or contact a provider. Revoke consent to delete the local mock photo.')
      : t('A selected photo is sent to this app’s API and stored encrypted in its database. If local Tesseract is installed, OCR processes it on that API host. The image is not sent to an AI or external OCR provider and is not used to assess safety. Revoke consent to delete saved cabinet photos.')}</p>
    {photoConsentGranted
      ? <button type="button" className="medicine-cabinet-revoke" onClick={() => void updatePhotoConsent(false)} disabled={photoConsentBusy}>{t('Revoke photo consent and delete saved photos')}</button>
      : <><label><input type="checkbox" checked={photoConsentChecked} onChange={(event) => setPhotoConsentChecked(event.target.checked)} /><span>{offlineDemo ? t('I agree to store a synthetic test photo locally and view mock OCR text.') : t('I agree to upload and store cabinet photos encrypted and to process them with local OCR when available.')}</span></label>
        <button type="button" className="storefront-button" onClick={() => void updatePhotoConsent(true)} disabled={!photoConsentChecked || photoConsentBusy}>{photoConsentBusy ? t('Saving…') : t('Agree to photo storage and OCR')}</button></>}
    </section>}

    {error && <p className="storefront-alert error" role="alert">{error}</p>}
    {notice && <p className="storefront-alert" role="status">{notice}</p>}

    {consentGranted
      ?       <button type="button" className="medicine-cabinet-revoke" onClick={() => void updateConsent(false)} disabled={consentBusy}>{t('Revoke consent and delete cabinet data')}</button>
      : <section className="medicine-cabinet-consent" aria-labelledby="medicine-cabinet-consent-title">
        <h3 id="medicine-cabinet-consent-title">{t('Private cabinet consent')}</h3>
        <p>{t('Allow this account to store the medicine details below for your private cabinet. The information is not shown to pharmacies or other users. You can revoke this permission later; revoking deletes the cabinet entries. Do not enter diagnoses or upload prescriptions here.')}</p>
        <label><input type="checkbox" checked={consentChecked} onChange={(event) => setConsentChecked(event.target.checked)} /><span>{t('I agree to store these medicine details in my private cabinet.')}</span></label>
        <button type="button" className="storefront-button" onClick={() => void updateConsent(true)} disabled={!consentChecked || consentBusy}>{consentBusy ? t('Saving…') : t('Agree and continue')}</button>
      </section>}

    {consentGranted && formOpen && <form className="medicine-cabinet-form" onSubmit={addItem}>
      <h3>{t('Medicine details')}</h3>
      <label>{t('Medicine name')}<input required maxLength={160} value={form.medicine_name} onChange={(event) => setForm({ ...form, medicine_name: event.target.value })} /></label>
      <div className="medicine-cabinet-form-row">
        <label>{t('Strength')}<input maxLength={80} value={form.strength} onChange={(event) => setForm({ ...form, strength: event.target.value })} placeholder={t('e.g. 500 mg')} /></label>
        <label>{t('Expiry (MM/YYYY)')}<input required inputMode="numeric" pattern="(0[1-9]|1[0-2])/[0-9]{4}" placeholder="08/2027" value={form.expiry_date} onChange={(event) => setForm({ ...form, expiry_date: event.target.value })} /></label>
      </div>
      <div className="medicine-cabinet-form-row">
        <label>{t('Quantity')}<input required type="number" min="1" max="500" step="1" value={form.quantity} onChange={(event) => setForm({ ...form, quantity: event.target.value })} /></label>
        <label>{t('Pack condition')}<select required value={form.pack_condition} onChange={(event) => setForm({ ...form, pack_condition: event.target.value })}>
          <option value="">{t('Choose condition')}</option><option value="sealed">{t('Sealed')}</option><option value="opened">{t('Opened')}</option>
        </select></label>
      </div>
      <div className="medicine-cabinet-form-row">
        <label>{t('Storage type')}<select required value={form.storage_type} onChange={(event) => setForm({ ...form, storage_type: event.target.value })}>
          <option value="">{t('Choose storage')}</option><option value="ambient">{t('Room temperature')}</option><option value="refrigerated">{t('Refrigerated')}</option>
        </select></label>
        <label>{t('Batch number')}<input maxLength={80} value={form.batch_number} onChange={(event) => setForm({ ...form, batch_number: event.target.value })} /></label>
      </div>
      <label className="medicine-cabinet-photo-field">{t('Pack photo (optional)')}
        <input key={packPhotoInputKey} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" onChange={choosePackPhoto} aria-describedby="medicine-cabinet-photo-help" />
        <small id="medicine-cabinet-photo-help">{t('JPEG, PNG, or WebP; up to 5 MB. Without photo consent or a configured encryption key, the image remains only a temporary preview.')}</small>
      </label>
      {packPhoto && <div className="medicine-cabinet-photo-preview">
        <img src={packPhoto.previewUrl} alt={t('Temporary local preview of the selected medicine pack')} />
        <div><span>{packPhoto.mediaType} · {Math.max(1, Math.round(packPhoto.sizeBytes / 1024))} KB</span>
          <div className="medicine-cabinet-photo-actions">
            <button type="button" className="storefront-button secondary" onClick={() => void runLocalOcr()} disabled={!photoConsentGranted || !capabilities?.ocr_available || ocrBusy}>{ocrBusy ? t('Reading locally…') : t('Read label locally')}</button>
            <button type="button" className="storefront-button secondary" onClick={() => {
              setPackPhoto(null)
              setPackPhotoInputKey((current) => current + 1)
              setOcrText('')
            }}>{t('Remove preview')}</button>
          </div>
        </div>
      </div>}
      {!capabilities?.ocr_available && packPhoto && <p className="medicine-cabinet-ocr-note" role="note">{t('Local OCR is unavailable. The image was not processed; enter and verify all details manually.')}</p>}
      {ocrText && <div className="medicine-cabinet-ocr-result"><strong>{capabilities?.ocr_mode === 'mock_text' ? t('Mock OCR text · image not processed') : t('OCR draft · verify before entering')}</strong><textarea value={ocrText} readOnly rows={5} aria-label={t('Locally recognized label text')} /><p>{t('OCR can be incomplete or incorrect. It does not confirm medicine identity, strength, expiry, or safety.')}</p></div>}
      <fieldset className="medicine-cabinet-checks">
        <legend>{t('Check the medicine label')}</legend>
        <label><input type="checkbox" checked={form.is_controlled} onChange={(event) => setForm({ ...form, is_controlled: event.target.checked })} /><span>{t('Controlled medicine')}</span></label>
        <label><input type="checkbox" checked={form.is_injectable} onChange={(event) => setForm({ ...form, is_injectable: event.target.checked })} /><span>{t('Injectable')}</span></label>
        <label><input type="checkbox" checked={form.prescription_required} onChange={(event) => setForm({ ...form, prescription_required: event.target.checked })} /><span>{t('Prescription required')}</span></label>
      </fieldset>
      <div className="medicine-cabinet-form-actions">
        <button type="button" className="storefront-button secondary" onClick={() => {
          setFormOpen(false)
          setPackPhoto(null)
          setPackPhotoInputKey((current) => current + 1)
          setOcrText('')
        }} disabled={busy}>{t('Cancel')}</button>
        <button type="submit" className="storefront-button" disabled={busy}>{offlineDemo ? busy ? t('Saving mock data…') : t('Save mock item') : busy ? t('Saving…') : t('Save to cabinet')}</button>
      </div>
    </form>}

    {loading ? <p role="status">{t('Loading your cabinet…')}</p> : !consentGranted ? null : items.length === 0
      ? <div className="medicine-cabinet-empty"><strong>{t('No medicines logged yet')}</strong><p>{t('Add pack details to keep expiry information in one private place.')}</p></div>
      : <>
        <div className="table-scroll responsive-table-wrap">
          <table className="data-table responsive-health-table">
            <thead><tr><th>{t('Medicine & strength')}</th><th>{t('Batch & expiry')}</th><th>{t('CDSCO recall status')}</th><th>{t('Storage')}</th><th>{t('Details')}</th></tr></thead>
            <tbody>{items.map((item) => {
              const reasons = item.safety_check?.blocking_reasons || []
              const recall = reasonMessage(reasons, 'recalled_batch')
              const recallUnavailable = reasonMessage(reasons, 'recall_check_unavailable')
              return <tr key={`summary-${item.id}`}>
                <td><div className="company-cell"><strong>{item.medicine_name}</strong><span>{item.strength || t('Strength not recorded')}</span></div></td>
                <td><div className="company-cell"><strong>{item.batch_number || t('Batch not recorded')}</strong><span>{item.expiry_month}</span></div></td>
                <td><span className={`status-pill${recall ? ' status-recall' : recallUnavailable ? ' status-pending' : ''}`}>{recall || recallUnavailable || t('No match reported')}</span></td>
                <td>{item.storage_type === 'ambient' ? t('Room temperature') : item.storage_type === 'refrigerated' ? t('Refrigerated') : t('Not recorded')}</td>
                <td><button type="button" className="storefront-link" onClick={() => setDetailsExpanded(true)}>{t('Open record')}</button></td>
              </tr>
            })}</tbody>
          </table>
        </div>
        <details className="medicine-cabinet-record-details" open={detailsExpanded} onToggle={(event) => setDetailsExpanded(event.currentTarget.open)}>
          <summary>{t('Open detailed safety checks, saved photos, and record actions')}</summary>
          <div className="medicine-cabinet-list">{items.map((item) => {
        const reasons = item.safety_check?.blocking_reasons || []
        const notices = item.safety_check?.notices || []
        const recallReason = reasonMessage(reasons, 'recalled_batch') || reasonMessage(reasons, 'recall_check_unavailable')
        return <article className="medicine-cabinet-item" id={`medicine-cabinet-record-${item.id}`} key={item.id}>
          <div className="medicine-cabinet-item-header">
            <div><h3>{item.medicine_name}</h3><p>{item.strength || t('Strength not recorded')} · {item.expiry_month} · {t('Qty')} {item.quantity ?? t('unknown')}</p></div>
            <span className={`medicine-cabinet-expiry medicine-cabinet-expiry-${item.status.toLowerCase().replaceAll(' ', '-')}`}>{t(item.status)}</span>
          </div>
          <p className="medicine-cabinet-item-meta">{item.pack_condition === 'sealed' ? t('Sealed') : item.pack_condition === 'opened' ? t('Opened') : t('Pack condition not recorded')} · {item.storage_type === 'ambient' ? t('Room temperature') : item.storage_type === 'refrigerated' ? t('Refrigerated') : t('Storage not recorded')}{item.batch_number ? ` · ${t('Batch')} ${item.batch_number}` : ''}</p>
          <ul className="medicine-cabinet-checklist">
            <li className={item.pack_condition === 'sealed' ? 'passed' : 'blocked'}>{t('Seal intact')}: {item.pack_condition === 'sealed' ? t('reported sealed') : item.pack_condition === 'opened' ? t('opened; not shareable') : t('not confirmed')}</li>
            <li className={item.status === 'OK' ? 'passed' : 'blocked'}>{t('Expiry over six months away')}: {item.status === 'OK' ? t('yes') : t('no / review')}</li>
            <li className={recallReason ? 'blocked' : 'passed'}>{t('Recall check')}: {recallReason || t('no match reported')}</li>
            <li className={item.prescription_required === true ? 'review' : item.prescription_required === false ? 'passed' : 'blocked'}>{t('Prescription')}: {item.prescription_required === true ? t('pharmacist confirmation required') : item.prescription_required === false ? t('not flagged') : t('not confirmed')}</li>
          </ul>
          {notices.map((noticeItem) => <p className="medicine-cabinet-item-notice" key={noticeItem.code}>{noticeItem.message}</p>)}
          <div className="medicine-cabinet-item-footer">
            <span>{item.safety_check?.can_list ? t('Eligible for later review; not listed') : t('Not clear for sharing')}</span>
            {item.photo_available && <>
              <button type="button" className="storefront-link" onClick={() => void viewSavedPhoto(item)} disabled={!photoConsentGranted}>{t('View saved photo')}</button>
              <button type="button" className="storefront-link" onClick={() => void removeSavedPhoto(item)} disabled={!photoConsentGranted}>{t('Delete photo')}</button>
            </>}
            {photoConsentGranted && capabilities?.photo_storage_available && <label className="medicine-cabinet-attach-photo">
              {item.photo_available ? t('Replace photo') : t('Attach photo')}
              <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => void attachPhotoToItem(item, event)} aria-label={t('{action} photo for {medicineName}').replace('{action}', t(item.photo_available ? 'Replace' : 'Attach')).replace('{medicineName}', item.medicine_name)} />
            </label>}
            <button type="button" className="storefront-link" onClick={() => void removeItem(item)}>{t('Remove')}</button>
          </div>
          {savedPhoto?.itemId === item.id && <div className="medicine-cabinet-photo-preview saved">
            <img src={savedPhoto.url} alt={t('Saved private pack photo for {medicineName}').replace('{medicineName}', item.medicine_name)} />
            <button type="button" className="storefront-link" onClick={() => setSavedPhoto(null)}>{t('Close photo')}</button>
          </div>}
        </article>
          })}</div>
        </details>
      </>}
  </section>
}
