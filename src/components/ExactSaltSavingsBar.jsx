import { useState } from 'react'
import { Bell, BellOff } from 'lucide-react'
import { findExactGenericPriceComparison, getExactSaltCostBreakdown } from '../lib/catalogPriceComparison'

export default function ExactSaltSavingsBar({ medicine, stores = [] }) {
  const comparison = findExactGenericPriceComparison(medicine, stores)
  const alertKey = `medv-price-alert:${medicine?.id || medicine?.name || 'unknown'}`
  const [alertEnabled, setAlertEnabled] = useState(() => {
    try { return localStorage.getItem(alertKey) === '1' } catch { return false }
  })
  if (!comparison) return null

  const breakdown = getExactSaltCostBreakdown(comparison)
  if (!breakdown) return null

  return (
    <aside className="storefront-salt-savings" aria-label="Exact listed generic price comparison">
      <div className="storefront-salt-savings-heading">
        <strong>{comparison.demoOnly ? 'Synthetic exact-salt comparison' : 'Exact-salt price comparison'}</strong>
        <span className="tabular-nums">Save up to {breakdown.savingsPercent}%</span>
        <button
          type="button"
          className="storefront-price-alert-toggle"
          aria-pressed={alertEnabled}
          onClick={() => {
            const next = !alertEnabled
            setAlertEnabled(next)
            try { localStorage.setItem(alertKey, next ? '1' : '0') } catch {}
          }}
        >
          {alertEnabled ? <BellOff size={16} aria-hidden="true" /> : <Bell size={16} aria-hidden="true" />}
          {alertEnabled ? 'Alert saved' : 'Price / stock alert'}
        </button>
      </div>
      <div className="storefront-salt-savings-prices">
        <span>{medicine.brand && medicine.brand !== '—' ? `Branded listing · ${medicine.brand}` : 'Selected listing'} <strong className="tabular-nums">₹{comparison.sourcePrice.toFixed(2)}</strong></span>
        <span>Same listed generic · {comparison.alternativeName} · {comparison.alternativeStoreName} <strong className="tabular-nums">₹{comparison.alternativePrice.toFixed(2)}</strong></span>
      </div>
      <div className="storefront-salt-cost-breakdown" aria-label="Listed brand/retail premium and exact-salt generic cost comparison">
        <div>
          <span>Branded marketing &amp; retail markup (listed-price difference)</span>
          <strong className="tabular-nums">₹{breakdown.retailMarkupAmount.toFixed(2)}</strong>
        </div>
        <div>
          <span>Exact-salt generic listed cost</span>
          <strong className="tabular-nums">₹{breakdown.generic.toFixed(2)}</strong>
        </div>
        <div className="storefront-salt-cost-track" role="img" aria-label="Brand and generic listed cost proportions">
          <span className="is-brand" style={{ width: `${breakdown.brandedShare}%` }} />
          <span className="is-generic" style={{ width: `${breakdown.genericShare}%` }} />
        </div>
      </div>
      {!comparison.demoOnly && <span className="storefront-category-product-best">🏆 Lowest returned local exact-salt listing</span>}
      <div
        className="storefront-salt-savings-track"
        role="img"
        aria-label={`Listed price comparison: current listing ₹${comparison.sourcePrice.toFixed(2)}, other listing ₹${comparison.alternativePrice.toFixed(2)}`}
      />
      <small>
        Same listed generic, strength, form, and route only. Prices and stock can change; this is not a substitution recommendation. Confirm the exact product with a pharmacist.
      </small>
    </aside>
  )
}
