import { useId, useState } from 'react'
import { Building2, Store } from 'lucide-react'

const paymentMethods = [
  { id: 'upi', label: 'UPI', mark: 'UPI' },
  { id: 'gpay', label: 'Google Pay', mark: 'G' },
  { id: 'phonepe', label: 'PhonePe', mark: 'पे' },
  { id: 'paytm', label: 'Paytm', mark: 'paytm' },
  { id: 'bhim', label: 'BHIM QR', mark: 'BHIM' },
  { id: 'visa', label: 'Visa', mark: 'VISA' },
  { id: 'mastercard', label: 'Mastercard', mark: 'MC' },
  { id: 'rupay', label: 'RuPay', mark: 'RuPay' },
  { id: 'netbanking', label: 'NetBanking', mark: 'Bank' },
  { id: 'pharmacy', label: 'Pay at pharmacy', mark: 'Store' },
]

function BrandMark({ method }) {
  if (method.id === 'netbanking') return <Building2 aria-hidden="true" size={20} />
  if (method.id === 'pharmacy') return <Store aria-hidden="true" size={20} />
  if (method.id === 'mastercard') {
    return <svg className="payment-brand-mark payment-brand-mark-mastercard" viewBox="0 0 64 40" aria-hidden="true">
      <circle cx="27" cy="20" r="13" fill="#EB001B" />
      <circle cx="37" cy="20" r="13" fill="#F79E1B" fillOpacity=".9" />
    </svg>
  }
  return <svg className={`payment-brand-mark payment-brand-mark-${method.id}`} viewBox="0 0 64 40" aria-hidden="true">
    <rect x="1" y="1" width="62" height="38" rx="8" fill="currentColor" fillOpacity=".1" />
    <text x="32" y="25" fill="currentColor" textAnchor="middle">{method.mark}</text>
  </svg>
}

export default function PaymentBrandBar({ mode = 'checkout' }) {
  const groupId = useId()
  const [selectedMethod, setSelectedMethod] = useState('')
  const selectable = mode === 'checkout'

  return (
    <section className={`payment-brand-bar${selectable ? ' is-selectable' : ' is-footer'}`} aria-label="Supported payment methods">
      {mode === 'footer' && <h2>Supported Payment Methods &amp; DPDP Security</h2>}
      {mode === 'footer' && <p className="payment-brand-caption">Merchant activation required for all online payment options; online checkout is not active.</p>}
      {selectable && <p className="payment-brand-caption">Choose a preference to discuss with the pharmacy. This does not start or submit a payment.</p>}
      <div className="payment-brand-options">
        {paymentMethods.map((method) => {
          const optionContents = <>
            <BrandMark method={method} />
            <span className="payment-brand-copy">
              <strong>{method.label}</strong>
              <small>{method.id === 'pharmacy' ? 'Confirm directly; cash on delivery is not arranged here' : 'Merchant activation required'}</small>
            </span>
          </>
          return selectable
            ? <label className={`payment-brand-option${selectedMethod === method.id ? ' is-selected' : ''}`} key={method.id}>
              <input
                type="radio"
                name={`payment-method-${groupId}`}
                value={method.id}
                checked={selectedMethod === method.id}
                onChange={() => setSelectedMethod(method.id)}
              />
              {optionContents}
            </label>
            : <article className="payment-brand-option" key={method.id}>{optionContents}</article>
        })}
      </div>
      <p className="payment-brand-disclaimer">
        No payment credentials are collected. Review our <a href="/compliance.html#privacy">DPDP Act 2023 privacy information</a>; this is not a compliance certification.
      </p>
    </section>
  )
}
