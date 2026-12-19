import { createElement, isValidElement } from 'react'
import { Activity, ArrowDownRight, ArrowUpRight } from 'lucide-react'
import { cn } from './cn'
import EmptyStatePanel from './EmptyStatePanel'
import SlideOverDrawer from './SlideOverDrawer'

function renderIcon(icon) {
  if (!icon) return null
  if (isValidElement(icon) || typeof icon === 'string' || typeof icon === 'number') return icon
  return createElement(icon, { 'aria-hidden': true, size: 18, strokeWidth: 1.75 })
}

function KpiCard({
  label,
  value,
  delta,
  deltaTone = 'neutral',
  caption,
  icon,
  onClick,
  className,
}) {
  const renderedIcon = renderIcon(icon)
  const content = (
    <>
      <div className="ui-kpi-heading">
        <span>{label}</span>
        {renderedIcon && <span className="ui-kpi-icon" aria-hidden="true">{renderedIcon}</span>}
      </div>
      <strong className="ui-kpi-value tabular-nums">{value}</strong>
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

export function StatCard({ icon = Activity, ...props }) {
  return <KpiCard {...props} icon={icon} />
}

export function KpiStatCard(props) {
  return <KpiCard {...props} />
}

export { EmptyStatePanel, SlideOverDrawer }
export { default as ModernSubTabs } from './ModernSubTabs'
export { default as SkeletonCard } from './SkeletonCard'
export { default as StatusBadge } from './StatusBadge'
