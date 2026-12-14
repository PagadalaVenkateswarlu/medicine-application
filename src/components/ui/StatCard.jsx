import { Line, LineChart, ResponsiveContainer, Tooltip } from 'recharts'
import Card from './Card'
import { cn } from './cn'

function getChartData(data) {
  if (!Array.isArray(data)) return []
  return data.filter((point) => point && Number.isFinite(Number(point.value)))
}

export default function StatCard({
  label,
  value,
  detail,
  trend,
  trendLabel = 'Trend',
  className,
}) {
  const points = getChartData(trend)

  return (
    <Card className={cn('ui-stat-card', className)}>
      <div className="ui-stat-card-heading">
        <span className="ui-stat-card-label">{label}</span>
        {points.length > 1 && <span className="ui-visually-hidden">{trendLabel}</span>}
      </div>
      <strong className="ui-stat-card-value">{value}</strong>
      {detail && <span className="ui-stat-card-detail">{detail}</span>}
      {points.length > 1 && (
        <div className="ui-stat-card-chart" aria-hidden="true">
          <ResponsiveContainer width="100%" height={36}>
            <LineChart data={points}>
              <Line type="monotone" dataKey="value" stroke="var(--color-primary)" strokeWidth={2} dot={false} isAnimationActive={false} />
              <Tooltip
                cursor={false}
                content={({ active, payload }) => active && payload?.length
                  ? <span className="ui-sparkline-tooltip">{trendLabel}: <strong>{payload[0].value}</strong></span>
                  : null}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </Card>
  )
}
