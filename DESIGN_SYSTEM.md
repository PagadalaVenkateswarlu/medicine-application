# Design System and Prototype

Status: Approved by product owner, 2026-12-07.

The customer experience uses a calm clinical-teal palette and five task-focused
destinations. The owner workspace groups existing operations into five
workspaces. These are navigation and presentation changes; established APIs,
authorization, and consent gates remain the source of truth. Branding, copy,
and assets remain original.

## Design tokens

| Token | Value | Use |
|---|---|---|
| Brand primary | `#0F766E` | Primary actions, active navigation, links |
| Brand dark | `#115E59` | Hover/pressed states and high-emphasis text |
| Brand highlight | `#10B981` | Mark details and mint accents |
| Soft surface | `#F0FDFA` | Highlighted clinical surfaces |
| AI accent | `#4F46E5` / `#EEF2FF` | Consented AI surfaces only |
| Page background | `#F8FAFC` | Main canvas |
| Surface | `#FFFFFF` | Cards, fields, dialogs |
| Primary text | `#0F172A` | Headings and body copy |
| Secondary text | `#475569` | Supporting copy |
| Border | `#E2E8F0` | Card and form boundaries |
| Success | `#047857` | Verified/completed states with text/icon |
| Warning | `#B45309` | Review/expiring states with text/icon |
| Error | `#B91C1C` | Blocked/failed states with text/icon |
| Information | `#1D4ED8` | Neutral informational state |
| Demo | `#475569` / `#F1F5F9` | Synthetic or demo-only information |
| Spacing | 4, 8, 12, 16, 24, 32, 40, 48 px | 4-point spacing scale |
| Radius | `12px` cards/panels; `10px` controls | Cards, fields, buttons, and panels |
| Type scale | 12, 14, 16, 20, 24, 32 px | Caption through page title |
| Display font | `Plus Jakarta Sans` | Headings, bundled locally |
| Body/numeric font | `Atkinson Hyperlegible` | Body text, medicines, and numbers |
| Indic fallbacks | Noto Sans Telugu, Devanagari, Tamil, Kannada | Script-specific local fonts |

The shared tokens live in `src/styles/tokens.css` and are imported by
`src/index.css`. Tailwind CSS 4 is configured through `@tailwindcss/vite` and
the CSS-first `@import "tailwindcss"` entry; this project intentionally does
not add a v3 `tailwind.config.js`, PostCSS, or Autoprefixer pipeline. Tailwind 4's
Vite integration handles the build pipeline. The UI foundation uses `clsx` and
`tailwind-merge` for safe class composition, Lucide for icons, Framer Motion for
reduced-motion-aware drawer/sheet transitions, Radix UI for accessible
headless controls, and Recharts for data supplied by real application records.
Charts must not invent clinical, inventory, or demand values.

The geometric teal-and-emerald shield/cross/pulse mark is implemented in
`src/components/ui/BrandMark.jsx`, used by the existing `MedVBrand`
header/shell component and offline SOS card, and mirrored in `public/medv.svg`
for the web favicon. The wordmark remains MedVaidya; the store name is
available to assistive technology as Venkateswara Medical Store.

Text and control contrast must be checked against WCAG 2.2 AAA where applicable;
this is not a claim of full-app accessibility certification. Never rely on
color alone for medicine status, Rx/OTC state, or safety outcomes.

## Clinical trust implementation

- Bundle Atkinson Hyperlegible, Plus Jakarta Sans, and Noto Sans Telugu,
  Devanagari, Tamil, and Kannada locally; font use does not require a remote
  runtime request.
- High-contrast and 80–200% text-size preferences are restored before React
  hydration and persist in local storage. Signed-in customer preferences also
  sync to `customer_accessibility_preferences`.
- Standardized clinical severity badges use text plus shape/color:
  `Safe / Verified`, `Pharmacist Review`, `Interaction Warning`, and
  `Emergency 112`. Emergency text is always paired with immediate 112/108
  guidance and never treated as an app-generated clearance.
- `/shop` pre-checkout uses the existing polypharmacy, renal/biomarker,
  duplicate-salt, and generic/Jan Aushadhi review endpoints. It is a
  pharmacist-review aid and must not enable autonomous dispensing or
  substitution.

## Component contract

- Shared UI primitives are exported from `src/components/ui/index.js`:
  `AppShell`, `BrandMark`, `Card`, `StatCard`, `StatusBadge`, `SafetyBanner`,
  `SlideOverDrawer`, `BottomSheet`, `EmptyState`, `SkeletonCard`, and
  `ToastProvider`. Radix wrappers provide tabs, switches, tooltips, and
  dropdown menus. The shell and toast region are mounted at the application
  root; the remaining components are available for incremental migration of
  existing screens, not a claim that every legacy screen has been rewritten.
- `StatCard` renders an optional sparkline only when a caller supplies at least
  two numeric data points; it has no generated/demo default values.
- Drawer and bottom-sheet overlays use Radix Dialog for focus management and
  Framer Motion for transitions, with reduced-motion preferences respected and
  safe-area spacing for mobile WebViews.
- **Buttons and icon buttons:** minimum 44px desktop and 48px mobile; clear focus,
  disabled, loading, and destructive states; accessible name for icon-only
  actions.
- **Fields and OTP input:** visible persistent labels, clear validation text,
  keyboard and screen-reader grouping, paste support, and no secret in logs.
- **Search and product card:** state selected service area; show exact
  catalogue source and strength; never imply an unverified substitute.
- **Rx/OTC and safety status:** text plus icon/shape; unknown classification is
  not visually styled as safe.
- **Bill summary:** item totals, MRP comparison, fees/taxes, savings, and final
  amount have explicit labels; mock totals are not payable.
- **Order timeline:** status text, time, source, and next action; no fabricated
  live tracking or ETA.
- **Doctor card and slot picker:** label demo providers/availability as mock
  until verified provider data and booking integrations exist.
- **Consent row:** separate purpose, plain-language use, unchecked by default,
  with a concise withdrawal path.
- **AI label:** visible `AI-assisted` disclosure, source citation, confidence
  or handoff state, and “why this is shown” explanation.
- **Bottom sheet, toast, skeleton, empty, error, offline, and
  not-serviceable states:** keyboard-operable, announced where appropriate,
  and provide a safe retry or exit path.
- **Entry points:** describe concrete pharmacy tasks, distinguish configured
  sign-in from local demo access, and explain why an unavailable action is
  disabled. Demo role choices must be visibly synthetic and must not resemble
  production accounts.
- **Illustrative previews:** label them as previews and avoid invented sales,
  stock, clinical, provider, or licensing metrics.
- **Customer Health Hub:** prioritize pharmacy requests and personal records;
  present consultations, labs, payments, and delivery as mock workflows unless
  the relevant provider and operational review are complete.
- **Customer navigation:** five task-focused hubs—Discover, Orders & Pay, My
  Cabinet, Care & AI Hub, and Account & Privacy. Care & AI Hub uses five
  URL-addressable sections: Family Caregiver, Diagnostic Labs & Biomarkers,
  ABDM Vault & Clinic QR, Insurance & Consults, and AI Care Copilot.
- **Owner navigation:** five workspaces—Counter & Orders, Inventory & FEFO,
  H1 & Safety Logs, Forecast & AI, and Store Profile. Existing operations stay
  store-scoped and retain their existing API permissions.
- **Structured records:** inventory, customer order status, private cabinet
  summaries, home-device readings, and stored biomarker records use horizontally
  scrollable tables on narrow screens. Detailed cabinet safety checks and photo
  actions remain available in an expandable record section.
- **Generic listing comparisons:** show the selected catalog listing beside
  exact generic matches and any configured Jan Aushadhi price-index records.
  Raw price differences are explicitly not pack-size-normalized and do not
  recommend substitution.
- **Batch inventory:** owner inventory accepts the existing batch-number and
  batch-expiry API fields. Unrecorded values stay explicitly unrecorded; a
  catalogue item is not proof that every physical pack belongs to that batch.
- **Payment preference selector:** payment-brand choices are a local preference
  only. They are not submitted to the API, do not collect credentials, and do
  not activate UPI, cards, netbanking, COD, payment collection, or fulfillment.
- **Payment and fulfillment status:** customer checkout is a pharmacy request,
  not an order reservation or payment collection. UPI/card checkout, COD
  fulfillment, and customer shipment telemetry are not connected; the UI must
  state these limits rather than imply an enabled payment or live delivery.

The customer storefront and owner workspace use the operating-system color
preference until a user explicitly selects light or dark mode. The shared
document theme and palette tokens synchronize storefront, care, and pharmacy
workspace screens. Persisted user selection takes precedence over later
operating-system changes. Functional
controls use at least 48 by 48 CSS pixels where the layout permits; content
text should remain readable at browser zoom and must not be reduced to fit.

## Adapted design references

The local `design-md/` collection is a source of general layout and interaction
ideas, not a pharmacy design system. The app keeps its existing original
teal/green palette and product-specific tokens rather than adopting another
brand's identity or the separate blue starter palette.

Patterns suitable for the current product are applied to existing flows. The
review referenced [Material Design 3 color roles](https://m3.material.io/styles/color/system/overview),
[WCAG 2.2 contrast guidance](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html),
and [Shopify Polaris' shared component approach across app surfaces](https://shopify.dev/docs/api/polaris).
These inform token consistency and interaction hierarchy only; no external
brand assets, code, or proprietary styling is copied.

- Marketplace information hierarchy draws on Airbnb/Shopify; restrained
  semantic surfaces and segmented tabs on Notion; typographic hierarchy on
  Apple; and structured service/admin patterns on Intercom/IBM. These are
  layout and interaction references only, not a source for brand assets,
  proprietary fonts, or copied palettes.
- The consented medicine-reminder view groups reminders by morning, afternoon,
  and night. Period markers make those groups easier to scan; displayed times
  and refill estimates use tabular numerals. This remains a personal tracking
  aid, not a prescribed-dose schedule or medical recommendation.
- Customer pharmacy and medicine listings use restrained accent edges,
  neutral surfaces, clearer spacing, and aligned numeric prices. This adapts
  marketplace-card and soft-surface patterns without copying reference-brand
  colors, fonts, or assets; the existing Sage/Ocean/Berry/Amber palette choices
  continue to control the accent.
- Customer navigation uses five clear destinations—Discover, Orders & Pay,
  My Cabinet, Care & AI Hub, and Account & Privacy—with desktop top navigation
  and a fixed mobile bottom bar. Care and record tools use URL-synchronized
  section tabs and progressive disclosure.
- Dark mode keeps the selected Sage, Ocean, Berry, or Amber accent across
  storefront, location, care, and workspace screens. Dark surfaces use a
  shared neutral navy/slate scale instead of screen-specific greens or purple.
  Primary-button text contrast for the four selected light palettes measures
  at least 5.4:1; the selected dark palette combinations measure at least
  8.6:1. This is a token-level check, not full-app accessibility certification.
- Customer screens use 44px desktop and 48px mobile actions, and
  the accessibility, theme, and palette controls retain separate 48px targets
  without overlapping at 320px. The search row gives those controls a 50px
  outer box, and prototype boundary badges stay grouped above the role selector
  when the available width is constrained.
- Pharmacy-detail tabs stay limited to populated medicine data. Categories
  appear only when the pharmacy has categorized listings; lab services remain
  out of the tab set until participating providers supply those listings.
- Typography uses bundled Plus Jakarta Sans headings and Atkinson Hyperlegible
  body/numeric text with local Indic script fallbacks.
- Existing safety and consent copy, dark-mode support, Indian-language font
  fallbacks, larger-text controls, and text-plus-status treatments remain the
  source of truth for the screens that already use them.

Do not add a prescription-upload flow, pharmacist verification trail,
unverified substitute comparison, or live delivery map/ETA until the relevant
product workflow and trusted data source exist. Show batch and expiry only when
the existing API supplies those values; do not infer them from a catalogue
record. In
particular, customer order timelines must not imply live tracking. Keep
illustrative or demo-only content visibly identified as such.

## Accessibility and responsive behavior

- Target WCAG 2.2 AA; verify text contrast at 4.5:1 for normal text and 3:1 for
  large text and controls.
- Support keyboard-only navigation, visible focus, semantic headings/regions,
  screen-reader labels, zoom/reflow, and non-color state cues.
- Respect `prefers-reduced-motion` and `prefers-color-scheme`; keep dark-mode
  colors independently contrast-tested.
- At mobile widths and 120–200% text-size settings, header preferences reflow
  and the labelled customer destination bar becomes horizontally scrollable so
  controls and labels do not get compressed or clipped.
- Keep core flows usable at 320 CSS px, with large touch targets and no
  horizontal scrolling except labelled tab/navigation strips.
- Keep the floating pharmacy-support panel separate from page content: align it
  to the viewport edge, cap it at 390 CSS px, and leave at least 12px of
  viewport gutter (including narrow screens and safe-area insets). It must not
  inherit full-width page-section sizing or create horizontal page overflow.
- Use loading, empty, error, offline, and not-serviceable states on every
  network-backed screen. Avoid fake success when a provider is unavailable.

## Clickable prototype

The standalone [Phase 0 prototype](public/phase0-prototype.html) presents these
10 original, responsive concepts:

1. Phone sign-in and purpose consent.
2. Customer home and location choice.
3. Catalogue and nearby discovery.
4. Product detail and safety status.
5. Prescription upload and pharmacist-review state.
6. One-page cart/checkout summary.
7. Order status timeline.
8. Consult booking.
9. Lab booking and health-record timeline.
10. Pharmacy operations and pharmacist queue.

All data is synthetic and clearly marked `MOCK`. Navigation is local only.
There is no API call, OTP delivery, file upload, prescription submission,
booking, pharmacist approval, payment, or real order creation. This prototype
is a design artifact, not a production feature or medical source.
