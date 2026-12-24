import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  LayoutDashboard,
  Search,
  Pill,
  FlaskConical,
  BookOpen,
  HeartPulse,
  ShoppingCart,
  Stethoscope,
  MessageSquareHeart,
  Boxes,
  ReceiptText,
  Users,
  Store,
  BarChart3,
  Smartphone,
  LifeBuoy,
  ClipboardList,
} from "lucide-react";
import "../GlobalCommandBar.css";

// Grouped, role-aware destinations. `roles` limits an item to a shell; items
// without `roles` are shown to every visitor. `keywords` improve search without
// changing the visible label.
const commands = [
  {
    group: "Discover & learn",
    id: "shop",
    label: "Discover medicines",
    hint: "/shop",
    href: "/shop",
    Icon: Search,
    keywords: "find pharmacy store nearby price",
  },
  {
    group: "Discover & learn",
    id: "awareness",
    label: "Medicine literacy",
    hint: "/awareness",
    href: "/awareness",
    Icon: BookOpen,
    keywords: "learn myths facts safe disposal",
  },
  {
    group: "Discover & learn",
    id: "orders",
    label: "Requests & cabinet",
    hint: "/orders",
    href: "/orders",
    Icon: ClipboardList,
    keywords: "order request history track",
  },
  {
    group: "My health",
    id: "health",
    label: "Health hub & SOS",
    hint: "/health-hub",
    href: "/health-hub",
    Icon: HeartPulse,
    keywords: "cabinet reminders caregiver report",
  },
  {
    group: "My health",
    id: "account",
    label: "My account & privacy",
    hint: "/account",
    href: "/account",
    Icon: Users,
    keywords: "profile consent delete export",
  },
  {
    group: "Store workspace",
    roles: ["owner", "staff"],
    id: "command-center",
    label: "Pharmacy command center",
    hint: "/command-center",
    href: "/command-center",
    Icon: Store,
    keywords: "dashboard counter pos orders inventory",
  },
  {
    group: "Store workspace",
    roles: ["owner", "staff"],
    id: "store-pos",
    label: "Counter POS (billing)",
    hint: "/command-center?tab=pos",
    href: "/command-center?tab=pos",
    Icon: ShoppingCart,
    keywords: "sell bill gst counter",
  },
  {
    group: "Store workspace",
    roles: ["owner", "staff"],
    id: "store-orders",
    label: "Live orders",
    hint: "/command-center?tab=orders",
    href: "/command-center?tab=orders",
    Icon: ClipboardList,
    keywords: "review prescription pharmacist",
  },
  {
    group: "Store workspace",
    roles: ["owner", "staff"],
    id: "store-inventory",
    label: "Batch & FEFO inventory",
    hint: "/command-center?tab=inventory",
    href: "/command-center?tab=inventory",
    Icon: Boxes,
    keywords: "stock expiry batch fefo",
  },
  {
    group: "Store workspace",
    roles: ["owner", "staff"],
    id: "store-compliance",
    label: "Compliance & GST",
    hint: "/command-center?tab=compliance",
    href: "/command-center?tab=compliance",
    Icon: ReceiptText,
    keywords: "h1 register gst invoice tax",
  },
  {
    group: "Store workspace",
    roles: ["owner", "staff"],
    id: "store-analytics",
    label: "Decision BI & system health",
    hint: "/command-center?tab=analytics",
    href: "/command-center?tab=analytics",
    Icon: BarChart3,
    keywords: "report forecast analytics",
  },
  {
    group: "Store workspace",
    roles: ["owner", "staff"],
    id: "store-inventory-list",
    label: "Medicine inventory list",
    hint: "/store?page=Inventory",
    href: "/store?page=Inventory",
    Icon: Pill,
    keywords: "add edit medicine",
  },
  {
    group: "Store workspace",
    roles: ["owner", "staff"],
    id: "store-profile",
    label: "Store profile",
    hint: "/store?page=Profile",
    href: "/store?page=Profile",
    Icon: Store,
    keywords: "hours address map contact",
  },
  {
    group: "Store workspace",
    roles: ["owner"],
    id: "store-team",
    label: "Team access",
    hint: "/store?page=Team access",
    href: "/store?page=Team%20access",
    Icon: Users,
    keywords: "staff invite permission",
  },
  {
    group: "Store workspace",
    roles: ["owner"],
    id: "store-privacy",
    label: "Privacy & data",
    hint: "/store?page=Privacy & data",
    href: "/store?page=Privacy%20%26%20data",
    Icon: LifeBuoy,
    keywords: "audit retention customer",
  },
  {
    group: "Platform",
    roles: ["platform_admin"],
    id: "admin",
    label: "Platform admin console",
    hint: "/admin",
    href: "/admin",
    Icon: LayoutDashboard,
    keywords: "triage feedback readiness",
  },
  {
    group: "Care & support",
    id: "feedback",
    label: "Share feedback",
    hint: "/store?page=Share feedback",
    href: "/store?page=Share%20feedback",
    Icon: MessageSquareHeart,
    keywords: "support issue idea",
  },
  {
    group: "Care & support",
    id: "teleconsult",
    label: "Consult a doctor (teleconsult)",
    hint: "Health hub",
    href: "/health-hub?tab=care",
    Icon: Stethoscope,
    keywords: "doctor appointment clinic",
  },
  {
    group: "Care & support",
    id: "mobile",
    label: "Mobile app",
    hint: "Install",
    href: "/mobile",
    Icon: Smartphone,
    keywords: "android ios install",
  },
];

const emergencyCommands = [
  {
    group: "Emergency",
    id: "sos-112",
    label: "Call emergency 112",
    hint: "112",
    href: "tel:112",
    Icon: AlertTriangle,
  },
  {
    group: "Emergency",
    id: "sos-108",
    label: "Call ambulance 108",
    hint: "108",
    href: "tel:108",
    Icon: AlertTriangle,
  },
];

function currentRole() {
  const params = new URLSearchParams(window.location.search);
  const role =
    params.get("role") || sessionStorage.getItem("medv-shell-role") || "";
  if (["owner", "staff", "platform_admin"].includes(role)) return role;
  if (window.location.pathname.startsWith("/admin")) return "platform_admin";
  if (
    window.location.pathname.startsWith("/store") ||
    window.location.pathname.startsWith("/command-center")
  )
    return "owner";
  return "customer";
}

export default function GlobalCommandBar() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [role, setRole] = useState("customer");
  const inputRef = useRef(null);

  useEffect(() => {
    function onKeyDown(event) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setQuery("");
        setOpen((current) => !current);
      }
      if (
        event.key === "/" &&
        !["INPUT", "TEXTAREA"].includes(document.activeElement?.tagName)
      ) {
        event.preventDefault();
        setQuery("");
        setOpen(true);
      }
      if (event.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (open) {
      setRole(currentRole());
      setActiveIndex(0);
      window.requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  const roleCommands = useMemo(() => {
    const allowed = [...commands, ...emergencyCommands].filter(
      (command) => !command.roles || command.roles.includes(role),
    );
    return allowed;
  }, [role]);

  const visible = roleCommands.filter((command) =>
    `${command.label} ${command.hint} ${command.keywords || ""}`
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );

  const grouped = useMemo(() => {
    const sections = [];
    for (const command of visible) {
      const existing = sections.find(
        (section) => section.group === command.group,
      );
      if (existing) existing.items.push(command);
      else sections.push({ group: command.group, items: [command] });
    }
    return sections;
  }, [visible]);

  useEffect(() => {
    if (!open) return undefined;
    function onListKeyDown(event) {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setActiveIndex((current) => Math.min(visible.length - 1, current + 1));
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        setActiveIndex((current) => Math.max(0, current - 1));
      } else if (event.key === "Enter" && visible[activeIndex]) {
        event.preventDefault();
        window.location.href = visible[activeIndex].href;
        setOpen(false);
      }
    }
    window.addEventListener("keydown", onListKeyDown);
    return () => window.removeEventListener("keydown", onListKeyDown);
  }, [open, visible, activeIndex]);

  if (!open) return null;

  let itemIndex = -1;

  return (
    <div
      className="global-command-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) setOpen(false);
      }}
    >
      <section
        className="global-command-bar"
        role="dialog"
        aria-modal="true"
        aria-label="Global command palette"
      >
        <label>
          <Search size={18} aria-hidden="true" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActiveIndex(0);
            }}
            placeholder="Search pages, store tools, or actions"
            aria-label="Search pages, store tools, or actions"
          />
          <kbd>Esc</kbd>
        </label>
        <div
          className="global-command-results"
          role="listbox"
          aria-label="Command results"
        >
          {grouped.map((section) => (
            <div
              className="global-command-group"
              key={section.group}
              role="group"
              aria-label={section.group}
            >
              <span className="global-command-group-label">
                {section.group}
              </span>
              {section.items.map(({ id, label, hint, href, Icon }) => {
                itemIndex += 1;
                const index = itemIndex;
                return (
                  <a
                    key={id}
                    href={href}
                    role="option"
                    aria-selected={activeIndex === index}
                    className={activeIndex === index ? "is-active" : ""}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => setOpen(false)}
                  >
                    <Icon size={18} aria-hidden="true" />
                    <span>
                      <strong>{label}</strong>
                      <small>{hint}</small>
                    </span>
                  </a>
                );
              })}
            </div>
          ))}
          {visible.length === 0 && (
            <p>No matching destination. Try “inventory”, “orders”, or “SOS”.</p>
          )}
        </div>
        <footer className="global-command-footer">
          <span>
            <kbd>↑</kbd>
            <kbd>↓</kbd> move
          </span>
          <span>
            <kbd>Enter</kbd> open
          </span>
          <span>
            <kbd>Ctrl/Cmd</kbd> + <kbd>K</kbd> toggle
          </span>
          <span>
            <kbd>/</kbd> search
          </span>
        </footer>
      </section>
    </div>
  );
}
