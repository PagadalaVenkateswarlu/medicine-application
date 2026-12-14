import { SearchX } from 'lucide-react'
import { cn } from './cn'

export default function EmptyState({ icon: Icon = SearchX, title, description, action, className }) {
  return (
    <section className={cn('ui-empty-state', className)} aria-label={title}>
      <span className="ui-empty-state-icon"><Icon size={22} strokeWidth={1.75} aria-hidden="true" /></span>
      <h2>{title}</h2>
      {description && <p>{description}</p>}
      {action}
    </section>
  )
}
