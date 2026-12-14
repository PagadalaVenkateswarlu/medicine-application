import { AlertTriangle, Info, ShieldAlert } from 'lucide-react'
import { cn } from './cn'

const bannerIcons = {
  info: Info,
  warning: AlertTriangle,
  emergency: ShieldAlert,
}

export default function SafetyBanner({ variant = 'info', title, children, className }) {
  const type = bannerIcons[variant] ? variant : 'info'
  const Icon = bannerIcons[type]
  return (
    <aside
      className={cn('ui-safety-banner', `ui-safety-${type}`, className)}
      role={type === 'emergency' ? 'alert' : 'status'}
      aria-live={type === 'emergency' ? 'assertive' : 'polite'}
    >
      <Icon className="ui-safety-icon" aria-hidden="true" size={20} strokeWidth={1.75} />
      <div className="ui-safety-copy">
        {title && <strong>{title}</strong>}
        <div>{children}</div>
      </div>
    </aside>
  )
}
