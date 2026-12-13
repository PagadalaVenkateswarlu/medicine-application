import { HeartPulse, Pill, ShoppingBag, UserRound } from 'lucide-react'

const destinations = [
  { id: 'shop', label: 'Shop', Icon: ShoppingBag },
  { id: 'cabinet', label: 'Cabinet & SOS', Icon: Pill },
  { id: 'care', label: 'Care & Records', Icon: HeartPulse },
  { id: 'account', label: 'Orders & Privacy', Icon: UserRound },
]

export default function BottomNav({ activeId, onNavigate }) {
  return (
    <nav className="storefront-destination-nav" aria-label="Main navigation">
      {destinations.map(({ id, label, Icon }) => (
        <button
          key={id}
          type="button"
          className={activeId === id ? 'is-active' : ''}
          aria-current={activeId === id ? 'page' : undefined}
          onClick={() => onNavigate(id)}
        >
          <Icon aria-hidden="true" size={20} strokeWidth={1.9} />
          <span>{label}</span>
        </button>
      ))}
    </nav>
  )
}
