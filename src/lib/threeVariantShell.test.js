import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'

test('customer dashboard uses one compact tab set and keeps mobile safe-area layout', async () => {
  const [shell, shellCss, navigation, navigationCss, storefront] = await Promise.all([
    readFile(new URL('../components/layout/AppShell.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../components/layout/AppShell.css', import.meta.url), 'utf8'),
    readFile(new URL('../components/BottomNav.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../Storefront.css', import.meta.url), 'utf8'),
    readFile(new URL('../Storefront.jsx', import.meta.url), 'utf8'),
  ])
  for (const href of ['/shop', '/shop?page=pharmacies', '/orders', '/cabinet', '/health-hub', '/account']) {
    assert.ok(navigation.includes(`href: '${href}'`), `navigation should link to ${href}`)
  }
  for (const destination of ['Shop', 'Pharmacies', 'Orders', 'Cabinet', 'Health', 'Account']) {
    assert.match(navigation, new RegExp(`label: '${destination}'`))
  }
  assert.match(navigation, /className="unified-mobile-tabbar"/)
  assert.match(shell, /showCustomerNavigation && isCompactViewport && <BottomNav \/>/)
  assert.doesNotMatch(storefront, /<BottomNav/)
  assert.doesNotMatch(storefront, /ConsumerRouteTabs|storefront-route-nav/)
  assert.match(storefront, /href="\/health-hub\?view=dashboard"/)
  assert.match(shell, /window\.Capacitor\?\.isNativePlatform/)
  assert.match(shell, /aria-pressed=\{theme === 'dark'\}/)
  assert.match(storefront, /storefront-header-back/)
  assert.doesNotMatch(storefront, /storefront-scroll-ribbon/)
  const customerHeaderStart = storefront.indexOf('<header className={`storefront-header')
  const customerHeaderEnd = storefront.indexOf('</header>', customerHeaderStart)
  const homeRowIndex = storefront.indexOf('className="storefront-header-home-row"', customerHeaderEnd)
  assert.ok(customerHeaderStart >= 0 && customerHeaderEnd > customerHeaderStart && homeRowIndex > customerHeaderEnd)
  assert.doesNotMatch(storefront.slice(customerHeaderStart, customerHeaderEnd), /className="storefront-header-back"/)
  assert.match(shellCss, /app-language-selector/)
  assert.match(shellCss, /env\(safe-area-inset-bottom\)/)
  assert.match(shellCss, /overflow: hidden/)
  assert.match(shellCss, /\.unified-mobile-tabbar a\.is-active/)
  assert.doesNotMatch(navigationCss, /storefront-route-nav/)
})

test('unified shell provides authenticated role tabs and minimal logged-out controls', async () => {
  const [shell, shellCss, app, appCss, accessibility, accessibilityCss] = await Promise.all([
    readFile(new URL('../components/layout/AppShell.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../components/layout/AppShell.css', import.meta.url), 'utf8'),
    readFile(new URL('../App.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../App.css', import.meta.url), 'utf8'),
    readFile(new URL('../AccessibilityControls.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../AccessibilityControls.css', import.meta.url), 'utf8'),
  ])
  for (const destination of ['Shop & Compare', 'My Orders', 'Health Hub', 'Account & Privacy']) {
    assert.match(shell, new RegExp(`label: '${destination}'`))
  }
  for (const destination of ['Counter POS', 'Online Orders', 'Batch Inventory', 'Compliance & GST', 'Store Insights']) {
    assert.match(shell, new RegExp(`label: '${destination}'`))
  }
  assert.match(shell, /Icon: ShoppingCart/)
  assert.match(shell, /Icon: ClipboardList/)
  assert.match(shell, /Icon: Pill/)
  assert.match(shell, /Icon: ShieldCheck/)
  assert.match(shell, /Icon: BarChart3/)
  assert.match(shell, /authenticated = Boolean\(user && \(user\.emailVerified === true \|\| user\.phoneNumber \|\| isDevAuthUser\(user\)\)\)/)
  assert.match(shell, /showCustomerNavigation = isConsumerShell && authenticated && \(role === undefined \|\| role === 'customer'\)/)
  assert.match(shell, /showCustomerNavigation && !isCompactViewport/)
  assert.match(shell, /showCustomerNavigation && isCompactViewport && <BottomNav \/>/)
  assert.match(shellCss, /@media \(min-width: 701px\) and \(max-width: 767px\) \{\s*\.unified-mobile-tabbar \{\s*display: flex;/)
  assert.match(shell, /gridTemplateColumns: 'auto minmax\(0, 1fr\)'/)
  assert.match(shell, /const publicDestinations = \[[\s\S]*label: 'Medicines'[\s\S]*label: 'Health Conditions'[\s\S]*\]/)
  assert.match(shell, /!authenticated && !hideConsumerHeader && \([\s\S]*publicDestinations\.map[\s\S]*href="\/account#customer-account"[\s\S]*t\('Sign In'\)/)
  assert.match(app, /<OwnerStaffNavigation[\s\S]*?role=\{authRole\}[\s\S]*?canAccessPage=\{\(page\) => staffCanAccessPage\(page, staffPermissions\)\}/)
  assert.match(app, /if \(!signedIn\) return/)
  assert.doesNotMatch(app, /auth-minimal-topbar/)
  assert.doesNotMatch(app, /<aside className="sidebar">/)
  assert.match(app, /<LanguageSelector compact \/>/)
  assert.match(app, /<AccessibilityControls compact shellControls \/>/)
  assert.match(app, /href="tel:112"/)
  assert.match(app, /href="tel:108"/)
  assert.match(accessibility, /textScale}%/)
  assert.match(accessibility, /aria-label=\{t\('High contrast'\)\}/)
  assert.match(accessibilityCss, /\.accessibility-shell-contrast/)
  assert.match(shell, /height: 56/)
  assert.match(shell, /height: 44/)
  assert.match(shellCss, /env\(safe-area-inset-bottom\)/)
  assert.match(appCss, /\.app-shell-primary-nav/)
})

test('customer dashboard exposes shared search and accessible controls on interior pages', async () => {
  const [storefront, accessibility, visualPolish] = await Promise.all([
    readFile(new URL('../Storefront.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../AccessibilityControls.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../VisualPolish.css', import.meta.url), 'utf8'),
  ])
  assert.match(storefront, /activeStorefrontPage !== 'home' && <div className="storefront-header-location-wrap"/)
  assert.match(storefront, /activeStorefrontPage !== 'home' && <form className="storefront-header-search-bar"/)
  assert.match(storefront, /disabled=\{busy\}/)
  assert.match(storefront, /if \(!account\) \{\s*openCustomerAccount\(\)/)
  assert.match(storefront, /AI catalog matching requires a customer account/)
  assert.doesNotMatch(storefront, /<AccessibilityControls compact \/>/)
  assert.doesNotMatch(storefront, /<LanguageSelector compact \/>/)
  assert.match(storefront, /<CustomerThemeControls/)
  assert.match(storefront, /storeId: store\.id,/)
  assert.match(storefront, /const checkoutStoreId = checkoutPreview\?\.storeId/)
  assert.match(storefront, /setPopupStoreId\(checkoutStoreId\)/)
  assert.match(accessibility, /accessibility-controls-zoom/)
  const locationIndex = storefront.indexOf('className="storefront-header-location-wrap"')
  const searchIndex = storefront.indexOf('className="storefront-header-search-bar"')
  const actionsIndex = storefront.indexOf('className={`storefront-header-actions')
  assert.ok(locationIndex >= 0 && locationIndex < searchIndex && searchIndex < actionsIndex)
  assert.match(visualPolish, /@media \(min-width: 981px\) and \(max-width: 1439px\) \{\s*\.storefront-page\.storefront-customer-marketplace \.storefront-header-has-global-search \{\s*display: grid;\s*width: 100%;\s*min-width: 0;/)
  assert.match(visualPolish, /accessibility-controls\.accessibility-controls-compact \{\s*width: 111px;/)
  const midHeaderStart = visualPolish.indexOf('@media (min-width: 981px) and (max-width: 1439px)')
  const wideHeaderStart = visualPolish.indexOf('@media (min-width: 1440px)')
  const midHeaderCss = visualPolish.slice(midHeaderStart, wideHeaderStart)
  assert.match(midHeaderCss, /width: 100%;\s*min-width: 0;\s*margin-inline: 0;\s*padding-inline: 8px;/)
  assert.match(midHeaderCss, /grid-template-columns: 140px 160px minmax\(184px, 1fr\) 464px;/)
  assert.match(midHeaderCss, /@media \(min-width: 981px\) and \(max-width: 1319px\)/)
  assert.match(midHeaderCss, /storefront-header-preferences \{\s*box-sizing: border-box;\s*width: 277px;\s*min-width: 277px;\s*flex: 0 0 277px;/)
  assert.match(midHeaderCss, /grid-template-areas:\s*"brand location actions"\s*"search search search";/)
  const wideHeaderCss = visualPolish.slice(visualPolish.indexOf('@media (min-width: 1440px)'))
  assert.match(wideHeaderCss, /grid-template-columns: max-content max-content minmax\(280px, 1fr\) max-content;/)
  assert.match(wideHeaderCss, /gap: 8px;/)
  assert.match(visualPolish, /storefront-header-home-row \.storefront-header-back \{\s*min-height: 40px;/)
  assert.match(visualPolish, /storefront-header-has-global-search \.storefront-header-search-input-wrap > input \{\s*border: 0;\s*border-radius: 0;\s*background: transparent;/)
})

test('consumer Back row, language menu, and location landing align across shared routes', async () => {
  const [shell, shellCss, languageSelector, languageCss, awareness, health, storefrontCss] = await Promise.all([
    readFile(new URL('../components/layout/AppShell.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../components/layout/AppShell.css', import.meta.url), 'utf8'),
    readFile(new URL('../LanguageSelector.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../LanguageSelector.css', import.meta.url), 'utf8'),
    readFile(new URL('../pages/MedicineAwarenessHub.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../pages/HealthHubDashboard.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../Storefront.css', import.meta.url), 'utf8'),
  ])
  const shellHeaderEnd = shell.indexOf('</header>')
  const backRowIndex = shell.indexOf('className="unified-consumer-back-row"', shellHeaderEnd)
  assert.ok(shellHeaderEnd >= 0 && backRowIndex > shellHeaderEnd)
  const mobileShellStart = shell.indexOf('showCustomerNavigation && isCompactViewport && <BottomNav />')
  assert.ok(mobileShellStart > backRowIndex)
  assert.match(shellCss, /\.unified-consumer-header \.storefront-language-menu \{\s*top: calc\(100% \+ 66px\);/)
  assert.match(languageSelector, /import '\.\/LanguageSelector\.css'/)
  assert.match(languageCss, /\.storefront-language-menu \{\s*position: absolute;[\s\S]*?max-height: min\(320px, 45vh\);[\s\S]*?overflow-y: auto;/)
  assert.doesNotMatch(awareness, /awareness-back|goBackInApp/)
  assert.doesNotMatch(health, /health-hub-back|goBackInApp/)
  assert.match(storefrontCss, /#root \.storefront-page:has\(\.storefront-location-landing\) \.storefront-header\.storefront-header-location-only \{\s*width: 100%;\s*max-width: none;\s*margin-inline: 0;/)
})

test('storefront Back uses history and the signed-out shell offers nearby shops', async () => {
  const [storefront, shell] = await Promise.all([
    readFile(new URL('../Storefront.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../components/layout/AppShell.jsx', import.meta.url), 'utf8'),
  ])
  const backHandlerStart = storefront.indexOf('function goBackFromCurrentPage()')
  const backHandlerEnd = storefront.indexOf('function returnToPharmacyDirectory()', backHandlerStart)
  const backHandler = storefront.slice(backHandlerStart, backHandlerEnd)
  assert.match(backHandler, /goBackInApp\(\{ fallback: '\/shop' \}\)/)
  assert.doesNotMatch(backHandler, /navigateStorefrontPage\('home'\)/)
  assert.doesNotMatch(backHandler, /navigateStorefrontPage\('care'\)/)
  assert.match(storefront, /appView: true,\s*tab: page,\s*workspace: null/)
  assert.match(storefront, /<span>\{t\('Back'\)\}<\/span>/)
  assert.match(storefront, /account && activeStorefrontPage === 'home'\s*\? <a className="storefront-brand"/)
  assert.match(storefront, /\{account && <header className="storefront-header storefront-header-location-only">/)
  assert.doesNotMatch(storefront, /CustomerSignInButton|storefront-customer-signin/)
  assert.match(storefront, /activeStorefrontPage !== 'home' && <div className="storefront-header-home-row">/)
  assert.match(storefront, /activeStorefrontPage === 'home' \? t\('Good health starts close to home\.'\) : t\('Choose your search location'\)/)
  assert.match(shell, /!authenticated && !hideConsumerHeader && \([\s\S]*<a className="unified-brand" href="\/shop"/)
  assert.match(shell, /const publicDestinations = \[[\s\S]*label: 'Medicines'[\s\S]*label: 'Health Conditions'[\s\S]*\]/)
  assert.match(shell, /!authenticated && !hideConsumerHeader && \([\s\S]*publicDestinations\.map[\s\S]*href="\/account#customer-account"[\s\S]*t\('Sign In'\)/)
})

test('pharmacy category and subcategory rows scroll horizontally with product imagery', async () => {
  const [storefront, storefrontCss] = await Promise.all([
    readFile(new URL('../Storefront.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../Storefront.css', import.meta.url), 'utf8'),
  ])
  assert.match(storefront, /Medicine subcategories/)
  assert.match(storefront, /variant="category"/)
  assert.match(storefrontCss, /\.storefront-store-category-tabs \{\s*display: flex;\s*flex-wrap: nowrap;/)
  assert.match(storefrontCss, /\.storefront-subcategory-grid \{\s*display: flex;/)
  assert.match(storefrontCss, /\.storefront-subcategory-grid \{\s*[^}]*overflow-x: auto;/)
})

test('compact shared footer does not advertise payment options that are not enabled', async () => {
  const [storefront, footer] = await Promise.all([
    readFile(new URL('../Storefront.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../components/layout/SiteFooter.jsx', import.meta.url), 'utf8'),
  ])
  assert.doesNotMatch(storefront, /PaymentMethodTiles mode="footer"/)
  assert.match(footer, /No online payment/)
})

test('consumer website footer exposes existing and added customer feature links', async () => {
  const [shell, footer, footerCss] = await Promise.all([
    readFile(new URL('../components/layout/AppShell.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../components/layout/SiteFooter.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../components/layout/SiteFooter.css', import.meta.url), 'utf8'),
  ])
  assert.match(shell, /<SiteFooter/)
  assert.match(footer, /app-site-footer-brand-row/)
  assert.match(footer, /Pharmacy Directory/)
  assert.match(footer, /Medicine guide/)
  assert.doesNotMatch(footer, /app-site-footer-feature-actions/)
  assert.ok(footer.indexOf('app-site-footer-brand-row') < footer.indexOf('app-site-footer-links'))
  assert.match(footer, /app-site-footer-social-icons/)
  assert.match(footer, /app-site-footer-downloads/)
  for (const label of ['Facebook', 'Instagram', 'X', 'LinkedIn', 'YouTube', 'Telegram', 'Apple App Store', 'Google Play']) {
    assert.ok(footer.includes(label), `footer should show the ${label} control`)
  }
  assert.match(footer, /src="\/images\/brand-icons\/app-store-badge\.svg"/)
  assert.match(footer, /src="\/images\/brand-icons\/google-play-badge\.png"/)
  assert.match(footer, /button key=\{label\} type="button" disabled/)
  assert.match(footer, /button type="button" disabled aria-label="Apple App Store download unavailable until app release"/)
  assert.match(footer, /button type="button" disabled aria-label="Google Play download unavailable until app release"/)
  for (const href of ['/shop?page=pharmacies', '/shop', '/awareness', '/orders', '/cabinet', '/health-hub', '/account', '/store', 'tel:112', 'tel:108']) {
    assert.ok(footer.includes(href), `footer should link to ${href}`)
  }
  for (const title of ['Explore', 'Tools', 'Company', 'Help & policies', 'Health & safety']) {
    assert.ok(footer.includes(title), `footer should keep the ${title} group`)
  }
  assert.match(footerCss, /\.app-site-footer-links \{[\s\S]*?grid-template-columns/)
  assert.match(footerCss, /\.app-site-footer-resource-row \{\s*display: grid;/)
})

test('pharmacy directory filters align with the left edge of the results column', async () => {
  const storefrontCss = await readFile(new URL('../Storefront.css', import.meta.url), 'utf8')
  assert.match(storefrontCss, /\.storefront-directory-tools \{\s*[^}]*width: min\(760px, 100%\);\s*margin-inline: 0 auto;/)
  assert.match(storefrontCss, /\.storefront-directory-tools \{\s*[^}]*position: relative;\s*z-index: 1;/)
  assert.match(storefrontCss, /\.storefront-directory-tools:focus-within \{\s*z-index: 45;/)
})

test('storefront scroll progress clears the Back row without a second ribbon', async () => {
  const [progress, storefront, storefrontCss, visualPolish] = await Promise.all([
    readFile(new URL('../PageScrollProgress.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../Storefront.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../Storefront.css', import.meta.url), 'utf8'),
    readFile(new URL('../VisualPolish.css', import.meta.url), 'utf8'),
  ])
  assert.match(progress, /storefront-header-home-row/)
  assert.match(progress, /homeRowBounds\.bottom\) \+ 8/)
  assert.doesNotMatch(storefront, /storefront-scroll-ribbon/)
  assert.doesNotMatch(storefrontCss, /storefront-scroll-ribbon|storefront-ribbon-scroll/)
  assert.match(storefrontCss, /\.storefront-customer-marketplace \.storefront-destination-nav \{\s*position: sticky;\s*top: 92px;\s*z-index: 35;/)
  assert.match(storefrontCss, /@media \(min-width: 981px\) and \(max-width: 1439px\) \{\s*\.storefront-customer-marketplace \.storefront-destination-nav \{\s*top: 152px;/)
  assert.match(visualPolish, /#root \.storefront-page \.storefront-header \{\s*position: sticky;\s*top: 0;\s*z-index: 50;/)
  assert.match(visualPolish, /#root \.storefront-page \.storefront-header:has\(\.storefront-header-customer-actions\) \{\s*top: 104px;\s*z-index: 40;/)
  assert.match(visualPolish, /@media \(max-width: 767px\) \{\s*#root \.storefront-page \.storefront-header:has\(\.storefront-header-customer-actions\) \{\s*top: 64px;/)
})

test('pharmacy chat overlays sticky tabs without a duplicate close control', async () => {
  const [storefront, storefrontCss, visualPolish] = await Promise.all([
    readFile(new URL('../Storefront.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../Storefront.css', import.meta.url), 'utf8'),
    readFile(new URL('../VisualPolish.css', import.meta.url), 'utf8'),
  ])
  assert.match(storefront, /\{!chatOpen && <button ref={chatLauncherRef} className="storefront-chat-launcher"/)
  assert.match(storefront, /role="dialog" aria-label="Pharmacy chat assistant"/)
  assert.match(storefront, /<button ref={chatCloseButtonRef} type="button" aria-label=\{t\('Close support'\)\}/)
  assert.match(storefront, /if \(chatOpen\) chatCloseButtonRef\.current\?\.focus\(\)/)
  assert.match(storefront, /else if \(chatWasOpenRef\.current\) chatLauncherRef\.current\?\.focus\(\)/)
  assert.match(storefrontCss, /\.storefront-chat-widget \{\s*position: fixed;\s*right: 24px;\s*bottom: 24px;\s*z-index: 110;/)
  assert.match(storefrontCss, /\.storefront-chat-widget-messages \{[\s\S]*?min-height: 64px;\s*max-height: min\(220px, 30dvh\)/)
  assert.match(storefrontCss, /\.storefront-customer-marketplace \.storefront-destination-nav :is\(button, a\) \{[\s\S]*?min-height: 48px;/)
  assert.match(storefrontCss, /\.storefront-directory-tools \{[\s\S]*?gap: 10px;\s*padding: 12px;[\s\S]*?border-radius: 14px;/)
  assert.match(visualPolish, /#root \.storefront-page:not\(\.storefront-theme-dark\) \.storefront-directory-summary \{\s*padding: 14px clamp\(16px, 2\.4vw, 24px\);/)
})

test('POS shell keeps demo labs outside the primary dashboard navigation', async () => {
  const [shell, app, workspace, workspaceCss] = await Promise.all([
    readFile(new URL('../components/layout/AppShell.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../App.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../ProviderMockWorkspace.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../ProviderMockWorkspace.css', import.meta.url), 'utf8'),
  ])
  assert.doesNotMatch(app, /ProviderMockWorkspace|Staging & AI Lab|Pharmacy services & operations/)
  assert.match(shell, /resolvedVariant === 'pharmacy_pos' && !window\.localStorage\.getItem\('vm-theme'\)\s+\? 'dark'/)
  assert.match(shell, /onOpenFeedback/)
  assert.match(shell, /onOpenSos/)
  assert.doesNotMatch(shell, /unified-staging-drawer|unified-pos-staging-trigger|unified-pos-feedback-trigger/)
  assert.match(workspace, /role="tablist" aria-label=\{t\('Feature categories'\)\}/)
  assert.match(workspace, /handleCategoryKeyDown/)
  assert.match(workspace, /if \(mockPreviewOnly\) return/)
  assert.match(workspace, /if \(mockPreviewOnly\) \{\s*setReadinessChecks/)
  assert.match(workspace, /disabled=\{busy \|\| mockPreviewOnly\}/)
  assert.match(workspace, /activeTab === 'medicine_share' && \(mockPreviewOnly/)
  assert.match(workspace, /demoBuildEnabled = false/)
  assert.match(workspace, /if \(!demoBuildEnabled\) return \[\]/)
  assert.match(workspace, /standalone \? availableTabs\.filter/)
  assert.match(workspace, /lazy\(\(\) => import\('\.\/AIMockWorkbench'\)\)/)
  assert.match(workspace, /lazy\(\(\) => import\('\.\/MarketplacePrototype'\)\)/)
  assert.match(workspace, /export function ReadinessDevLab/)
  assert.match(workspaceCss, /\.provider-mock-categories \{\s*display: flex;[\s\S]*?overflow-x: auto;/)
})

test('demo and mock labs are isolated to lazy /dev-lab routes in demo builds', async () => {
  const [routes, devLabs, app, storefront, vite] = await Promise.all([
    readFile(new URL('../ApplicationRoutes.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../DevLabRoutes.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../App.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../Storefront.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../../vite.config.js', import.meta.url), 'utf8'),
  ])
  for (const labPath of ['/dev-lab/readiness', '/dev-lab/ai', '/dev-lab/expiry', '/dev-lab/marketplace']) {
    assert.ok(devLabs.includes(labPath), `missing route ${labPath}`)
  }
  assert.match(routes, /const DevLabRoutes = null/)
  assert.match(devLabs, /if \(true\)/)
  assert.match(devLabs, /lazy\(\(\) => import\('\.\/ProviderMockWorkspace'\)/)
  assert.match(devLabs, /lazy\(\(\) => import\('\.\/AIMockWorkbench'\)\)/)
  assert.match(devLabs, /lazy\(\(\) => import\('\.\/MedicineShareLab'\)\)/)
  assert.match(devLabs, /lazy\(\(\) => import\('\.\/MarketplacePrototype'\)\)/)
  assert.match(vite, /globIgnores:[\s\S]*?\*\*\/DevLabRoutes-\*\.js/)
  assert.match(vite, /\*\*\/AIMockWorkbench-\*\.js/)
  assert.match(vite, /\*\*\/MedicineShareLab-\*\.js/)
  assert.match(vite, /\*\*\/MarketplacePrototype-\*\.js/)
  assert.doesNotMatch(app, /ProviderMockWorkspace/)
  assert.doesNotMatch(storefront, /ProviderMockWorkspace|MedicineShareLab/)
})

test('mobile global search suggestions stay in flow instead of covering header actions', async () => {
  const storefrontCss = await readFile(new URL('../Storefront.css', import.meta.url), 'utf8')
  assert.match(storefrontCss, /@media \(max-width: 680px\) \{\s*#root \.storefront-page\.storefront-customer-marketplace \.storefront-header-has-global-search \.storefront-header-search-row:has\(\.storefront-global-search-suggestions\) \{\s*grid-template-columns: minmax\(0, 1fr\);/)
  assert.match(storefrontCss, /\.storefront-customer-marketplace \.storefront-global-search-suggestions \{\s*position: static;\s*z-index: auto;/)
  assert.match(storefrontCss, /#root \.storefront-page\.storefront-customer-marketplace \.storefront-header-has-global-search \.storefront-header-search-bar:has\(\.storefront-global-search-suggestions\) \{\s*min-height: 190px;/)
  assert.match(storefrontCss, /#root \.storefront-page\.storefront-customer-marketplace \.storefront-header-has-global-search \.storefront-header-search-row:has\(\.storefront-global-search-suggestions\) \.storefront-header-search-actions \{\s*display: flex;/)
})
