import { useEffect, useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import { apiRequest } from '../lib/api'
import { isLocalDemoMode } from '../lib/localDemoMode'
import { useLocalization } from '../lib/localization'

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
  const [demoMode] = useState(isLocalDemoMode)
  const [demandForecast, setDemandForecast] = useState(() => demoMode ? getSyntheticForecast() : null)
  const [forecastLoading, setForecastLoading] = useState(() => !demoMode)
  const [forecastError, setForecastError] = useState('')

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
    return () => { active = false }
  }, [demoMode])

  return (
    <section className="panel stockout-forecast-panel" aria-labelledby="stockout-forecast-heading">
      <div className="panel-heading">
        <div><span className="panel-kicker">{t('STOCK & REFILL FORECAST')}</span><h2 id="stockout-forecast-heading">{t('Stockout & Refill Forecast')}</h2></div>
        <span className="stat-icon icon-peach"><AlertTriangle size={17} aria-hidden="true" /></span>
      </div>
      {forecastLoading && <p role="status">{t('Loading the seven-day demand forecast…')}</p>}
      {forecastError && <p className="stockout-forecast-error" role="alert">{t(forecastError)}</p>}
      {demandForecast && <>
        <p>{t(demandForecast.disclaimer)}</p>
        {demandForecast.synthetic_baseline && <p className="market-parity-notice">{t('Synthetic baseline in use because this store has less than seven days of recorded history.')}</p>}
        {demandForecast.forecasts.length ? <div className="stockout-forecast-list">
          {demandForecast.forecasts.map((item) => <article className="stockout-forecast-row" key={item.sku_id}>
            <div><strong>{item.medicine_name}</strong><small>SKU #{item.sku_id} · {item.days_until_stockout} days to projected stockout</small></div>
            <div><span>{item.current_stock} available</span><small>{item.daily_burn_rate} units/day</small></div>
            <strong>Suggested reorder: {item.suggested_reorder_qty}</strong>
          </article>)}
        </div> : <p>{t('No stockouts are projected within five days from the available records.')}</p>}
      </>}
    </section>
  )
}
