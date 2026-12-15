import { ArrowDownRight, ArrowUpRight } from 'lucide-react'
import { cn } from './cn'
import EmptyStatePanel from './EmptyStatePanel'
import StatusBadge from './StatusBadge'
import SlideOverDrawer from './SlideOverDrawer'

export function KpiStatCard({
  label,
  value,
  delta,
  deltaTone = 'neutral',
  caption,
  icon,
  onClick,
  className,
}) {
  const content = (
    <>
      <div className="ui-kpi-heading">
        <span>{label}</span>
        {icon && <span className="ui-kpi-icon" aria-hidden="true">{icon}</span>}
      </div>
      <strong className="ui-kpi-value tabular-clinical">{value}</strong>
      {(delta !== undefined || caption) && (
        <div className="ui-kpi-footer">
          {delta !== undefined && (
            <span className={cn('ui-kpi-delta', `is-${deltaTone}`)}>
              {Number(delta) > 0 ? <ArrowUpRight size={13} /> : Number(delta) < 0 ? <ArrowDownRight size={13} /> : null}
              {typeof delta === 'number' ? `${Math.abs(delta).toFixed(delta % 1 === 0 ? 0 : 1)}%` : delta}
            </span>
          )}
          {caption && <span>{caption}</span>}
        </div>
      )}
    </>
  )

  return onClick
    ? <button type="button" className={cn('ui-kpi-card', className)} onClick={onClick}>{content}</button>
    : <article className={cn('ui-kpi-card', className)}>{content}</article>
}

export { EmptyStatePanel, StatusBadge, SlideOverDrawer }
