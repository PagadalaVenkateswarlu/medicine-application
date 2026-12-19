import { useEffect, useState } from 'react'
import { AlertTriangle, FileUp, ShoppingCart } from 'lucide-react'
import { apiRequest } from '../lib/api'
import { useLocalization } from '../lib/localization'
import { SlideOverDrawer } from './ui/DashboardPrimitives'

const demoMode = import.meta.env.VITE_DEMO_BUILD === 'true'
  && import.meta.env.VITE_LOCAL_DEMO_DATA === 'true'
  && import.meta.env.VITE_DEV_AUTH_BYPASS === 'true'

function getSyntheticForecast() {
  return {
    history_days: 3,
    synthetic_baseline: true,
    forecasts: [{
      sku_id: 'demo-1',
      medicine_name: 'Synthetic Sample Tablets',
      current_stock: 3,
      daily_burn_rate: 1,
      days_until_stockout: 3,
      suggested_reorder_qty: 4,
      synthetic_baseline: true,
    }],
    disclaimer: 'Local demo fixture only. No store inventory or sales data was read.',
  }
}

export default function StoreDemandForecast() {
  const { t } = useLocalization()
  const [demandForecast, setDemandForecast] = useState(() => demoMode ? getSyntheticForecast() : null)
  const [forecastLoading, setForecastLoading] = useState(() => !demoMode)
  const [forecastError, setForecastError] = useState('')
  const [inventoryVelocity, setInventoryVelocity] = useState(null)
  const [velocityError, setVelocityError] = useState('')
  const [velocityLoading, setVelocityLoading] = useState(() => !demoMode)
  const [invoiceOpen, setInvoiceOpen] = useState(false)
  const [invoiceFile, setInvoiceFile] = useState(null)
  const [invoiceText, setInvoiceText] = useState('')
  const [invoiceError, setInvoiceError] = useState('')
  const [invoiceBusy, setInvoiceBusy] = useState(false)

  useEffect(() => {
    if (demoMode) return undefined

    let active = true
    apiRequest('/api/store/analytics/demand-forecast')
      .then((response) => {
        if (!active) return
        if (!response || !Array.isArray(response.forecasts)) {
          throw new Error('The demand forecast returned an invalid response.')
        }
        setDemandForecast(response)
      })
      .catch((error) => {
        if (active) setForecastError(error.message || 'The demand forecast is unavailable.')
      })
      .finally(() => {
        if (active) setForecastLoading(false)
      })
    apiRequest('/api/store/analytics/inventory-velocity')
      .then((response) => {
        if (!response || !Array.isArray(response.inventory) || !response.summary) {
          throw new Error('The inventory-velocity response was incomplete.')
        }
        if (active) setInventoryVelocity(response)
      })
      .catch((error) => {
        if (active) setVelocityError(error.message || 'Inventory velocity is unavailable.')
      })
      .finally(() => {
        if (active) setVelocityLoading(false)
      })
    return () => { active = false }
  }, [])

  const realForecastRows = (demandForecast?.forecasts || []).filter((item) => !item.synthetic_baseline)
  const velocityTotal = ['fast', 'slow', 'dead', 'unclassified']
    .reduce((sum, key) => sum + Number(inventoryVelocity?.summary?.[key] || 0), 0)

  function downloadSmartPurchaseOrder() {
    if (!realForecastRows.length) return
    const columns = ['sku_id', 'medicine_name', 'current_stock', 'recorded_daily_burn_rate', 'suggested_reorder_qty', 'draft_status']
    const quote = (value) => `"${String(value ?? '').replaceAll('"', '""')}"`
    const csv = [
      columns.join(','),
      ...realForecastRows.map((item) => [
        item.sku_id,
        item.medicine_name,
        item.current_stock,
        item.daily_burn_rate,
        item.suggested_reorder_qty,
        'OWNER_REVIEW_REQUIRED_NOT_SENT',
      ].map(quote).join(',')),
    ].join('\r\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'smart-distributor-po-draft.csv'
    link.click()
    URL.revokeObjectURL(url)
  }

  async function scanSupplierInvoice() {
    setInvoiceError('')
    setInvoiceText('')
    if (!invoiceFile) {
      setInvoiceError('Choose a supplier invoice image first.')
      return
    }
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(invoiceFile.type)) {
      setInvoiceError('Use a JPEG, PNG, or WebP invoice image.')
      return
    }
    if (invoiceFile.size > 8 * 1024 * 1024) {
      setInvoiceError('Invoice images must be 8 MB or smaller.')
      return
    }
    setInvoiceBusy(true)
    try {
      const body = new FormData()
      body.append('file', invoiceFile)
      const result = await apiRequest('/api/store/compliance/supplier-invoice-ocr', {
        method: 'POST',
        body,
      })
      if (typeof result.text !== 'string') throw new Error('The OCR service returned no readable text.')
      setInvoiceText(result.text)
    } catch (error) {
      setInvoiceError(error instanceof Error ? error.message : 'Supplier invoice OCR failed.')
    } finally {
      setInvoiceBusy(false)
    }
  }

  const segmentColors = {
    fast: 'var(--color-primary, #0f766e)',
    slow: 'var(--color-warning, #b45309)',
    dead: 'var(--color-danger, #b91c1c)',
    unclassified: 'var(--color-border, #94a3b8)',
  }

  return (
    <>
      <section className="panel stockout-forecast-panel" aria-labelledby="stockout-forecast-heading">
        <div className="panel-heading">
          <div><span className="panel-kicker">{t('STOCK & REFILL FORECAST')}</span><h2 id="stockout-forecast-heading">{t('Stockout & Refill Forecast')}</h2></div>
          <span className="stat-icon icon-peach"><AlertTriangle size={17} aria-hidden="true" /></span>
        </div>
        {forecastLoading && <p role="status">{t('Loading the seven-day demand forecast…')}</p>}
        {forecastError && <p className="stockout-forecast-error" role="alert">{t(forecastError)}</p>}
        {demandForecast && <>
          <p>{t(demandForecast.disclaimer)}</p>
          {demandForecast.synthetic_baseline && <p className="market-parity-notice">{t('Synthetic baseline in use because this store has less than seven days of recorded history. Synthetic rows are excluded from purchase drafts.')}</p>}
          {demandForecast.forecasts.length ? <div className="stockout-forecast-list">
            {demandForecast.forecasts.map((item) => <article className="stockout-forecast-row" key={item.sku_id}>
              <div><strong>{item.medicine_name}</strong><small>SKU #{item.sku_id} · {item.days_until_stockout} days to projected stockout</small></div>
              <div><span>{item.current_stock} available</span><small>{item.daily_burn_rate} units/day</small></div>
              <strong>Suggested reorder: {item.suggested_reorder_qty}</strong>
            </article>)}
          </div> : <p>{t('No stockouts are projected within five days from the available records.')}</p>}
          <div className="stockout-forecast-actions">
            <button type="button" className="secondary-button" onClick={downloadSmartPurchaseOrder} disabled={!realForecastRows.length}>
              <ShoppingCart size={16} aria-hidden="true" /> Download Smart PO draft
            </button>
            <button type="button" className="secondary-button" onClick={() => { setInvoiceOpen(true); setInvoiceError(''); setInvoiceText('') }}>
              <FileUp size={16} aria-hidden="true" /> Scan supplier GST invoice
            </button>
          </div>
          <p className="stockout-forecast-disclaimer">Draft quantities require owner review; no distributor is contacted and no purchase is placed.</p>
        </>}
      </section>

      <section className="panel stockout-forecast-panel" aria-labelledby="dead-stock-heading">
        <div className="panel-heading">
          <div><span className="panel-kicker">RECORDED STOCK VELOCITY</span><h2 id="dead-stock-heading">Dead-stock cash-trap review</h2></div>
          <span className="stat-icon icon-peach"><AlertTriangle size={17} aria-hidden="true" /></span>
        </div>
        {velocityLoading && <p role="status">Loading owner-scoped inventory and recorded sales…</p>}
        {velocityError && <p className="stockout-forecast-error" role="alert">{velocityError}</p>}
        {demoMode && <p className="stockout-forecast-disclaimer">Local demo mode has no live stock-velocity data.</p>}
        {inventoryVelocity && !velocityLoading && <>
          <div className="inventory-velocity-bar" role="img" aria-label={`${inventoryVelocity.summary.fast} fast, ${inventoryVelocity.summary.slow} slow, ${inventoryVelocity.summary.dead} dead-stock, and ${inventoryVelocity.summary.unclassified} unclassified stock items`}>
            {['fast', 'slow', 'dead', 'unclassified'].map((key) => {
              const count = Number(inventoryVelocity.summary[key] || 0)
              if (!count || !velocityTotal) return null
              return <span key={key} style={{ width: `${count / velocityTotal * 100}%`, background: segmentColors[key] }} />
            })}
          </div>
          <div className="inventory-velocity-legend">
            <span><i style={{ background: segmentColors.fast }} />Fast · &lt;15 days: {inventoryVelocity.summary.fast}</span>
            <span><i style={{ background: segmentColors.slow }} />Slow · 15–60 days: {inventoryVelocity.summary.slow}</span>
            <span><i style={{ background: segmentColors.dead }} />Dead stock · &gt;60 days: {inventoryVelocity.summary.dead}</span>
            <span><i style={{ background: segmentColors.unclassified }} />Insufficient history: {inventoryVelocity.summary.unclassified}</span>
          </div>
          <p className="inventory-velocity-value">
            Estimated dead-stock value at latest recorded purchase rates: <strong className="tabular-nums">₹{Number(inventoryVelocity.estimated_dead_stock_cost || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
          </p>
          {!inventoryVelocity.cost_estimate_complete && <p className="stockout-forecast-disclaimer">Some dead-stock SKUs have no saved purchase rate; their value is excluded. This is not a batch-level valuation.</p>}
          <p className="stockout-forecast-disclaimer">{inventoryVelocity.disclaimer}</p>
        </>}
      </section>

      <SlideOverDrawer
        open={invoiceOpen}
        onOpenChange={setInvoiceOpen}
        title="Scan supplier GST invoice"
        description="Local OCR preview only. The image and extracted text are not saved or sent to an external OCR provider."
      >
        <label className="supplier-invoice-file">Invoice image
          <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => {
            setInvoiceFile(event.target.files?.[0] || null)
            setInvoiceText('')
            setInvoiceError('')
          }} />
        </label>
        <div className="supplier-invoice-actions">
          <button type="button" className="primary-button" disabled={invoiceBusy || !invoiceFile} onClick={() => void scanSupplierInvoice()}>
            {invoiceBusy ? 'Reading invoice…' : 'Extract text locally'}
          </button>
        </div>
        {invoiceError && <p className="stockout-forecast-error" role="alert">{invoiceError}</p>}
        {invoiceText && <>
          <p className="stockout-forecast-disclaimer">Unverified text only. Review against the original invoice and enter confirmed data manually; no purchase or GST filing is created.</p>
          <textarea className="supplier-invoice-ocr-text" aria-label="Unverified extracted invoice text" readOnly value={invoiceText} />
        </>}
      </SlideOverDrawer>
    </>
  )
}
