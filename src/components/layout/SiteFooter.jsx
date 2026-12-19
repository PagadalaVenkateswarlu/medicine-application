import { useEffect, useState } from 'react'
import { HeartPulse, Mail, Phone } from 'lucide-react'
import { useLocalization } from '../../lib/localization'
import './SiteFooter.css'

const copyrightYear = new Date().getFullYear()

const linkGroups = [
  {
    title: 'Explore',
    links: [
      ['Pharmacy Directory', '/shop?page=pharmacies'],
      ['Search medicines', '/shop'],
      ['Health Hub', '/health-hub'],
    ],
  },
  {
    title: 'Tools',
    links: [
      ['Medicine guide', '/awareness'],
      ['My requests', '/orders'],
      ['Account & privacy', '/account'],
    ],
  },
  {
    title: 'Company',
    links: [
      ['About MedVaidya', '/compliance.html'],
      ['Regulatory readiness information', '/compliance.html'],
      ['Photo credits', '/image-credits.html'],
    ],
  },
  {
    title: 'Help & policies',
    links: [
      ['Need a hand?', 'mailto:support@venkateswaramedical.com'],
      ['Privacy & account', '/account'],
      ['Pharmacy workspace', '/store'],
    ],
  },
]

export default function SiteFooter({ showAppDownloads = false }) {
  const { t } = useLocalization()
  const [isCompact, setIsCompact] = useState(() => window.matchMedia('(max-width: 760px)').matches)

  useEffect(() => {
    const mediaQuery = window.matchMedia('(max-width: 760px)')
    const updateCompactMode = () => setIsCompact(mediaQuery.matches)
    mediaQuery.addEventListener('change', updateCompactMode)
    return () => mediaQuery.removeEventListener('change', updateCompactMode)
  }, [])

  return (
    <footer className="app-site-footer">
      <div className="app-site-footer-inner">
        <div className="app-site-footer-brand-row">
          <a className="app-site-footer-brand" href="/shop" aria-label="MedVaidya home">
            <HeartPulse size={20} aria-hidden="true" />
            <strong>MedVaidya</strong>
          </a>
          <div className="app-site-footer-support-icons" aria-label="MedVaidya support">
            <a href="mailto:support@venkateswaramedical.com" aria-label="Email MedVaidya support"><Mail size={18} aria-hidden="true" /></a>
            <a href="tel:112" aria-label="Call emergency services"><Phone size={18} aria-hidden="true" /><span>112</span></a>
          </div>
        </div>
        <nav className="app-site-footer-links" aria-label="Site navigation">
          {linkGroups.map(({ title, links }) => (
            <details className="app-site-footer-group" key={title} open={!isCompact}>
              <summary><h2>{t(title)}</h2></summary>
              <ul>
                {links.map(([label, href]) => (
                  <li key={`${title}-${href}-${label}`}>
                    <a href={href}>{t(label)}</a>
                  </li>
                ))}
              </ul>
            </details>
          ))}
        </nav>

        <div className="app-site-footer-bottom">
          <span className="app-site-footer-copyright">© {copyrightYear} MedVaidya</span>
          <p>
            {t('Pharmacy listings, stock, and prices are supplied by participating stores and may change. Confirm details directly with the pharmacy. This service does not provide medical advice.')}
            {' · '}
            {t('No online payment')}
          </p>
          <button
            type="button"
            className="app-site-footer-top"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          >
            {t('Back to top')} <span aria-hidden="true">↑</span>
          </button>
        </div>
      </div>
    </footer>
  )
}
