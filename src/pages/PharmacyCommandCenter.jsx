import { useMemo, useState } from 'react'
import { Search, ShoppingCart } from 'lucide-react'
import ModernSubTabs from '../components/ui/ModernSubTabs'
import { EmptyStatePanel, KpiStatCard, StatusBadge, SlideOverDrawer } from '../components/ui/DashboardPrimitives'
import { apiRequest } from '../lib/api'
import './PharmacyCommandCenter.css'

function daysUntilExpiry(value) {
  if (!value) return null
  const text = String(value).trim()
  let date = null
  if (/^\d{2}\/\d{4}$/.test(text)) {
    const [month, year] = text.split('/').map(Number)
    date = new Date(year, month, 0)
  } else if (/^\d{4}-\d{2}-\d{2}/.test(text)) {
    date = new Date(`${text.slice(0, 10)}T23:59:59`)
  } else {
    date = new Date(text)
  }
  if (Number.isNaN(date?.getTime())) return null
  return Math.ceil((date.getTime() - Date.now()) / 86_400_000)
}

function getBillItems(order) {
  if (order.sourcing_medicine_name) {
    return [{
      name: order.sourcing_medicine_name,
      quantity: order.sourcing_quantity || 1,
      unit_price: '',
    }]
  }
  return (order.items || []).map((item) => ({
    name: item.name,
    quantity: item.quantity,
    unit_price: item.unit_price ?? item.price ?? '',
  }))
}

export default function PharmacyCommandCenter({
  medicines = [],
  orders = [],
  onCounterSale,
  onNavigate,
  canManagePharmacistActions = true,
  isDemoMode = false,
}) {
  const [activeTab, setActiveTab] = useState('orders')
  const [query, setQuery] = useState('')
  const [selectedOrder, setSelectedOrder] = useState(null)
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState('')
  const [actionStatus, setActionStatus] = useState('')
  const [orderOverrides, setOrderOverrides] = useState({})
  const [billLinePrices, setBillLinePrices] = useState([])
  const [billFields, setBillFields] = useState({
    deliveryFee: '0',
    taxAmount: '0',
    paymentDetails: '',
  })

  const nearExpiry = useMemo(() => medicines.filter((medicine) => {
    const days = daysUntilExpiry(medicine.batch_expiry_date || medicine.expiry)
    return days !== null && days >= 0 && days < 90
  }), [medicines])
  const outOfStock = useMemo(() => medicines.filter((medicine) => Number(medicine.stock || 0) <= 0), [medicines])
  const h1Flags = useMemo(() => medicines.filter((medicine) =>
    medicine.prescription_required || medicine.schedule === 'H1' || medicine.schedule === 'X'), [medicines])
  const effectiveOrders = useMemo(() => orders.map((order) => ({
    ...order,
    ...orderOverrides[order.id],
  })), [orders, orderOverrides])
  const pendingOrders = useMemo(() => effectiveOrders.filter((order) =>
    ['requested', 'reviewing', 'pending', 'pending_check', 'flagged_pharmacist_review'].includes(String(order.status || '').toLowerCase())), [effectiveOrders])

  const normalizedQuery = query.trim().toLowerCase()
  const visibleOrders = pendingOrders.filter((order) => {
    if (!normalizedQuery) return true
    return [order.id, order.customer, order.customer_name, order.items, order.status]
      .filter((value) => value != null)
      .some((value) => String(value).toLowerCase().includes(normalizedQuery))
  })
  const visibleStock = medicines
    .filter((medicine) => {
      if (!normalizedQuery) return true
      return [medicine.name, medicine.generic, medicine.batch_number, medicine.category]
        .filter((value) => value != null)
        .some((value) => String(value).toLowerCase().includes(normalizedQuery))
    })
    .slice()
    .sort((left, right) => {
      const leftDays = daysUntilExpiry(left.batch_expiry_date || left.expiry)
      const rightDays = daysUntilExpiry(right.batch_expiry_date || right.expiry)
      return (leftDays ?? Number.MAX_SAFE_INTEGER) - (rightDays ?? Number.MAX_SAFE_INTEGER)
    })

  async function updateOrder(status) {
    if (!selectedOrder?.id) return
    setBusy(true)
    setActionError('')
    setActionStatus('')
    try {
      const orderPath = `/api/orders/${encodeURIComponent(selectedOrder.id)}`
      let updatedOrder
      if (status === 'confirmed') {
        const items = getBillItems(selectedOrder)
        const billLines = items.map((item, index) => ({
          name: item.name,
          quantity: item.quantity,
          unit_price: billLinePrices[index],
        }))
        if (!billLines.length || billLines.some((line) => {
          const unitPrice = Number(line.unit_price)
          return !Number.isFinite(unitPrice) || unitPrice <= 0
        })) {
          throw new Error('Enter a final unit price greater than zero for every requested item.')
        }
        if (!billFields.paymentDetails.trim()) {
          throw new Error('Add payment instructions before issuing the bill.')
        }

        if (String(selectedOrder.status).toLowerCase() === 'requested') {
          const reviewingOrder = await apiRequest(orderPath, {
            method: 'PATCH',
            body: { status: 'reviewing' },
          })
          setOrderOverrides((current) => ({
            ...current,
            [selectedOrder.id]: { ...selectedOrder, ...reviewingOrder, status: 'reviewing' },
          }))
          setSelectedOrder((current) => current
            ? { ...current, ...reviewingOrder, status: 'reviewing' }
            : current)
        }

        updatedOrder = await apiRequest(orderPath, {
          method: 'PATCH',
          body: {
            status,
            pharmacist_review_completed: true,
            bill_lines: billLines,
            delivery_fee: billFields.deliveryFee,
            tax_amount: billFields.taxAmount,
            payment_details: billFields.paymentDetails,
          },
        })
      } else {
        updatedOrder = await apiRequest(orderPath, {
          method: 'PATCH',
          body: { status },
        })
      }

      setOrderOverrides((current) => ({
        ...current,
        [selectedOrder.id]: { ...selectedOrder, ...updatedOrder, status },
      }))
      setActionStatus(`Request #${selectedOrder.id} updated to ${status}.`)
      setSelectedOrder(null)
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : 'The order action could not be completed.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="pharmacy-command-center">
      <header className="pharmacy-command-heading">
        <div>
          <span className="pharmacy-command-eyebrow">PHARMACY COMMAND CENTER</span>
          <h1>Counter operations.</h1>
          <p>Review requests, expiry risk, stock exceptions, and compliance flags from one workspace.</p>
        </div>
        {isDemoMode && <StatusBadge status="demo">Synthetic demo</StatusBadge>}
      </header>

      <section className="pharmacy-kpi-grid" aria-label="Store operational metrics">
        <KpiStatCard label="Pending customer requests" value={pendingOrders.length} delta={pendingOrders.length ? 'Review' : 'Clear'} deltaTone={pendingOrders.length ? 'caution' : 'safe'} caption="Not yet confirmed" onClick={() => setActiveTab('orders')} />
        <KpiStatCard label="Near-expiry stock" value={nearExpiry.length} delta="< 90 days" deltaTone={nearExpiry.length ? 'caution' : 'safe'} caption="FEFO review required" onClick={() => setActiveTab('stock')} />
        <KpiStatCard label="Out of stock SKUs" value={outOfStock.length} delta="Action" deltaTone={outOfStock.length ? 'danger' : 'safe'} caption="Unavailable now" onClick={() => setActiveTab('stock')} />
        <KpiStatCard label="H1 / compliance flags" value={h1Flags.length} delta="Review" deltaTone={h1Flags.length ? 'caution' : 'safe'} caption="Pharmacist-controlled" onClick={() => setActiveTab('orders')} />
      </section>

      <section className="pharmacy-command-toolbar" aria-label="Command center tools">
        <ModernSubTabs
          label="Store command center views"
          value={activeTab}
          onChange={setActiveTab}
          tabs={[
            { id: 'orders', label: 'Order & Rx Inbox', count: pendingOrders.length },
            { id: 'stock', label: 'FEFO & Stock Alerts', count: nearExpiry.length + outOfStock.length },
          ]}
        />
        <label className="pharmacy-command-search">
          <Search size={16} aria-hidden="true" />
          <span className="sr-only">Search command center</span>
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={activeTab === 'orders' ? 'Search requests' : 'Search medicines or batches'}
          />
        </label>
        <button type="button" className="primary-button pharmacy-counter-sale" onClick={onCounterSale}>
          <ShoppingCart size={16} /> Counter Sale (OTC)
        </button>
      </section>
      {actionStatus && <p className="pharmacy-action-status" role="status">{actionStatus}</p>}

      {activeTab === 'orders' ? (
        visibleOrders.length ? (
          <div className="pharmacy-order-table table-scroll">
            <table className="data-table">
              <thead>
                <tr><th>Request</th><th>Customer</th><th>Items</th><th>Safety</th><th>Status</th><th></th></tr>
              </thead>
              <tbody>
                {visibleOrders.map((order) => (
                  <tr key={order.id}>
                    <td><strong>#{order.id}</strong></td>
                    <td>{order.customer_name || order.customer || 'Contact pending'}</td>
                    <td>{order.sourcing_medicine_name || (order.items || []).map((item) => `${item.quantity} × ${item.name}`).join(', ') || 'No items recorded'}</td>
                    <td><StatusBadge status={order.clinical_guardrail_status ? 'review' : 'safe'}>{order.clinical_guardrail_status || 'Routine review'}</StatusBadge></td>
                    <td><StatusBadge status={String(order.status).includes('review') ? 'review' : 'neutral'}>{order.status || 'Requested'}</StatusBadge></td>
                    <td><button type="button" className="text-button" onClick={() => {
                      setActionError('')
                      setActionStatus('')
                      setBillLinePrices(getBillItems(order).map((item) => String(item.unit_price)))
                      setBillFields({ deliveryFee: '0', taxAmount: '0', paymentDetails: '' })
                      setSelectedOrder(order)
                    }}>Inspect</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyStatePanel
            title="No pending requests"
            description="Customer requests appear here after a pharmacy is selected and a request is submitted."
            actionLabel="View online inbox"
            onAction={() => onNavigate?.('Online orders')}
          />
        )
      ) : (
        visibleStock.length ? (
          <div className="pharmacy-stock-table table-scroll">
            <table className="data-table">
              <thead>
                <tr><th>Medicine</th><th>Stock</th><th>Batch</th><th>Expiry</th><th>FEFO state</th></tr>
              </thead>
              <tbody>
                {visibleStock.map((medicine) => {
                  const days = daysUntilExpiry(medicine.batch_expiry_date || medicine.expiry)
                  const status = Number(medicine.stock || 0) <= 0
                    ? 'emergency'
                    : days !== null && days < 90
                      ? 'review'
                      : 'safe'
                  return (
                    <tr key={medicine.id}>
                      <td><strong>{medicine.name}</strong><small>{medicine.generic || medicine.category}</small></td>
                      <td className="tabular-clinical">{medicine.stock ?? 0}</td>
                      <td className="tabular-clinical">{medicine.batch_number || 'Not recorded'}</td>
                      <td className="tabular-clinical">{medicine.batch_expiry_date || medicine.expiry || 'Not recorded'}</td>
                      <td><StatusBadge status={status}>{status === 'emergency' ? 'Out of stock' : status === 'review' ? 'Near expiry' : 'In stock'}</StatusBadge></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyStatePanel
            title="No stock matches"
            description="Adjust the search or add inventory to populate FEFO stock alerts."
            actionLabel="Open inventory"
            onAction={() => onNavigate?.('Inventory')}
          />
        )
      )}

      {selectedOrder && (
        <SlideOverDrawer
          open={Boolean(selectedOrder)}
          onOpenChange={(open) => { if (!open) setSelectedOrder(null) }}
          title={`Inspect request #${selectedOrder.id}`}
          description="Customer details, prescription status, and safety review"
          footer={canManagePharmacistActions ? (
            <>
              <button type="button" className="secondary-button" disabled={busy} onClick={() => updateOrder('declined')}>Decline request</button>
              <button type="button" className="primary-button" disabled={busy} onClick={() => updateOrder('confirmed')}>
                {busy ? 'Saving…' : isDemoMode ? 'Simulate review & issue mock bill' : 'Pharmacist approve & prepare bill'}
              </button>
            </>
          ) : <StatusBadge status="review">Owner approval required</StatusBadge>}
        >
          <dl className="pharmacy-inspection-details">
            <div><dt>Customer</dt><dd>{selectedOrder.customer_name || selectedOrder.customer || 'Not provided'}</dd></div>
            <div><dt>Phone</dt><dd>{selectedOrder.customer_phone || 'Not provided'}</dd></div>
            <div><dt>Requested items</dt><dd>{selectedOrder.sourcing_medicine_name || (selectedOrder.items || []).map((item) => `${item.quantity} × ${item.name}`).join(', ') || 'No items recorded'}</dd></div>
            <div><dt>Prescription status</dt><dd><StatusBadge status={selectedOrder.prescription_status ? 'review' : 'neutral'}>{selectedOrder.prescription_status || 'No prescription status recorded'}</StatusBadge></dd></div>
            <div><dt>Safety flags</dt><dd>{selectedOrder.clinical_guardrail_status || 'No deterministic flag recorded'}</dd></div>
          </dl>
          {canManagePharmacistActions && (
            <fieldset className="pharmacy-bill-fields">
              <legend>Manual bill preparation</legend>
              {getBillItems(selectedOrder).map((item, index) => (
                <label key={`${item.name}-${index}`}>
                  Final unit price · {item.name}
                  <input
                    className="tabular-clinical"
                    type="number"
                    min="0.01"
                    step="0.01"
                    inputMode="decimal"
                    value={billLinePrices[index] ?? ''}
                    onChange={(event) => setBillLinePrices((current) => {
                      const next = [...current]
                      next[index] = event.target.value
                      return next
                    })}
                  />
                </label>
              ))}
              <label>Delivery fee<input className="tabular-clinical" inputMode="decimal" value={billFields.deliveryFee} onChange={(event) => setBillFields((current) => ({ ...current, deliveryFee: event.target.value }))} /></label>
              <label>Tax amount<input className="tabular-clinical" inputMode="decimal" value={billFields.taxAmount} onChange={(event) => setBillFields((current) => ({ ...current, taxAmount: event.target.value }))} /></label>
              <label>Payment instructions<textarea rows={3} value={billFields.paymentDetails} onChange={(event) => setBillFields((current) => ({ ...current, paymentDetails: event.target.value }))} placeholder="Manual payment instructions for the pharmacy bill" /></label>
            </fieldset>
          )}
          {actionError && <p className="pharmacy-action-error" role="alert">{actionError}</p>}
          {isDemoMode && <p className="pharmacy-demo-note">Synthetic demo actions do not change inventory or a live order.</p>}
        </SlideOverDrawer>
      )}
    </main>
  )
}
