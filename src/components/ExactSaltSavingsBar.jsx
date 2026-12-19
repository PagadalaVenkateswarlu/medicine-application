import { findExactGenericPriceComparison } from '../lib/catalogPriceComparison'

export default function ExactSaltSavingsBar({ medicine, stores = [] }) {
  const comparison = findExactGenericPriceComparison(medicine, stores)
  if (!comparison) return null

  const relativePrice = Math.max(4, Math.min(100, (comparison.alternativePrice / comparison.sourcePrice) * 100))

  return (
    <aside className="storefront-salt-savings" aria-label="Exact listed generic price comparison">
      <div className="storefront-salt-savings-heading">
        <strong>{comparison.demoOnly ? 'Synthetic exact-salt comparison' : 'Exact-salt price comparison'}</strong>
        <span className="tabular-nums">{comparison.savingsPercent}% lower</span>
      </div>
      <div className="storefront-salt-savings-prices">
        <span>{medicine.brand && medicine.brand !== '—' ? `Branded listing · ${medicine.brand}` : 'Selected listing'} <strong className="tabular-nums">₹{comparison.sourcePrice.toFixed(2)}</strong></span>
        <span>Same listed generic · {comparison.alternativeName} · {comparison.alternativeStoreName} <strong className="tabular-nums">₹{comparison.alternativePrice.toFixed(2)}</strong></span>
      </div>
      <div
        className="storefront-salt-savings-track"
        role="img"
        aria-label={`Listed price comparison: current listing ₹${comparison.sourcePrice.toFixed(2)}, other listing ₹${comparison.alternativePrice.toFixed(2)}`}
      >
        <span style={{ width: `${relativePrice}%` }} />
      </div>
      <small>
        Same listed generic, strength, form, and route only. Prices and stock can change; this is not a substitution recommendation. Confirm the exact product with a pharmacist.
      </small>
    </aside>
  )
}
