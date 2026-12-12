import './MedVBrand.css'

export default function MedVBrand({ compact = false, className = '' }) {
  const classes = ['medv-brand', className, compact && 'medv-brand-compact'].filter(Boolean).join(' ')
  return <span
    className={`${classes} inline-flex items-center gap-3 whitespace-nowrap`}
    role="img"
    aria-label="MedVaidya"
  >
    <span className="medv-brand-mark" aria-hidden="true"><span>V</span></span>
    {!compact && <span className="medv-brand-wordmark"><span>Med</span><strong>V</strong><span>aidya</span></span>}
  </span>
}
