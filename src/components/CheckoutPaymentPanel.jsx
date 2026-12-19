import ExactSaltSavingsBar from './ExactSaltSavingsBar'
import PaymentMethodTiles from './PaymentMethodTiles'
import HealthcareIllustration from './HealthcareIllustrations'
import { QRCodeSVG } from 'qrcode.react'

function PaymentStatus({ children, tone = 'unavailable' }) {
  return <span className={`checkout-payment-status is-${tone}`}>{children}</span>
}

export function getDeliveryWindows() {
  const firstStart = new Date()
  firstStart.setMinutes(0, 0, 0)
  firstStart.setHours(firstStart.getHours() + 1)
  if (firstStart.getHours() % 2 !== 0) firstStart.setHours(firstStart.getHours() + 1)
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'device time'
  return Array.from({ length: 6 }, (_, index) => {
    const start = new Date(firstStart.getTime() + index * 2 * 60 * 60 * 1000)
    const end = new Date(start.getTime() + 2 * 60 * 60 * 1000)
    const date = start.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
    const startTime = start.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false })
    const endTime = end.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false })
    return `${date} · ${startTime}–${endTime} (${timeZone})`
  })
}

export default function CheckoutPaymentPanel({
  items = [],
  subtotal = 0,
  order = null,
  hasCart = false,
  previewStoreName = '',
  localMockDelivery = false,
  comparisonCatalog = [],
  fulfillmentPreference = 'home_delivery',
  onFulfillmentPreferenceChange = () => {},
  requestedDeliveryWindow = '',
  onRequestedDeliveryWindowChange = () => {},
  request90DayPack = false,
  onRequest90DayPackChange = () => {},
  requestRefillReminder = false,
  onRequestRefillReminderChange = () => {},
  coldChainHandlingAcknowledged = false,
  onColdChainHandlingAcknowledgedChange = () => {},
}) {
  const bill = order?.bill
  const billItems = bill?.items || items
  const displayedSubtotal = bill?.subtotal ?? subtotal
  const isPreview = Boolean(previewStoreName)
  const clinicalStatus = order?.clinical_guardrail_status
  const awaitingPharmacist = ['PENDING_CHECK', 'FLAGGED_PHARMACIST_REVIEW'].includes(clinicalStatus)
  const deliveryWindows = getDeliveryWindows()
  const selectedDeliveryWindow = requestedDeliveryWindow || deliveryWindows[0] || ''
  const hasColdChainItem = !isPreview && items.some((item) => item.storage_type === 'COLD_CHAIN')
  const counterPickup = Boolean(order && (order.fulfillment_preference === 'store_pickup'
    || fulfillmentPreference === 'store_pickup'))
  const counterToken = counterPickup && order
    ? `MVD-${String(order.id).replace(/[^a-z0-9]/gi, '').toUpperCase()}-${String(order.store_id || 'STORE').replace(/[^a-z0-9]/gi, '').slice(-6).toUpperCase()}`
    : ''
  const hasDiscount = billItems.some((item) => Number(item.discount || item.discount_percent || 0) > 0)
  const estimatedHealthCredits = !hasDiscount && counterPickup && displayedSubtotal > 0
    ? Math.max(0, Number(displayedSubtotal) * 0.01)
    : 0

  return (
    <section className="checkout-payment-panel" aria-labelledby="checkout-payment-title">
      <div className="checkout-payment-heading">
        <div>
          <p className="storefront-eyebrow">ORDERS, BILLS &amp; PAYMENT STATUS</p>
          <h2 id="checkout-payment-title">Payment options</h2>
          {isPreview && <p className="checkout-payment-preview-copy">Mock preview for {previewStoreName}. This sample is not orderable; no request or payment will be created.</p>}
        </div>
        {isPreview
          ? <PaymentStatus>MOCK PREVIEW · NOT ORDERABLE</PaymentStatus>
          : awaitingPharmacist && (
          <PaymentStatus tone="review">Awaiting Pharmacist Verification</PaymentStatus>
          )}
      </div>

      <div className="checkout-payment-layout">
        <div className="checkout-payment-left">
          <div className="checkout-itemized-summary">
            <h3>{isPreview ? 'Sample item estimate' : 'Itemized bill'}</h3>
            {billItems.length > 0 && (
              <ul>
                {billItems.map((item, index) => (
                  <li key={`${item.name}-${index}`}>
                    <div className="checkout-item-copy">
                      <span>{item.quantity} × {item.name}</span>
                      {item.storage_type === 'COLD_CHAIN' && <PaymentStatus tone="review">Insulated cold-chain pack required</PaymentStatus>}
                    </div>
                    <strong className="tabular-nums">₹{Number(item.amount ?? Number(item.unit_price || 0) * Number(item.quantity || 0)).toFixed(2)}</strong>
                    <ExactSaltSavingsBar medicine={item} stores={comparisonCatalog} />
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
                <dd className="tabular-nums">{bill
                  ? `₹${Number(bill.delivery_fee || 0).toFixed(2)}`
                  : hasCart && fulfillmentPreference === 'store_pickup' ? '₹0 platform pickup fee' : 'Not quoted'}</dd>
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
                : isPreview
                  ? 'This sample checkout is for interface preview only. It cannot be submitted as a pharmacy request.'
                : hasCart
                  ? 'Review the safety checks before submitting. They do not replace pharmacist verification.'
                  : 'No active request is being reviewed. Pharmacist confirmation is required for prescription items.'}
            </p>
            {hasCart && <a href="#pre-checkout-clinical-safety">View Clinical Safety Shield</a>}
          </div>
        </div>

        <div className="checkout-payment-right">
          {hasCart && !isPreview && (
            <section className="checkout-fulfillment" aria-label="Preferred fulfillment request">
              <div>
                <h3>Preferred fulfillment</h3>
                <p>This is a request preference only. The pharmacy must confirm availability, fees, and timing; no delivery or pickup is booked.</p>
              </div>
              <div className="checkout-fulfillment-toggle" role="group" aria-label="Choose a fulfillment preference">
                <button type="button" aria-pressed={fulfillmentPreference === 'home_delivery'} onClick={() => onFulfillmentPreferenceChange('home_delivery')}>Home delivery</button>
                <button type="button" aria-pressed={fulfillmentPreference === 'store_pickup'} onClick={() => onFulfillmentPreferenceChange('store_pickup')}>Store counter pickup</button>
              </div>
              {fulfillmentPreference === 'home_delivery'
                ? <label className="checkout-fulfillment-slot">Preferred 2-hour window
                  <select value={selectedDeliveryWindow} onChange={(event) => onRequestedDeliveryWindowChange(event.target.value)}>
                    {deliveryWindows.map((window) => <option key={window} value={window}>{window}</option>)}
                  </select>
                </label>
                : <div className="checkout-pickup-fee"><strong>15-minute counter pickup requested</strong><span>Platform pickup fee: <b className="tabular-nums">₹0</b></span><small>Preparation time and any pharmacy charges require confirmation.</small></div>}
              <label className="checkout-pack-toggle">
                <input type="checkbox" checked={request90DayPack} onChange={(event) => onRequest90DayPackChange(event.target.checked)} />
                <span><strong>Ask the pharmacy to review a 90-day chronic pack</strong><small>This does not change quantity or establish a clinically appropriate supply; the pharmacist must confirm the product and pack.</small></span>
              </label>
              {request90DayPack && <label className="checkout-pack-toggle">
                <input type="checkbox" checked={requestRefillReminder} onChange={(event) => onRequestRefillReminderChange(event.target.checked)} />
                <span><strong>Request a reminder 5 days before the confirmed refill date</strong><small>This preference is sent with the request; it is not a scheduled notification. Set the reminder after the pharmacy confirms the supply and start date.</small></span>
              </label>}
              {hasColdChainItem && <div className="checkout-cold-chain" role="note">
                <PaymentStatus tone="review">Insulated cold-chain pack required</PaymentStatus>
                <p>At least one listed item has a cold-chain storage requirement. The pharmacy must confirm suitable insulated packing and handling before accepting the request.</p>
                <label className="checkout-pack-toggle">
                  <input type="checkbox" checked={coldChainHandlingAcknowledged} onChange={(event) => onColdChainHandlingAcknowledgedChange(event.target.checked)} />
                  <span>I understand cold-chain handling must be confirmed by the pharmacy.</span>
                </label>
              </div>}
            </section>
          )}
          <HealthcareIllustration kind="payment" className="checkout-payment-art" />
          <h3>Choose a payment preference</h3>
          <PaymentMethodTiles />
          <p className="checkout-payment-disclaimer">Live split-pay is not enabled for customer requests. This preference is not sent to the pharmacy or a payment provider.</p>
          {hasCart && <a className="storefront-button checkout-request-cta" href="#customer-cart">Continue to pharmacy request</a>}
        </div>
      </div>

      {counterPickup && order && (
        <section className="checkout-counter-pass" aria-labelledby="checkout-counter-pass-title">
          <div>
            <p className="storefront-eyebrow">COUNTER PICKUP</p>
            <h3 id="checkout-counter-pass-title">Digital counter pass</h3>
            <strong className="tabular-nums">{counterToken}</strong>
            <p>Show this pass to the selected pharmacy counter only after the pharmacy confirms pickup readiness.</p>
          </div>
          <QRCodeSVG value={counterToken} size={112} title="Counter pickup token" />
        </section>
      )}
      {estimatedHealthCredits > 0 && (
        <p className="checkout-health-credits">Estimated Health Credits: ₹{estimatedHealthCredits.toFixed(2)} for eligible non-discounted OTC items. Loyalty balance: unavailable — rewards wallet is not connected.</p>
      )}

      <div className="checkout-tracking-status">
        <strong>Order &amp; shipment tracking</strong>
        <PaymentStatus>{localMockDelivery ? 'Live courier tracking unavailable' : 'Customer tracking is not connected'}</PaymentStatus>
        <p>{localMockDelivery
          ? 'Confirmed local demo requests show synthetic milestones in request details. No courier, live location, or real fulfillment is involved.'
          : 'These are pharmacy requests, not platform-managed deliveries. Contact the pharmacy for status updates.'}</p>
      </div>

      <p className="checkout-payment-disclaimer">
        Submitting a request does not place an order, reserve stock, schedule delivery, or collect payment.
        Confirm the final bill and payment arrangements directly with the pharmacy.
      </p>
    </section>
  )
}
