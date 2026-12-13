# Design System and Prototype

Status: Approved by product owner, 2026-12-07.

The existing application already uses a calm green/off-white pharmacy palette.
This proposal aligns future customer, care, and operations screens around a
teal-led extension without replacing existing screens in this phase. Branding,
copy, and assets remain original.

## Design tokens

| Token | Value | Use |
|---|---|---|
| Brand primary | `#0F766E` | Primary actions, active navigation, links |
| Brand dark | `#115E59` | Hover/pressed states and high-emphasis text |
| Page background | `#F7F8F6` | Main canvas |
| Surface | `#FFFFFF` | Cards, fields, dialogs |
| Primary text | `#1F2D2A` | Headings and body copy |
| Secondary text | `#4B5D57` | Supporting copy |
| Border | `#C9D6D0` | Card and form boundaries |
| Success | `#17663A` | Verified/completed states with text/icon |
| Warning | `#854D0E` | Review/expiring states with text/icon |
| Error | `#A12622` | Blocked/failed states with text/icon |
| Information | `#1D4ED8` | Neutral informational state |
| Spacing | 4, 8, 12, 16, 24, 32, 40, 48 px | 4-point spacing scale |
| Radius | 8, 12, 16 px | Fields, cards, and large panels |
| Type scale | 12, 14, 16, 20, 24, 32 px | Caption through page title |
| Body font | `Inter, "Noto Sans", "Noto Sans Telugu", system-ui, sans-serif` | Use local/system fonts; no remote font request in prototype |

These are starting tokens, not a contrast certification. Verify foreground and
background combinations against WCAG 2.2 AA in implementation; never rely on
color alone for medicine status, Rx/OTC state, or safety outcomes.

## Clinical trust implementation

- Bundle Atkinson Hyperlegible for Latin text and Noto Sans Telugu, Devanagari,
  Tamil, and Kannada for Indic scripts. No remote font request is required at
  runtime.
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

- **Buttons and icon buttons:** minimum 48 by 48 CSS pixels; clear focus,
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

The customer storefront and owner workspace use the operating-system color
preference until a user explicitly selects light or dark mode. Persisted user
selection takes precedence over later operating-system changes. Functional
controls use at least 48 by 48 CSS pixels where the layout permits; content
text should remain readable at browser zoom and must not be reduced to fit.

## Adapted design references

The local `design-md/` collection is a source of general layout and interaction
ideas, not a pharmacy design system. The app keeps its existing original
teal/green palette and product-specific tokens rather than adopting another
brand's identity or the separate blue starter palette.

Patterns suitable for the current product are applied to existing flows:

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
- Customer navigation now uses the selected accent in desktop categories,
  page tabs, mobile navigation, and search focus. Redundant shortcut cards that
  duplicated these destinations on every page are removed; page links remain
  grouped under their category, and customer category navigation no longer
  shows page-count badges.
- Dark mode keeps the selected Sage, Ocean, Berry, or Amber accent across
  storefront, location, and workspace screens instead of replacing every
  palette with lavender. Dark surfaces remain neutral; accent-on-page and
  primary-button text contrast were checked at 6.3:1 or better for these
  palettes.
- On narrow customer screens, the search field and action are 48px high, and
  the accessibility, theme, and palette controls retain separate 48px targets
  without overlapping at 320px. The search row gives those controls a 50px
  outer box, and prototype boundary badges stay grouped above the role selector
  when the available width is constrained.
- Pharmacy-detail tabs stay limited to populated medicine data. Categories
  appear only when the pharmacy has categorized listings; lab services remain
  out of the tab set until participating providers supply those listings.
- Typography stays with the existing local/system and Indic-script-aware font
  stacks. The references' useful hierarchy and spacing patterns are adapted
  without adding proprietary or remotely fetched fonts.
- Existing safety and consent copy, dark-mode support, Indian-language font
  fallbacks, larger-text controls, and text-plus-status treatments remain the
  source of truth for the screens that already use them.

Do not add a prescription-upload flow, pharmacist verification trail,
substitute comparison, medicine batch/expiry claims, or live delivery map/ETA
until the relevant product workflow and trusted data source exist. In
particular, customer order timelines must not imply live tracking. Keep
illustrative or demo-only content visibly identified as such.

## Accessibility and responsive behavior

- Target WCAG 2.2 AA; verify text contrast at 4.5:1 for normal text and 3:1 for
  large text and controls.
- Support keyboard-only navigation, visible focus, semantic headings/regions,
  screen-reader labels, zoom/reflow, and non-color state cues.
- Respect `prefers-reduced-motion` and `prefers-color-scheme`; keep dark-mode
  colors independently contrast-tested.
- Keep core flows usable at 320 CSS px, with large touch targets and no
  horizontal scrolling except labelled tab/navigation strips.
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
