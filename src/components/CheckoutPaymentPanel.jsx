import { CreditCard, Store, WalletCards } from 'lucide-react'

function PaymentStatus({ children, tone = 'unavailable' }) {
  return <span className={`checkout-payment-status is-${tone}`}>{children}</span>
}

function PaymentMethod({ Icon, title, description, status, tone }) {
  return (
    <article className="checkout-payment-method">
      <Icon aria-hidden="true" size={20} />
      <div>
        <h3>{title}</h3>
        <p>{description}</p>
        <PaymentStatus tone={tone}>{status}</PaymentStatus>
      </div>
    </article>
  )
}

export default function CheckoutPaymentPanel({ items = [], subtotal = 0, order = null, hasCart = false }) {
  const bill = order?.bill
  const billItems = bill?.items || items
  const displayedSubtotal = bill?.subtotal ?? subtotal
  const clinicalStatus = order?.clinical_guardrail_status
  const awaitingPharmacist = ['PENDING_CHECK', 'FLAGGED_PHARMACIST_REVIEW'].includes(clinicalStatus)

  return (
    <section className="checkout-payment-panel" aria-labelledby="checkout-payment-title">
      <div className="checkout-payment-heading">
        <div>
          <p className="storefront-eyebrow">ORDERS, BILLS &amp; PAYMENT STATUS</p>
          <h2 id="checkout-payment-title">Payment options</h2>
        </div>
        {awaitingPharmacist && (
          <PaymentStatus tone="review">Awaiting Pharmacist Verification</PaymentStatus>
        )}
      </div>

      <div className="checkout-payment-methods" aria-label="Payment method availability">
        <PaymentMethod
          Icon={WalletCards}
          title="UPI instant pay"
          description="GPay, PhonePe, Paytm and BHIM QR"
          status="Online checkout not connected"
        />
        <PaymentMethod
          Icon={CreditCard}
          title="Cards & netbanking"
          description="Razorpay Route split-pay"
          status="Not enabled for customer orders"
        />
        <PaymentMethod
          Icon={Store}
          title="Pay directly with the pharmacy"
          description="Ask the pharmacy about payment after it confirms your request. Cash on delivery is not arranged here."
          status="Confirm with the pharmacy"
          tone="confirm"
        />
      </div>

      <div className="checkout-tracking-status">
        <strong>Order &amp; shipment tracking</strong>
        <PaymentStatus>Customer tracking is not connected</PaymentStatus>
        <p>These are pharmacy requests, not platform-managed deliveries. Contact the pharmacy for status updates.</p>
      </div>

      <div className="checkout-itemized-summary">
        <h3>Itemized bill</h3>
        {billItems.length > 0 && (
          <ul>
            {billItems.map((item, index) => (
              <li key={`${item.name}-${index}`}>
                <span>{item.quantity} × {item.name}</span>
                <strong>₹{Number(item.amount ?? Number(item.unit_price || 0) * Number(item.quantity || 0)).toFixed(2)}</strong>
              </li>
            ))}
          </ul>
        )}
        {billItems.length === 0 && <p>No items are in the current request.</p>}
        <dl>
          <div><dt>Medicine subtotal</dt><dd>₹{Number(displayedSubtotal || 0).toFixed(2)}</dd></div>
          <div>
            <dt>Generic savings</dt>
            <dd>{Number.isFinite(Number(bill?.generic_savings)) ? `₹${Number(bill.generic_savings).toFixed(2)}` : 'Not calculated'}</dd>
          </div>
          <div>
            <dt>Delivery / platform fee</dt>
            <dd>{bill ? `₹${Number(bill.delivery_fee || 0).toFixed(2)}` : 'Not quoted'}</dd>
          </div>
          {bill && <div className="checkout-payment-total"><dt>Pharmacy bill total</dt><dd>₹{Number(bill.total || 0).toFixed(2)}</dd></div>}
          {order && <div><dt>Payment status</dt><dd>{order.payment_status || 'No payment processed by this platform'}</dd></div>}
        </dl>
      </div>

      <div className="checkout-safety-summary">
        <strong>Clinical safety summary</strong>
        <p>
          {awaitingPharmacist
            ? 'A pharmacist must review this request before the pharmacy can confirm it.'
            : hasCart
              ? 'Review the safety checks before submitting. They do not replace pharmacist verification.'
              : 'No active request is being reviewed. Pharmacist confirmation is required for prescription items.'}
        </p>
        {hasCart && <a href="#pre-checkout-clinical-safety">View Clinical Safety Shield</a>}
      </div>

      <p className="checkout-payment-disclaimer">
        Submitting a request does not place an order, reserve stock, schedule delivery, or collect payment.
        Confirm the final bill and payment arrangements directly with the pharmacy.
      </p>
    </section>
  )
}
