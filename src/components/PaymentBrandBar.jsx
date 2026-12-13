import { useId, useState } from 'react'
import { Building2, CreditCard, QrCode, Store, WalletCards } from 'lucide-react'

const paymentMethods = [
  { id: 'upi', label: 'UPI', Icon: WalletCards },
  { id: 'gpay', label: 'Google Pay', logo: 'google-pay.svg' },
  { id: 'phonepe', label: 'PhonePe', logo: 'phonepe.svg' },
  { id: 'paytm', label: 'Paytm', logo: 'paytm.svg' },
  { id: 'bhim', label: 'BHIM QR', Icon: QrCode },
  { id: 'visa', label: 'Visa', logo: 'visa.svg' },
  { id: 'mastercard', label: 'Mastercard', logo: 'mastercard.svg' },
  { id: 'rupay', label: 'RuPay', Icon: CreditCard },
  { id: 'netbanking', label: 'NetBanking', Icon: Building2 },
  { id: 'pharmacy', label: 'Pay at pharmacy', Icon: Store },
]

function BrandMark({ method }) {
  const Icon = method.Icon
  return (
    <span className={`payment-brand-icon payment-brand-icon-${method.id}`} aria-hidden="true">
      {method.logo
        ? <img src={`/images/brand-icons/${method.logo}`} alt="" />
        : <Icon size={22} strokeWidth={1.8} />}
    </span>
  )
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
