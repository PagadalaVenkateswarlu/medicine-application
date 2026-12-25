import { useEffect, useState } from "react";
import {
  ArrowUpToLine,
  BookOpen,
  CircleHelp,
  Clock3,
  Facebook,
  HeartPulse,
  Instagram,
  Linkedin,
  Mail,
  MapPin,
  Package,
  Phone,
  Pill,
  Send,
  ShieldCheck,
  Youtube,
} from "lucide-react";
import { useLocalization } from "../../lib/localization";
import "./SiteFooter.css";

const copyrightYear = new Date().getFullYear();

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
      ["About MedVaidya", "/compliance.html"],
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

const socialDestinations = [
  { label: "Facebook", Icon: Facebook },
  { label: "Instagram", Icon: Instagram },
  { label: "X", mark: "X" },
  { label: "LinkedIn", Icon: Linkedin },
  { label: "YouTube", Icon: Youtube },
  { label: "Telegram", Icon: Send },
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
        <p className="app-site-footer-intro">
          {t(
            "Find participating pharmacies, compare their listed medicines, and send a request to a selected store. Availability and prices can change; confirm the exact product and strength with the pharmacy. MedVaidya does not provide medical advice.",
          )}
        </p>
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
            <div
              className="app-site-footer-social-icons"
              role="group"
              aria-label="Social profiles not configured"
            >
              {socialDestinations.map(({ label, mark, Icon }) => (
                <button key={label} type="button" disabled
                  title={`${label} profile link is not configured`}
                  aria-label={`${label} profile link is not configured`}
                >
                  {Icon ? (
                    <Icon size={17} aria-hidden="true" />
                  ) : (
                    <span aria-hidden="true">{mark}</span>
                  )}
                </button>
              ))}
            </div>
            <div
              className="app-site-footer-support-icons"
              aria-label="MedVaidya support"
            >
              <a
                href="mailto:support@venkateswaramedical.com"
                aria-label="Email MedVaidya support"
                title="Email MedVaidya support"
              >
                <Mail size={17} aria-hidden="true" />
              </a>
              <a href="tel:112" aria-label="Call emergency services">
                <Phone size={16} aria-hidden="true" />
                <span>112</span>
              </a>
              <a href="tel:108" aria-label="Call ambulance at 108">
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
          <p>
            {t(
              "Pharmacy listings, stock, and prices are supplied by participating stores and may change. Confirm details directly with the pharmacy. This service does not provide medical advice.",
            )}
            {" · "}
            {t("No online payment")}
          </p>
          <button
            type="button"
            className="app-site-footer-top"
            onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
          >
            <ArrowUpToLine size={15} aria-hidden="true" />
            <span>{t("Back to top")}</span>
          </button>
        </div>
      </div>
    </footer>
  );
}
