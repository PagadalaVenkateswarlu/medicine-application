import { useEffect, useRef, useState } from 'react'
import { Search, AlertTriangle, LayoutDashboard, FlaskConical } from 'lucide-react'
import './GlobalCommandBar.css'

const commands = [
  { id: 'shop', label: 'Discover medicines', hint: '/shop', href: '/shop', Icon: Search },
  { id: 'awareness', label: 'Medicine literacy', hint: '/awareness', href: '/awareness', Icon: FlaskConical },
  { id: 'health', label: 'Health hub & SOS', hint: '/health-hub', href: '/health-hub', Icon: AlertTriangle },
  { id: 'orders', label: 'Requests & cabinet', hint: '/orders', href: '/orders', Icon: LayoutDashboard },
  { id: 'sos-112', label: 'Call emergency 112', hint: '112', href: 'tel:112', Icon: AlertTriangle },
  { id: 'sos-108', label: 'Call ambulance 108', hint: '108', href: 'tel:108', Icon: AlertTriangle },
]

export default function GlobalCommandBar() {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const inputRef = useRef(null)

  useEffect(() => {
    function onKeyDown(event) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventEventDefault?.()
        event.preventDefault()
        setOpen((current) => !current)
      }
      if (event.key === '/' && !['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) {
        event.preventDefault()
        setOpen(true)
      }
      if (event.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  useEffect(() => {
    if (open) {
      setQuery('')
      window.requestAnimationFrame(() => inputRef.current?.focus())
    }
  }, [open])

  const visible = commands.filter((command) =>
    `${command.label} ${command.hint}`.toLowerCase().includes(query.trim().toLowerCase()))

  if (!open) return null

  return (
    <div className="global-command-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) setOpen(false)
    }}>
      <section className="global-command-bar" role="dialog" aria-modal="true" aria-label="Global command palette">
        <label>
          <Search size={18} aria-hidden="true" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search pages or actions"
          />
          <kbd>Esc</kbd>
        </label>
        <div className="global-command-results" role="listbox">
          {visible.map(({ id, label, hint, href, Icon }) => (
            <a key={id} href={href} role="option" onClick={() => setOpen(false)}>
              <Icon size={18} aria-hidden="true" />
              <span><strong>{label}</strong><small>{hint}</small></span>
            </a>
          ))}
          {visible.length === 0 && <p>No matching destination.</p>}
        </div>
      </section>
    </div>
  )
}
