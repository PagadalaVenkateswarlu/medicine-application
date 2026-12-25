import { useEffect, useState } from "react";
import {
  BookOpen,
  CircleHelp,
  Clock3,
  HeartPulse,
  Mail,
  MapPin,
  Package,
  Pill,
  Phone,
  ShieldCheck,
} from "lucide-react";
import { useLocalization } from "../../lib/localization";
import "./SiteFooter.css";

const copyrightYear = new Date().getFullYear();

const socialProfiles = [
  {
    label: "Facebook",
    href: "https://www.facebook.com/profile",
    icon: "/images/brand-icons/facebook.svg",
  },
  {
    label: "Instagram",
    href: "https://www.instagram.com/pagadalavenkateswarareddy97/",
    icon: "/images/brand-icons/instagram.svg",
  },
  {
    label: "LinkedIn",
    href: "https://www.linkedin.com/in/venkateswarlu-pagadala",
    icon: "/images/brand-icons/linkedin.svg",
  },
  {
    label: "YouTube",
    href: "https://www.youtube.com/@venkateswarareddypagadala3398",
    icon: "/images/brand-icons/youtube.svg",
  },
];

// Link groups are ordered by how a visitor thinks: discover a pharmacy or
// medicine first, then their own tools, then how the service works, then help,
// and always-on emergency numbers last.
const linkGroups = [
  {
    title: "Explore",
    Icon: MapPin,
    links: [
      ["Pharmacy Directory", "/shop?page=pharmacies"],
      ["Search medicines", "/shop"],
      ["Medicine guide", "/awareness"],
    ],
  },
  {
    title: "Tools",
    Icon: Package,
    links: [
      ["My requests", "/orders"],
      ["My medicine cabinet", "/cabinet"],
      ["Health Hub", "/health-hub"],
      ["Account & privacy", "/account"],
    ],
  },
  {
    title: "Company",
    Icon: BookOpen,
    links: [
      ["About MedVaidya", "/legal.html#about"],
      ["Regulatory readiness", "/compliance.html"],
      ["Photo credits", "/image-credits.html"],
    ],
  },
  {
    title: "Help & policies",
    Icon: CircleHelp,
    links: [
      ["Need a hand?", "mailto:support@venkateswaramedical.com"],
      ["Privacy & account", "/account"],
      ["Pharmacy workspace", "/store"],
    ],
  },
  {
    title: "Health & safety",
    Icon: ShieldCheck,
    links: [
      ["Emergency — 112", "tel:112"],
      ["Ambulance — 108", "tel:108"],
    ],
  },
];

export default function SiteFooter({
  showAppDownloads: _showAppDownloads = false,
}) {
  const { t } = useLocalization();
  const [isCompact, setIsCompact] = useState(
    () => window.matchMedia("(max-width: 760px)").matches,
  );

  useEffect(() => {
    const mediaQuery = window.matchMedia("(max-width: 760px)");
    const updateCompactMode = () => setIsCompact(mediaQuery.matches);
    mediaQuery.addEventListener("change", updateCompactMode);
    return () => mediaQuery.removeEventListener("change", updateCompactMode);
  }, []);

  return (
    <footer className="app-site-footer">
      <div className="app-site-footer-inner">
        <div className="app-site-footer-brand-row">
          <div className="app-site-footer-brand-block">
            <a
              className="app-site-footer-brand"
              href="/shop"
              aria-label="MedVaidya home"
            >
              <span className="app-site-footer-brand-mark" aria-hidden="true">
                <HeartPulse size={18} />
              </span>
              <strong>MedVaidya</strong>
            </a>
            <p className="app-site-footer-brand-note">
              {t("Pharmacy marketplace · India")}
            </p>
          </div>
          <div className="app-site-footer-brand-actions">
            <nav className="app-site-footer-social-icons" aria-label={t("Social media")}>
              {socialProfiles.map(({ label, href, icon }) => (
                <a
                  key={label}
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={t(`Visit MedVaidya on ${label}`)}
                  title={label}
                >
                  <img src={icon} alt="" aria-hidden="true" />
                </a>
              ))}
            </nav>
            <div className="app-site-footer-support-icons" aria-label="MedVaidya support">
              <a
                href="mailto:support@venkateswaramedical.com"
                aria-label={t("Email MedVaidya support")}
                title={t("Email MedVaidya support")}
              >
                <Mail size={17} aria-hidden="true" />
              </a>
              <a href="tel:112" aria-label={t("Call emergency services at 112")}>
                <Phone size={16} aria-hidden="true" />
                <span>112</span>
              </a>
              <a href="tel:108" aria-label={t("Call ambulance at 108")}>
                <span>108</span>
              </a>
            </div>
          </div>
        </div>
        <div className="app-site-footer-resource-row">
          <section
            className="app-site-footer-downloads"
            aria-labelledby="app-site-footer-download-title"
          >
            <span className="app-site-footer-downloads-icon" aria-hidden="true">
              <Pill size={18} />
            </span>
            <h2 id="app-site-footer-download-title">
              {t("Get the MedVaidya app")}
            </h2>
            <div className="app-site-footer-store-badges">
              <button type="button" disabled aria-label="Apple App Store download unavailable until app release">
                <img
                  src="/images/brand-icons/app-store-badge.svg"
                  alt=""
                  width="120"
                  height="40"
                />
              </button>
              <button type="button" disabled aria-label="Google Play download unavailable until app release">
                <img
                  src="/images/brand-icons/google-play-badge.png"
                  alt=""
                  width="120"
                  height="40"
                />
              </button>
            </div>
            <p>
              <Clock3 size={13} aria-hidden="true" />
              {t("Store downloads will be enabled after the app is released.")}
            </p>
          </section>
          <nav className="app-site-footer-links" aria-label="Site navigation">
            {linkGroups.map(({ title, Icon: GroupIcon, links }) => (
              <details
                className="app-site-footer-group"
                key={title}
                open={!isCompact}
              >
                <summary>
                  <span
                    className="app-site-footer-group-icon"
                    aria-hidden="true"
                  >
                    <GroupIcon size={15} />
                  </span>
                  <h2>{t(title)}</h2>
                </summary>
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
        </div>
        <div className="app-site-footer-bottom">
          <span className="app-site-footer-copyright">
            © {copyrightYear} MedVaidya
          </span>
          <nav className="app-site-footer-legal-links" aria-label={t("Company and legal information")}>
            <a href="/legal.html#about">{t("About us")}</a>
            <span aria-hidden="true">·</span>
            <a href="/legal.html#terms">{t("Terms and conditions")}</a>
            <span aria-hidden="true">·</span>
            <a href="/legal.html#privacy">{t("Privacy Policy")}</a>
          </nav>
        </div>
      </div>
    </footer>
  );
}
