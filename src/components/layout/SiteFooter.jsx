import { useEffect, useState } from 'react'
import { useLocalization } from '../../lib/localization'
import './SiteFooter.css'

const copyrightYear = new Date().getFullYear()

const linkGroups = [
  {
    title: 'Explore nearby',
    links: [
      ['Pharmacy Directory', '/shop?page=pharmacies'],
      ['Search medicines', '/shop'],
      ['Health Hub', '/health-hub'],
    ],
  },
  {
    title: 'Your account',
    links: [
      ['My requests', '/orders'],
      ['Account & Privacy', '/account'],
      ['Pharmacy workspace', '/store'],
    ],
  },
  {
    title: 'Help & policies',
    links: [
      ['Need a hand?', 'mailto:support@venkateswaramedical.com'],
      ['Regulatory readiness information', '/compliance.html'],
      ['Photo credits', '/image-credits.html'],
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
        <nav className="app-site-footer-links" aria-label="Site navigation">
          {linkGroups.map(({ title, links }) => (
            <details className="app-site-footer-group" key={title} open={!isCompact}>
              <summary><h2>{t(title)}</h2></summary>
              <ul>
                {links.map(([label, href]) => (
                  <li key={href}>
                    <a href={href}>{t(label)}</a>
                  </li>
                ))}
              </ul>
            </details>
          ))}
          <details className="app-site-footer-group app-site-footer-social" open={!isCompact}>
            <summary><h2>{t('Follow MedVaidya')}</h2></summary>
            <p>{t('Social links are not configured yet.')}</p>
          </details>
        </nav>

        {showAppDownloads && <section className="app-site-footer-downloads" aria-labelledby="app-site-footer-download-title">
          <h2 id="app-site-footer-download-title">{t('Get the MedVaidya app')}</h2>
          <div className="app-site-footer-store-badges">
            <button type="button" disabled aria-label={t('Google Play download coming soon')}>
              <img src="/images/brand-icons/google-play.svg" alt="" />
              <span><small>{t('GET IT ON')}</small><strong>Google Play</strong></span>
            </button>
            <button type="button" disabled aria-label={t('App Store download coming soon')}>
              <img src="/images/brand-icons/app-store.svg" alt="" />
              <span><small>{t('Download on the')}</small><strong>App Store</strong></span>
            </button>
          </div>
          <p>{t('Mobile app downloads are coming soon.')}</p>
        </section>}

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
