import { cn } from './cn'

export default function SkeletonCard({ className, rows = 3 }) {
  const rowCount = Math.max(1, Math.min(6, Math.floor(Number(rows) || 3)))
  return (
    <div className={cn('ui-card ui-skeleton-card', className)} role="status" aria-label="Loading content">
      <span className="ui-visually-hidden">Loading content</span>
      <span className="ui-skeleton ui-skeleton-title" />
      {Array.from({ length: rowCount }, (_, index) => (
        <span className="ui-skeleton ui-skeleton-row" key={index} />
      ))}
    </div>
  )
}
