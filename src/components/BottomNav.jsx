import { HeartPulse, MapPin, Package, Pill, ShieldCheck, Store } from 'lucide-react'

const destinations = [
  { label: 'Shop', href: '/shop', Icon: Store },
  { label: 'Pharmacies', href: '/shop?page=pharmacies', Icon: MapPin },
  { label: 'Orders', href: '/orders', Icon: Package },
  { label: 'Cabinet', href: '/cabinet', Icon: Pill },
  { label: 'Health', href: '/health-hub', Icon: HeartPulse },
  { label: 'Account', href: '/account', Icon: ShieldCheck },
]

export default function BottomNav() {
  const pathname = window.location.pathname
  const searchParams = new URLSearchParams(window.location.search)

  return (
    <nav className="unified-mobile-tabbar" aria-label="Customer navigation">
      {destinations.map(({ label, href, Icon }) => {
        const active = href === '/shop'
          ? pathname === '/shop' && searchParams.get('page') !== 'pharmacies'
          : href === '/shop?page=pharmacies'
            ? pathname === '/shop' && (searchParams.get('page') === 'pharmacies' || searchParams.has('pharmacy'))
            : pathname === href || (href === '/health-hub' && pathname === '/awareness')
        return <a key={href} href={href} className={active ? 'is-active' : ''} aria-current={active ? 'page' : undefined}>
          <Icon aria-hidden="true" size={16} />
          <span>{label}</span>
        </a>
      })}
    </nav>
  )
}
