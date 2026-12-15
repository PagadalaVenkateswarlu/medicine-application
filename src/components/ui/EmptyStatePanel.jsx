import { SearchX } from 'lucide-react'
import { cn } from './cn'

export default function EmptyStatePanel({
  icon: Icon = SearchX,
  title,
  description,
  actionLabel,
  onAction,
  className,
}) {
  return (
    <section className={cn('ui-empty-state-panel', className)} aria-label={title}>
      <span className="ui-empty-state-panel-icon" aria-hidden="true"><Icon size={22} strokeWidth={1.75} /></span>
      <strong>{title}</strong>
      {description && <p>{description}</p>}
      {actionLabel && onAction && (
        <button type="button" className="secondary-button" onClick={onAction}>{actionLabel}</button>
      )}
    </section>
  )
}
