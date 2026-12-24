import { useEffect, useMemo, useState } from 'react'
import { Search, ShoppingCart } from 'lucide-react'
import ModernSubTabs from '../components/ui/ModernSubTabs'
import { EmptyStatePanel, KpiStatCard, StatusBadge, SlideOverDrawer } from '../components/ui/DashboardPrimitives'
import { apiRequest } from '../lib/api'
import StoreDemandForecast from '../components/StoreDemandForecast'
import StoreComplianceAudit from '../components/StoreComplianceAudit'
import './PharmacyCommandCenter.css'

const localDemoDataEnabled = import.meta.env.VITE_DEMO_BUILD === 'true'
  && import.meta.env.VITE_LOCAL_DEMO_DATA === 'true'
  && import.meta.env.VITE_DEV_AUTH_BYPASS === 'true'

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

function getSevenDaySales(sales, today) {
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(today)
    date.setDate(today.getDate() - (6 - index))
    const nextDate = new Date(date)
    nextDate.setDate(date.getDate() + 1)
    const amount = sales.reduce((sum, record) => {
      const timestamp = new Date(record.createdAt || record.date)
      return timestamp >= date && timestamp < nextDate
        ? sum + Number(record.amount || 0)
        : sum
    }, 0)
    return {
      date,
      amount,
      label: date.toLocaleDateString('en-IN', { weekday: 'short' }),
    }
  })
}

function getSevenDayExpiries(medicines, today) {
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(today)
    date.setDate(today.getDate() + index)
    return {
      day: index,
      label: date.toLocaleDateString('en-IN', { weekday: 'short' }),
      count: medicines.filter((medicine) => daysUntilExpiry(medicine.batch_expiry_date || medicine.expiry) === index).length,
    }
  })
}

export default function PharmacyCommandCenter({
  medicines = [],
  orders = [],
  sales = [],
  onCounterSale,
  onNavigate,
  canManagePharmacistActions = true,
  isDemoMode: requestedDemoMode = false,
}) {
  const isDemoMode = localDemoDataEnabled && requestedDemoMode
  const [today] = useState(() => {
    const date = new Date()
    date.setHours(0, 0, 0, 0)
    return date
  })
  const [activeTab, setActiveTab] = useState(() => {
    const tab = new URLSearchParams(window.location.search).get('tab')
    return ['pos', 'orders', 'inventory', 'compliance', 'analytics'].includes(tab) ? tab : 'orders'
  })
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
  const [readiness, setReadiness] = useState(null)
  const [readinessError, setReadinessError] = useState('')
  const [offlineQueueCount, setOfflineQueueCount] = useState(0)
  const [posMode, setPosMode] = useState('Strip')
  const [posMedicineId, setPosMedicineId] = useState('')
  const [posQuantity, setPosQuantity] = useState(1)
  const [prescriber, setPrescriber] = useState('')
  const [pickupToken, setPickupToken] = useState('')
  const [pickupVerification, setPickupVerification] = useState('')

  useEffect(() => {
    if (activeTab !== 'analytics') return
    let active = true
    apiRequest('/api/system/readiness')
      .then((result) => { if (active) setReadiness(result) })
      .catch((cause) => { if (active) setReadinessError(cause instanceof Error ? cause.message : 'System readiness is unavailable.') })
    return () => { active = false }
  }, [activeTab])

  useEffect(() => {
    if (!('indexedDB' in window)) return
    const open = indexedDB.open('medv-pos-offline', 1)
    open.onupgradeneeded = () => {
      if (!open.result.objectStoreNames.contains('sync_queue')) open.result.createObjectStore('sync_queue', { keyPath: 'id', autoIncrement: true })
    }
    open.onsuccess = () => {
      const db = open.result
      const request = db.transaction('sync_queue', 'readonly').objectStore('sync_queue').count()
      request.onsuccess = () => setOfflineQueueCount(request.result)
    }
  }, [])

  useEffect(() => {
    function handleShortcut(event) {
      if (event.key === 'F2') {
        event.preventDefault()
        selectCommandTab('pos')
      }
    }
    window.addEventListener('keydown', handleShortcut)
    return () => window.removeEventListener('keydown', handleShortcut)
  }, [])

  function selectCommandTab(tab) {
    setActiveTab(tab)
    const url = new URL(window.location.href)
    url.searchParams.set('tab', tab)
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`)
  }

  function saveOfflineSale() {
    if (!navigator.onLine && 'indexedDB' in window) {
      const open = indexedDB.open('medv-pos-offline', 1)
      open.onsuccess = () => {
        const db = open.result
        const transaction = db.transaction('sync_queue', 'readwrite')
        transaction.objectStore('sync_queue').add({ createdAt: new Date().toISOString(), type: 'counter-sale', status: 'pending' })
        transaction.oncomplete = () => setOfflineQueueCount((count) => count + 1)
      }
    }
    onCounterSale?.()
  }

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
  const salesByDay = useMemo(() => getSevenDaySales(sales, today), [sales, today])
  const maxDailySales = Math.max(1, ...salesByDay.map(({ amount }) => amount))
  const expiryByDay = useMemo(() => getSevenDayExpiries(medicines, today), [medicines, today])
  const maxDailyExpiries = Math.max(1, ...expiryByDay.map(({ count }) => count))
  const hasRecordedBatches = medicines.some((medicine) =>
    Boolean(medicine.batch_number && (medicine.batch_expiry_date || medicine.expiry)))
  const fulfillmentSteps = [
    { label: 'Request received', count: effectiveOrders.length },
    { label: 'Pharmacist review', count: effectiveOrders.filter((order) => String(order.status).toLowerCase() === 'reviewing').length },
    { label: 'Bill prepared', count: effectiveOrders.filter((order) => String(order.status).toLowerCase() === 'confirmed').length },
    { label: 'Completed', count: effectiveOrders.filter((order) => String(order.status).toLowerCase() === 'completed').length },
  ]

  // Action queue: what needs attention now, ordered by urgency, with a direct
  // jump to the matching tab. Purely derived from already-loaded data.
  const actionItems = useMemo(() => {
    const items = []
    if (pendingOrders.length) {
      items.push({ tone: 'caution', title: `${pendingOrders.length} customer request${pendingOrders.length === 1 ? '' : 's'} waiting`, detail: 'Review prescriptions and prepare bills.', action: 'Open orders', tab: 'orders' })
    }
    const expired = medicines.filter((medicine) => {
      const days = daysUntilExpiry(medicine.batch_expiry_date || medicine.expiry)
      return days !== null && days < 0
    })
    if (expired.length) {
      items.push({ tone: 'danger', title: `${expired.length} batch${expired.length === 1 ? '' : 'es'} already expired`, detail: 'Quarantine these batches and record disposal.', action: 'Open inventory', tab: 'inventory' })
    }
    if (nearExpiry.length) {
      items.push({ tone: 'caution', title: `${nearExpiry.length} batch${nearExpiry.length === 1 ? '' : 'es'} expiring within 90 days`, detail: 'Plan FEFO sales before they lapse.', action: 'Review FEFO', tab: 'inventory' })
    }
    if (outOfStock.length) {
      items.push({ tone: 'danger', title: `${outOfStock.length} item${outOfStock.length === 1 ? '' : 's'} out of stock`, detail: 'Raise a supplier order to avoid lost sales.', action: 'Open inventory', tab: 'inventory' })
    }
    if (h1Flags.length) {
      items.push({ tone: 'neutral', title: `${h1Flags.length} controlled item${h1Flags.length === 1 ? '' : 's'} need prescription checks`, detail: 'Confirm prescriber details before dispensing.', action: 'Open orders', tab: 'orders' })
    }
    return items
  }, [pendingOrders.length, medicines, nearExpiry.length, outOfStock.length, h1Flags.length])

  const todayTotal = salesByDay[salesByDay.length - 1]?.amount || 0
  const yesterdayTotal = salesByDay[salesByDay.length - 2]?.amount || 0
  const dayOverDay = yesterdayTotal > 0 ? Math.round(((todayTotal - yesterdayTotal) / yesterdayTotal) * 100) : null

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
  const selectedPosMedicine = medicines.find((medicine) => String(medicine.id) === String(posMedicineId))
  const posSubtotal = selectedPosMedicine
    ? Number(selectedPosMedicine.price || 0) * Math.max(0, Number(posQuantity) || 0)
    : 0
  const posGstRate = selectedPosMedicine ? Number(selectedPosMedicine.gst_slab ?? selectedPosMedicine.gstSlab ?? 0) : 0
  const posGst = [5, 12, 18].includes(posGstRate) ? posSubtotal * posGstRate / 100 : 0
  const posPrescriberRequired = Boolean(selectedPosMedicine && (
    ['H', 'H1', 'X'].includes(String(selectedPosMedicine.schedule || '').toUpperCase())
    || selectedPosMedicine.prescription_required
  ))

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
        <KpiStatCard label="Near-expiry stock" value={nearExpiry.length} delta="< 90 days" deltaTone={nearExpiry.length ? 'caution' : 'safe'} caption="FEFO review required" onClick={() => setActiveTab('inventory')} />
        <KpiStatCard label="Out of stock SKUs" value={outOfStock.length} delta="Action" deltaTone={outOfStock.length ? 'danger' : 'safe'} caption="Unavailable now" onClick={() => setActiveTab('inventory')} />
        <KpiStatCard label="H1 / compliance flags" value={h1Flags.length} delta="Review" deltaTone={h1Flags.length ? 'caution' : 'safe'} caption="Pharmacist-controlled" onClick={() => setActiveTab('orders')} />
      </section>

      <section className="pharmacy-today-strip" aria-label="Today at a glance">
        <div className="pharmacy-today-sales-card">
          <span className="pharmacy-command-eyebrow">TODAY'S COUNTER SALES</span>
          <strong className="tabular-nums">₹{todayTotal.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</strong>
          <small>
            {dayOverDay === null
              ? 'No previous-day sales recorded to compare.'
              : `vs yesterday: ${dayOverDay >= 0 ? '+' : ''}${dayOverDay}%`}
          </small>
        </div>
        <div className="pharmacy-action-center" aria-label="Needs attention now">
          <div className="pharmacy-action-center-heading">
            <strong>Needs attention now</strong>
            <span>{actionItems.length ? `${actionItems.length} item${actionItems.length === 1 ? '' : 's'}` : 'All clear'}</span>
          </div>
          {actionItems.length ? (
            <ul className="pharmacy-action-list">
              {actionItems.slice(0, 4).map((item) => (
                <li key={item.title} className={`is-${item.tone}`}>
                  <div><strong>{item.title}</strong><small>{item.detail}</small></div>
                  <button type="button" className="text-button" onClick={() => setActiveTab(item.tab)}>{item.action}</button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="pharmacy-action-empty">No urgent requests, expiry risks, or stock exceptions right now.</p>
          )}
        </div>
      </section>

      <section className="pharmacy-command-overview-grid">
        <section className="pharmacy-workflow-card" aria-labelledby="pharmacy-fulfillment-title">
          <div className="pharmacy-workflow-card-heading">
            <div><span className="pharmacy-command-eyebrow">CUSTOMER REQUESTS</span><h2 id="pharmacy-fulfillment-title">Order review steps</h2></div>
            <span className="pharmacy-workflow-note">Manual pharmacy workflow</span>
          </div>
          <ol className="pharmacy-fulfillment-stepper">
            {fulfillmentSteps.map((step, index) => (
              <li key={step.label} className={step.count ? 'has-activity' : ''}>
                <span className="pharmacy-step-number">{index + 1}</span>
                <span className="pharmacy-step-copy"><strong>{step.label}</strong><small>{step.count} recorded</small></span>
              </li>
            ))}
          </ol>
          <p className="pharmacy-workflow-note">This review view does not reserve stock, collect payment, book delivery, or confirm physical fulfillment.</p>
        </section>

        <section className="pharmacy-workflow-card" aria-labelledby="pharmacy-sales-chart-title">
          <div className="pharmacy-workflow-card-heading">
            <div><span className="pharmacy-command-eyebrow">RECORDED COUNTER SALES</span><h2 id="pharmacy-sales-chart-title">Last 7 days</h2></div>
            <strong className="pharmacy-chart-total tabular-nums">
              ₹{salesByDay.reduce((sum, day) => sum + day.amount, 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
            </strong>
          </div>
          <div className="pharmacy-sales-chart">
            <svg viewBox="0 0 700 160" role="img" aria-label="Recorded sales amount for each of the last seven days">
              <line x1="20" y1="136" x2="680" y2="136" />
              {salesByDay.map((day, index) => {
                const height = day.amount ? Math.max(3, (day.amount / maxDailySales) * 112) : 0
                const x = 36 + index * 104
                return <g key={day.date.toISOString()}>
                  <rect x={x} y={136 - height} width="44" height={height} rx="6" />
                  <text x={x + 22} y="154" textAnchor="middle">{day.label}</text>
                  {day.amount > 0 && <title>{`₹${day.amount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`}</title>}
                </g>
              })}
            </svg>
          </div>
          <div className="pharmacy-expiry-chart">
            <strong>Batch expiries in the next 7 days</strong>
            <svg viewBox="0 0 700 105" role="img" aria-label="Recorded batch expiries by day for the next seven days">
              <line x1="20" y1="80" x2="680" y2="80" />
              {expiryByDay.map((day) => {
                const height = day.count ? Math.max(3, (day.count / maxDailyExpiries) * 55) : 0
                const x = 36 + day.day * 104
                return <g key={day.day}>
                  <rect x={x} y={80 - height} width="44" height={height} rx="6" />
                  <text x={x + 22} y="99" textAnchor="middle">{day.label}</text>
                  {day.count > 0 && <title>{`${day.count} recorded expiry${day.count === 1 ? '' : 'ies'}`}</title>}
                </g>
              })}
            </svg>
          </div>
          <p className="pharmacy-workflow-note">Only saved POS sales are shown. No projected or sample revenue is included.</p>
        </section>
      </section>

      {!hasRecordedBatches && (
        <section className="pharmacy-go-live-card" aria-labelledby="pharmacy-go-live-title">
          <div>
            <span className="pharmacy-command-eyebrow">STORE SETUP</span>
            <h2 id="pharmacy-go-live-title">3 steps to get your store ready</h2>
            <p>No medicine currently has both a recorded batch number and expiry date. Confirm details against your records; setup information is self-reported and not independently verified.</p>
          </div>
          <ol className="pharmacy-go-live-steps">
            <li><span>1</span><div><strong>Confirm DL &amp; GSTIN</strong><small>Check your records in Compliance &amp; GST.</small></div><button type="button" className="secondary-button" onClick={() => onNavigate?.('Compliance')}>Review compliance</button></li>
            <li><span>2</span><div><strong>Pin your shop map</strong><small>Set public shop coordinates in your profile.</small></div><button type="button" className="secondary-button" onClick={() => onNavigate?.('Profile')}>Open profile</button></li>
            <li><span>3</span><div><strong>Add your first batches</strong><small>Enter stock, batch number, and expiry after verification.</small></div><button type="button" className="secondary-button" onClick={() => onNavigate?.('Inventory')}>Open inventory</button></li>
          </ol>
        </section>
      )}

      <section className="pharmacy-command-toolbar" aria-label="Command center tools">
        <ModernSubTabs
          label="Store command center views"
          value={activeTab}
          onChange={selectCommandTab}
          tabs={[
            { id: 'pos', label: 'Counter POS (F2)' },
            { id: 'orders', label: 'Live Orders', count: pendingOrders.length },
            { id: 'inventory', label: 'Batch & FEFO Inventory', count: nearExpiry.length + outOfStock.length },
            { id: 'compliance', label: 'Compliance & GST' },
            { id: 'analytics', label: 'Decision BI & System Health' },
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

      {activeTab === 'orders' && (
        <>
          <ol className="pharmacy-live-order-pipeline" aria-label="Live order pipeline">
            {['New Request', 'Pharmacist Check', 'GST Billed', 'Ready / Delivered'].map((label, index) => (
              <li key={label}><span>{index + 1}</span><strong>{label}</strong></li>
            ))}
          </ol>
          <div className="pharmacy-pickup-verification">
            <label>Click &amp; Pick counter token<input value={pickupToken} onChange={(event) => setPickupToken(event.target.value)} placeholder="MVD-..." /></label>
            <button type="button" className="secondary-button" onClick={() => setPickupVerification(pickupToken.trim() ? 'Token format captured for counter verification; pharmacy confirmation is still required.' : 'Enter a counter token.')}>Verify pickup pass</button>
            {pickupVerification && <p role="status">{pickupVerification}</p>}
          </div>
          {visibleOrders.length ? (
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
          )}
        </>
      )}
      {activeTab === 'inventory' && (
        <>
          <StoreDemandForecast />
          {visibleStock.length ? (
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
          )}
        </>
      )}

      {activeTab === 'pos' && (
        <section className="pharmacy-pos-cockpit" aria-label="Counter POS">
          <div className="pharmacy-pos-billing">
            <div className="pharmacy-pos-toolbar">
              <strong>Counter billing</strong>
              <div className="pharmacy-pos-mode" role="group" aria-label="Sell unit">
                <button type="button" className={posMode === 'Strip' ? 'is-active' : ''} aria-pressed={posMode === 'Strip'} onClick={() => setPosMode('Strip')}>Strip</button>
                <button type="button" className={posMode === 'Loose Tablet' ? 'is-active' : ''} aria-pressed={posMode === 'Loose Tablet'} onClick={() => setPosMode('Loose Tablet')}>Loose Tablet</button>
              </div>
            </div>
            <label>Medicine / barcode search
              <input list="pharmacy-pos-medicines" value={query} onChange={(event) => {
                setQuery(event.target.value)
                const match = medicines.find((medicine) => medicine.name?.toLocaleLowerCase() === event.target.value.toLocaleLowerCase())
                setPosMedicineId(match?.id || '')
              }} placeholder="Search recorded inventory" />
              <datalist id="pharmacy-pos-medicines">{medicines.map((medicine) => <option value={medicine.name} key={medicine.id} />)}</datalist>
            </label>
            <label>Quantity<input className="tabular-clinical" type="number" min="1" value={posQuantity} onChange={(event) => setPosQuantity(event.target.value)} /></label>
            {posPrescriberRequired && <label>Prescriber / registration (required for H/H1/X)<input value={prescriber} onChange={(event) => setPrescriber(event.target.value)} placeholder="Prescriber name and registration" /></label>}
            <div className="pharmacy-pos-actions">
              <button type="button" className="primary-button" disabled={!selectedPosMedicine || (posPrescriberRequired && !prescriber.trim())} onClick={saveOfflineSale}>Open counter sale</button>
              <button type="button" className="secondary-button" onClick={() => window.print()}>80mm thermal print</button>
            </div>
            <p className="pharmacy-pos-sync">Offline sync queue: {offlineQueueCount} saved action{offlineQueueCount === 1 ? '' : 's'}</p>
          </div>
          <aside className="pharmacy-pos-summary" aria-label="Bill summary">
            <h2>Bill summary</h2>
            <p>Totals use recorded medicine price and GST slab; unavailable classifications are shown as 0 GST.</p>
            <dl><div><dt>Subtotal</dt><dd className="tabular-nums">₹{posSubtotal.toFixed(2)}</dd></div><div><dt>GST ({posGstRate || '—'}%)</dt><dd className="tabular-nums">₹{posGst.toFixed(2)}</dd></div><div><dt>Total</dt><dd className="tabular-nums">₹{(posSubtotal + posGst).toFixed(2)}</dd></div></dl>
          </aside>
        </section>
      )}

      {activeTab === 'compliance' && (
        <section className="pharmacy-compliance-cockpit" aria-label="Compliance and GST">
          <article><span>H / H1 / X REGISTER</span><h2>Schedule dispensing register</h2><p>{h1Flags.length} inventory items currently require pharmacist-controlled review.</p><button type="button" className="secondary-button" onClick={() => onNavigate?.('Compliance')}>Open compliance register</button></article>
          <article><span>GST SLABS</span><h2>Monthly GST review</h2><div className="pharmacy-gst-slabs">{[5, 12, 18].map((slab) => <strong key={slab}>{slab}%</strong>)}</div><button type="button" className="secondary-button" onClick={() => onNavigate?.('Compliance')}>Export GSTR-1 CSV</button></article>
          <article><span>CDSCO</span><h2>Recall review</h2><p>Open the authoritative recall registry and verify notices against your batches.</p><button type="button" className="secondary-button" onClick={() => onNavigate?.('Recall registry')}>Open recall registry</button></article>
          <div className="pharmacy-compliance-audit"><StoreComplianceAudit demoMode={isDemoMode} sales={sales} /></div>
        </section>
      )}

      {activeTab === 'analytics' && (
        <section className="pharmacy-analytics-cockpit" aria-label="Decision analytics and system health">
          <section className="pharmacy-analytics-chart">
            <div><span>RECORDED POS PERFORMANCE</span><h2>7-day revenue &amp; margin</h2></div>
            <p>Margin is not available unless authenticated sales/purchase cost records are present.</p>
            <div className="pharmacy-sales-chart">
              <svg viewBox="0 0 700 160" role="img" aria-label="Recorded sales amount for the last seven days">
                {salesByDay.map((day, index) => {
                  const height = day.amount ? Math.max(3, (day.amount / maxDailySales) * 112) : 0
                  const x = 36 + index * 104
                  return <g key={day.date.toISOString()}><rect x={x} y={136 - height} width="44" height={height} rx="6" /><text x={x + 22} y="154" textAnchor="middle">{day.label}</text></g>
                })}
              </svg>
            </div>
          </section>
          <section className="pharmacy-integration-grid" aria-label="Integration status">
            {readinessError && <p role="alert">{readinessError}</p>}
            {[
              ['PostgreSQL RLS', readiness?.checks?.postgres_rls],
              ['Redis', readiness?.checks?.redis],
              ['Cloud KMS', readiness?.checks?.cloud_kms],
              ['Vertex AI', null],
              ['Payments provider', null],
              ['WhatsApp', null],
            ].map(([name, status]) => (
              <article key={name}><strong>{name}</strong><span className={status?.ready ? 'is-healthy' : 'is-unverified'}>{status?.ready ? 'Healthy' : 'Status unavailable'}</span>{status?.latency_ms != null && <small>{status.latency_ms} ms</small>}</article>
            ))}
          </section>
        </section>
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
