import { HeartPulse, Package, ShieldCheck, Store } from 'lucide-react'

const destinations = [
  { label: 'Shop & Compare', href: '/shop', Icon: Store },
  { label: 'My Orders', href: '/orders', Icon: Package },
  { label: 'Health Hub', href: '/health-hub', Icon: HeartPulse },
  { label: 'Account & Privacy', href: '/account', Icon: ShieldCheck },
]

export default function BottomNav() {
  return (
    <nav className="unified-mobile-tabbar" aria-label="Customer navigation">
      {destinations.map(({ label, href, Icon }) => {
        const active = window.location.pathname === href
          || (href === '/health-hub' && ['/health-hub', '/cabinet'].includes(window.location.pathname))
        return <a key={href} href={href} className={active ? 'is-active' : ''} aria-current={active ? 'page' : undefined}>
          <Icon aria-hidden="true" size={16} />
          <span>{label}</span>
        </a>
      })}
    </nav>
  )
}
