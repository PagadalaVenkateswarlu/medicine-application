import { useEffect, useState } from 'react'
import { BookOpen, CircleHelp, HeartPulse, Mail, MapPin, Package, Phone, Send, ShieldCheck } from 'lucide-react'
import { useLocalization } from '../../lib/localization'
import './SiteFooter.css'

const copyrightYear = new Date().getFullYear()

const linkGroups = [
  {
    title: 'Explore',
    links: [
      ['Pharmacy Directory', '/shop?page=pharmacies'],
      ['Search medicines', '/shop'],
      ['Medicine guide', '/awareness'],
    ],
  },
  {
    title: 'Tools',
    links: [
      ['My requests', '/orders'],
      ['My medicine cabinet', '/cabinet'],
      ['Health Hub', '/health-hub'],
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
  {
    title: 'Health & safety',
    links: [
      ['Emergency services · 112', 'tel:112'],
      ['Ambulance · 108', 'tel:108'],
    ],
  },
]

const linkGroupIcons = [MapPin, Package, BookOpen, CircleHelp, ShieldCheck]
const socialDestinations = [
  { label: 'Facebook', src: '/images/brand-icons/facebook.svg' },
  { label: 'Instagram', src: '/images/brand-icons/instagram.svg' },
  { label: 'X', mark: 'X' },
  { label: 'LinkedIn', mark: 'in' },
  { label: 'YouTube', src: '/images/brand-icons/youtube.svg' },
  { label: 'Telegram', Icon: Send },
]

export default function SiteFooter({ showAppDownloads: _showAppDownloads = false }) {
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
        <p className="app-site-footer-intro">
          {t('Find participating pharmacies, compare their listed medicines, and send a request to a selected store. Availability and prices can change; confirm the exact product and strength with the pharmacy. MedVaidya does not provide medical advice.')}
        </p>
        <div className="app-site-footer-brand-row">
          <a className="app-site-footer-brand" href="/shop" aria-label="MedVaidya home">
            <HeartPulse size={20} aria-hidden="true" />
            <strong>MedVaidya</strong>
          </a>
          <div className="app-site-footer-brand-actions">
            <div className="app-site-footer-social-icons" role="group" aria-label="Social profiles not configured">
              {socialDestinations.map(({ label, mark, Icon, src }) => (
                <button key={label} type="button" disabled title={`${label} profile link is not configured`} aria-label={`${label} profile link is not configured`}>
                  {src ? <img src={src} alt="" /> : Icon ? <Icon size={18} aria-hidden="true" /> : <span aria-hidden="true">{mark}</span>}
                </button>
              ))}
            </div>
            <div className="app-site-footer-support-icons" aria-label="MedVaidya support">
              <a href="mailto:support@venkateswaramedical.com" aria-label="Email MedVaidya support"><Mail size={18} aria-hidden="true" /></a>
              <a href="tel:112" aria-label="Call emergency services"><Phone size={18} aria-hidden="true" /><span>112</span></a>
              <a href="tel:108" aria-label="Call ambulance at 108"><span>108</span></a>
            </div>
          </div>
        </div>
        <div className="app-site-footer-resource-row">
          <section className="app-site-footer-downloads" aria-labelledby="app-site-footer-download-title">
            <h2 id="app-site-footer-download-title">{t('Get the MedVaidya app')}</h2>
            <div className="app-site-footer-store-badges">
              <button type="button" disabled aria-label="Apple App Store download unavailable until app release">
                <img src="/images/brand-icons/app-store-badge.svg" alt="" width="120" height="40" />
              </button>
              <button type="button" disabled aria-label="Google Play download unavailable until app release">
                <img src="/images/brand-icons/google-play-badge.png" alt="" width="120" height="40" />
              </button>
            </div>
            <p>{t('Store downloads will be enabled after the app is released.')}</p>
          </section>
          <nav className="app-site-footer-links" aria-label="Site navigation">
            {linkGroups.map(({ title, links }, index) => {
              const GroupIcon = linkGroupIcons[index]
              return (
                <details className="app-site-footer-group" key={title} open={!isCompact}>
                  <summary><GroupIcon size={16} aria-hidden="true" /><h2>{t(title)}</h2></summary>
                  <ul>
                    {links.map(([label, href]) => (
                      <li key={`${title}-${href}-${label}`}>
                        <a href={href}>{t(label)}</a>
                      </li>
                    ))}
                  </ul>
                </details>
              )
            })}
            <img
              className="app-site-footer-illustration"
              src="/images/footer-care-constellation.svg"
              alt=""
              aria-hidden="true"
            />
          </nav>
        </div>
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
