import './MedVBrand.css'
import BrandMark from './components/ui/BrandMark'

export default function MedVBrand({ compact = false, className = '' }) {
  const classes = ['medv-brand', className, compact && 'medv-brand-compact'].filter(Boolean).join(' ')
  return <span
    className={`${classes} inline-flex items-center gap-3 whitespace-nowrap`}
    role="img"
    aria-label="MedVaidya · Venkateswara Medical Store"
  >
    <BrandMark className="medv-brand-mark" decorative />
    {!compact && <span className="medv-brand-wordmark"><span>Med</span><strong>V</strong><span>aidya</span></span>}
  </span>
}
