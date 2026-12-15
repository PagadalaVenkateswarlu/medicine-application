import { BookOpen, Compass, HeartPulse, Pill, ReceiptText, UserRound } from 'lucide-react'

const consumerRouteDestinations = [
  { id: 'discover', label: 'Discover Medicines', href: '/shop' },
  { id: 'awareness', label: 'Medicine Literacy', href: '/awareness' },
  { id: 'care', label: 'Health Hub & SOS', href: '/health-hub' },
  { id: 'requests', label: 'Requests & Cabinet', href: '/orders' },
]

const destinations = [
  { id: 'discover', label: 'Discover', mobileLabel: 'Discover', Icon: Compass },
  { id: 'awareness', label: 'Medicine Literacy', mobileLabel: 'Literacy', Icon: BookOpen, href: '/awareness' },
  { id: 'orders', label: 'Orders & Pay', mobileLabel: 'Orders', Icon: ReceiptText },
  { id: 'cabinet', label: 'My Cabinet', mobileLabel: 'Cabinet', Icon: Pill },
  { id: 'care', label: 'Care & AI Hub', mobileLabel: 'Care', Icon: HeartPulse },
  { id: 'account', label: 'Account & Privacy', mobileLabel: 'Account', Icon: UserRound },
]

export default function BottomNav({ activeId, onNavigate }) {
  return (
    <nav className="storefront-destination-nav" aria-label="Customer navigation">
      {destinations.map(({ id, label, mobileLabel, Icon, href }) => {
        const content = <>
          <Icon aria-hidden="true" size={20} strokeWidth={1.9} />
          <span className="storefront-destination-label-desktop">{label}</span>
          <span className="storefront-destination-label-mobile" aria-hidden="true">{mobileLabel}</span>
        </>
        return href
          ? <a key={id} href={href} aria-label={label}>{content}</a>
          : <button
            key={id}
            type="button"
            className={activeId === id ? 'is-active' : ''}
            aria-current={activeId === id ? 'page' : undefined}
            aria-label={label}
            onClick={() => onNavigate(id)}
          >
            {content}
          </button>
      })}
    </nav>
  )
}

export function ConsumerRouteTabs() {
  const activePath = window.location.pathname
  return <nav className="storefront-route-nav" aria-label="Customer sub-tabs">
    {consumerRouteDestinations.map(({ id, label, href }) => <a
      key={id}
      href={href}
      className={activePath === href ? 'is-active' : ''}
      aria-current={activePath === href ? 'page' : undefined}
    >{label}</a>)}
  </nav>
}
