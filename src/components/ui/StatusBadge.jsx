import { Check, CircleHelp, Clock3, ShieldAlert, Sparkles } from 'lucide-react'
import { cn } from './cn'

const statusIcons = {
  verified: Check,
  review: Clock3,
  emergency: ShieldAlert,
  demo: Sparkles,
  neutral: CircleHelp,
}

export default function StatusBadge({ status = 'neutral', children, className }) {
  const variant = statusIcons[status] ? status : 'neutral'
  const Icon = statusIcons[variant]
  return (
    <span className={cn('ui-status-badge', `ui-status-${variant}`, className)}>
      <span className="ui-status-dot" aria-hidden="true" />
      <Icon aria-hidden="true" size={14} strokeWidth={1.75} />
      <span>{children}</span>
    </span>
  )
}
