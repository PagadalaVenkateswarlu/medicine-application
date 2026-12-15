import { useId, useState } from 'react'
import { Building2, CreditCard, Landmark, Store } from 'lucide-react'
import './PaymentMethodTiles.css'

const paymentMethods = [
  { id: 'upi', label: 'UPI Instant', Icon: Landmark, note: 'Discuss with the pharmacy' },
  { id: 'cards', label: 'Cards & NetBanking', Icon: CreditCard, note: 'No credentials collected' },
  { id: 'counter', label: 'Pay at Pharmacy Counter', Icon: Store, note: 'Confirm directly at the store' },
  { id: 'insurance', label: 'Insurance / TPA Pre-Check', Icon: Building2, note: 'Pre-check only; no claim is approved' },
]

export default function PaymentMethodTiles({ mode = 'checkout', liveGatewayEnabled = false }) {
  const groupId = useId()
  const [selectedMethod, setSelectedMethod] = useState('')
  const selectable = mode === 'checkout'

  return (
    <section className={`payment-method-tiles${selectable ? ' is-selectable' : ' is-footer'}`} aria-label="Payment method preferences">
      {mode === 'footer' && <h2>Payment Method Preferences</h2>}
      <p className="payment-method-caption">
        {!liveGatewayEnabled && <span className="payment-bill-first-badge">Bill First</span>}
        {liveGatewayEnabled
          ? 'Live payment capture is enabled. Final provider status is verified by the server.'
          : 'Live payment capture is gated. No money is collected on this platform.'}
      </p>
      <div className="payment-method-grid">
        {paymentMethods.map(({ id, label, Icon, note }) => {
          const tileContent = (
            <>
              <span className="payment-method-icon" aria-hidden="true"><Icon size={22} strokeWidth={1.75} /></span>
              <span className="payment-method-copy"><strong>{label}</strong><small>{note}</small></span>
            </>
          )
          return selectable ? (
            <label className={`payment-method-tile${selectedMethod === id ? ' is-selected' : ''}`} key={id}>
              <input
                type="radio"
                name={`payment-method-${groupId}`}
                value={id}
                checked={selectedMethod === id}
                onChange={() => setSelectedMethod(id)}
              />
              {tileContent}
            </label>
          ) : (
            <article className="payment-method-tile" key={id}>{tileContent}</article>
          )
        })}
      </div>
      <p className="payment-method-disclaimer">
        No payment credentials are collected. Confirm the final bill and payment arrangements directly with the pharmacy.
      </p>
    </section>
  )
}
