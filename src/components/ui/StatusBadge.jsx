import { Check, CircleHelp, Clock3, ShieldAlert, Sparkles } from 'lucide-react'
import { cn } from './cn'

const statusIcons = {
  verified: Check,
  review: Clock3,
  emergency: ShieldAlert,
  demo: Sparkles,
  neutral: CircleHelp,
}

const statusAliases = {
  VERIFIED: { variant: 'verified', label: 'Verified' },
  RX_REQUIRED: { variant: 'review', label: 'Rx required' },
  RECALL_ALERT: { variant: 'emergency', label: 'Recall alert' },
  LOW_STOCK: { variant: 'review', label: 'Low stock' },
  safe: { variant: 'verified' },
  caution: { variant: 'review' },
}

export default function StatusBadge({ status = 'neutral', children, className }) {
  const alias = typeof status === 'string' ? statusAliases[status] : undefined
  const variant = statusIcons[status] ? status : alias?.variant || 'neutral'
  const Icon = statusIcons[variant]
  return (
    <span className={cn('ui-status-badge', `ui-status-${variant}`, className)}>
      <span className="ui-status-dot" aria-hidden="true" />
      <Icon aria-hidden="true" size={14} strokeWidth={1.75} />
      <span>{children ?? alias?.label}</span>
    </span>
  )
}
