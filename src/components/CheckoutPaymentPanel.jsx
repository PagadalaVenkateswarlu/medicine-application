import PaymentBrandBar from './PaymentBrandBar'
import HealthcareIllustration from './HealthcareIllustrations'

function PaymentStatus({ children, tone = 'unavailable' }) {
  return <span className={`checkout-payment-status is-${tone}`}>{children}</span>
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

      <div className="checkout-payment-layout">
        <div className="checkout-payment-left">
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
        </div>

        <div className="checkout-payment-right">
          <HealthcareIllustration kind="payment" className="checkout-payment-art" />
          <h3>Choose a payment preference</h3>
          <PaymentBrandBar />
          <p className="checkout-payment-disclaimer">Razorpay Route split-pay is not enabled for customer requests. This preference is not sent to the pharmacy or a payment provider.</p>
          {hasCart && <a className="storefront-button checkout-request-cta" href="#customer-cart">Continue to pharmacy request</a>}
        </div>
      </div>

      <div className="checkout-tracking-status">
        <strong>Order &amp; shipment tracking</strong>
        <PaymentStatus>Customer tracking is not connected</PaymentStatus>
        <p>These are pharmacy requests, not platform-managed deliveries. Contact the pharmacy for status updates.</p>
      </div>

      <p className="checkout-payment-disclaimer">
        Submitting a request does not place an order, reserve stock, schedule delivery, or collect payment.
        Confirm the final bill and payment arrangements directly with the pharmacy.
      </p>
    </section>
  )
}
