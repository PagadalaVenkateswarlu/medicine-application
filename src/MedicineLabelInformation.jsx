import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocalization } from './lib/localization'
import ReadAloudButton from './ReadAloudButton'

export default function MedicineLabelInformation({ information, medicineName }) {
  const { t } = useLocalization()
  const [open, setOpen] = useState(false)
  const triggerRef = useRef(null)
  const closeRef = useRef(null)
  const sections = [
    [t('Uses stated in the label'), information?.uses],
    [t('Precautions'), information?.precautions],
    [t('Possible side effects'), information?.side_effects],
  ]
  const howToUse = t('Read the exact manufacturer leaflet and follow your pharmacist or clinician’s directions. This app does not provide dosage or treatment instructions.')

  const closeDialog = useCallback(() => {
    setOpen(false)
    triggerRef.current?.focus()
  }, [])

  useEffect(() => {
    if (!open) return undefined
    closeRef.current?.focus()
    function handleKeyDown(event) {
      if (event.key === 'Escape') closeDialog()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [closeDialog, open])

  return <div className="medicine-label-trigger">
    <button ref={triggerRef} type="button" className="medicine-label-open" aria-haspopup="dialog" onClick={() => setOpen(true)}>{t('Medicine information')}</button>
    {open && <div className="medicine-label-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) closeDialog()
    }}>
      <section className="medicine-label-dialog" role="dialog" aria-modal="true" aria-labelledby="medicine-label-title">
        <div className="medicine-label-heading">
          <div>
            <span className="medicine-label-eyebrow">{t('PHARMACIST-REVIEWED LABEL SUMMARY')}</span>
            <h2 id="medicine-label-title">{medicineName}</h2>
          </div>
          <div className="medicine-label-header-actions">
            <ReadAloudButton text={information
              ? `${medicineName}. ${t('Uses stated in the label')}: ${information.uses}. ${t('Precautions')}: ${information.precautions}. ${t('Possible side effects')}: ${information.side_effects}. ${t('How to use')}: ${howToUse}`
              : `${medicineName}. ${t('No pharmacist-reviewed manufacturer-label information is available for this listing yet. Ask a pharmacist for guidance.')} ${t('How to use')}: ${howToUse}`} />
            <button ref={closeRef} type="button" className="medicine-label-close" aria-label={t('Close medicine information')} onClick={closeDialog}>{t('Close')}</button>
          </div>
        </div>
        {information
          ? <>
            <p className="medicine-label-disclaimer">{t('Reviewed by a responsible pharmacist on {date}. The app does not independently verify pharmacist credentials or manufacturer authenticity.').replace('{date}', information.reviewed_at.slice(0, 10))}</p>
            <div className="medicine-label-sections">
              {sections.map(([title, text]) => <section className="medicine-label-section" key={title}>
                <h3>{title}</h3>
                <ul>{text.split(/\r?\n/).map((point) => point.trim().replace(/^[-*•]\s*/, '')).filter(Boolean).map((point, index) => <li key={`${title}-${index}`}>{point}</li>)}</ul>
              </section>)}
              <section className="medicine-label-section">
                <h3>{t('How to use')}</h3>
                <ul><li>{howToUse}</li></ul>
              </section>
            </div>
            <a className="medicine-label-source" href={information.source_url} target="_blank" rel="noopener noreferrer">{t('Open manufacturer insert: {title}').replace('{title}', information.source_title)}</a>
            <p className="medicine-label-footnote">{t('Information is not personal medical advice. Confirm the exact product leaflet and consult a pharmacist or clinician.')}</p>
          </>
          : <>
            <p className="medicine-label-info-empty">{t('No pharmacist-reviewed manufacturer-label information is available for this listing yet. Ask a pharmacist for guidance.')}</p>
            <div className="medicine-label-sections medicine-label-sections-single">
              <section className="medicine-label-section">
                <h3>{t('How to use')}</h3>
                <ul><li>{howToUse}</li></ul>
              </section>
            </div>
          </>}
      </section>
    </div>}
  </div>
}
