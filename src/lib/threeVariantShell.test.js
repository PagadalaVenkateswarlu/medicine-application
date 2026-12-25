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
  const [shell, shellCss, app, appCss, accessibility, accessibilityCss, storefront] = await Promise.all([
    readFile(new URL('../components/layout/AppShell.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../components/layout/AppShell.css', import.meta.url), 'utf8'),
    readFile(new URL('../App.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../App.css', import.meta.url), 'utf8'),
    readFile(new URL('../AccessibilityControls.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../AccessibilityControls.css', import.meta.url), 'utf8'),
    readFile(new URL('../Storefront.jsx', import.meta.url), 'utf8'),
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
  assert.match(shell, /customerAuthenticated = role === 'customer' \|\| customerSession/)
  assert.match(shell, /showCustomerNavigation = isConsumerShell && customerAuthenticated/)
  assert.match(shell, /showCustomerNavigation && !isCompactViewport/)
  assert.match(shell, /showCustomerNavigation && isCompactViewport && <BottomNav \/>/)
  assert.match(shell, /isConsumerShell && !customerAuthenticated && !hideConsumerHeader/)
  assert.match(shell, /unified-consumer-header unified-public-header unified-authenticated-header/)
  assert.match(shell, /className="unified-sign-out-button"/)
  assert.match(shell, /firebaseSignOut\(identityPlatformAuth\)/)
  assert.match(shell, /clearDevAuthSession\(\)/)
  assert.match(shell, /onPaletteChange=\{choosePalette\}/)
  assert.match(shell, /window\.dispatchEvent\(new Event\(customerSignInOpenEvent\)\)/)
  assert.match(storefront, /window\.addEventListener\(customerSignInOpenEvent/)
  assert.match(shellCss, /unified-sign-out-button/)
  assert.match(shell, /getIdTokenResult\(nextUser\)/)
  assert.match(shellCss, /@media \(min-width: 701px\) and \(max-width: 767px\) \{\s*\.unified-mobile-tabbar \{\s*display: flex;/)
  assert.match(shellCss, /@media \(max-width: 767px\)[\s\S]*?grid-template-areas:\s*"language \. \. signin"\s*"access theme emergency emergency";/)
  assert.match(shellCss, /@media \(min-width: 768px\) and \(max-width: 960px\)[\s\S]*?grid-template-columns: minmax\(0, 1fr\) !important;/)
  assert.match(shellCss, /accessibility-controls-zoom \{\s*gap: 4px;\s*padding: 3px;\s*border: 1px solid var\(--color-border/)
  assert.match(shellCss, /#root \.unified-public-header \.unified-icon-button \{\s*display: inline-flex;\s*width: 36px;\s*min-width: 36px;\s*min-height: 36px;\s*flex: 0 0 36px;/)
  assert.match(shell, /gridTemplateColumns: 'auto minmax\(0, 1fr\)'/)
  assert.match(shell, /<LanguageSelector compact \/>/)
  assert.match(shell, /<AccessibilityControls compact shellControls \/>/)
  assert.match(shell, /href="\/shop#customer-account"/)
  assert.doesNotMatch(shell, /publicDestinations\.map/)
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
  assert.match(accessibility, /import \{ Eye, ZoomIn, ZoomOut \} from 'lucide-react'/)
  assert.match(accessibility, /<ZoomOut aria-hidden="true" size=\{18\} \/>/)
  assert.match(accessibility, /<ZoomIn aria-hidden="true" size=\{18\} \/>/)
  assert.match(accessibilityCss, /\.accessibility-shell-contrast/)
  assert.match(shell, /height: 56/)
  assert.match(shell, /height: 44/)
  assert.match(shellCss, /env\(safe-area-inset-bottom\)/)
  assert.match(appCss, /\.app-shell-primary-nav/)
})

test('signed-out theme picker separates light and dark modes from accent palettes', async () => {
  const [shell, shellCss, accessibilityContext] = await Promise.all([
    readFile(new URL('../components/layout/AppShell.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../components/layout/AppShell.css', import.meta.url), 'utf8'),
    readFile(new URL('../context/AccessibilityContext.jsx', import.meta.url), 'utf8'),
  ])
  assert.match(shell, /function ThemePicker/)
  assert.match(shell, /aria-pressed=\{theme === 'light'\}/)
  assert.match(shell, /aria-pressed=\{theme === 'dark'\}/)
  assert.match(shell, /paletteOptions\.map/)
  assert.match(shell, /savePalettePreference\(nextPalette\)/)
  assert.match(shell, /onPaletteChange=\{choosePalette\}/)
  assert.match(shellCss, /\.unified-theme-menu/)
  assert.match(shellCss, /accessibility-shell-contrast\[aria-pressed="true"\]/)
  assert.match(accessibilityContext, /window\.addEventListener\(paletteChangeEvent, syncPalette\)/)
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
  assert.match(languageSelector, /<ChevronDown aria-hidden="true" size=\{16\} \/>/)
  assert.match(languageCss, /\.storefront-language-menu \{\s*position: absolute;[\s\S]*?max-height: min\(320px, 45vh\);[\s\S]*?overflow-y: auto;/)
  assert.doesNotMatch(awareness, /awareness-back|goBackInApp/)
  assert.doesNotMatch(health, /health-hub-back|goBackInApp/)
  assert.match(storefrontCss, /#root \.storefront-page:has\(\.storefront-location-landing\) \.storefront-header\.storefront-header-location-only \{\s*width: 100%;\s*max-width: none;\s*margin-inline: 0;/)
})

test('storefront sign-in gates location search and customer navigation', async () => {
  const [storefront, storefrontCss, shell, phoneVerification, phoneVerificationCss] = await Promise.all([
    readFile(new URL('../Storefront.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../Storefront.css', import.meta.url), 'utf8'),
    readFile(new URL('../components/layout/AppShell.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../PhoneVerification.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../PhoneVerification.css', import.meta.url), 'utf8'),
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
  assert.doesNotMatch(storefront, /CustomerSignInButton/)
  assert.match(storefront, /if \(!account && window\.location\.pathname === '\/shop'\)/)
  assert.doesNotMatch(storefront, /Sign in with your mobile number and one-time code before choosing an area or browsing pharmacy listings\./)
  assert.doesNotMatch(storefront, /Location access is optional\. Coordinates selected from your device or map are used only for this search and are not saved to your account\. Google Maps may process place searches\./)
  const signedOutGateStart = storefront.indexOf("if (!account && window.location.pathname === '/shop')")
  const signedOutGateEnd = storefront.indexOf("\n\n  if (!locationSelected", signedOutGateStart)
  const signedOutGate = storefront.slice(signedOutGateStart, signedOutGateEnd)
  assert.match(signedOutGate, /storefront-customer-signin-page/)
  assert.match(signedOutGate, /storefront-customer-public-steps-grid/)
  assert.match(signedOutGate, /onClick=\{openCustomerAccount\}/)
  assert.doesNotMatch(signedOutGate, /href="#storefront-public-how-it-works"/)
  assert.match(signedOutGate, /className="storefront-chat-launcher"[\s\S]*?src="\/whatsapp\.svg"/)
  assert.doesNotMatch(signedOutGate, /storefront-whatsapp-signin-button/)
  assert.doesNotMatch(signedOutGate, /storefront-location-select|storefront-area-search|<input/)
  assert.match(storefrontCss, /\.storefront-chat-launcher \{[\s\S]*?width: 64px;[\s\S]*?height: 64px;/)
  assert.match(storefrontCss, /\.storefront-customer-signin-actions \.storefront-button \{\s*display: inline-flex;\s*min-height: 46px;/)
  assert.match(storefrontCss, /\.storefront-customer-signin-actions \.storefront-whatsapp-signin-button \{\s*border-color: #128c7e;\s*background: #128c7e;/)
  assert.match(storefrontCss, /\.storefront-page\.storefront-customer-signin-page \{[\s\S]*?min-height: 0;[\s\S]*?border-radius: 0;/)
  assert.match(storefront, /function returnToCustomerHome\(\)/)
  assert.match(storefront, /onSuccess=\{completeCustomerSignIn\}/)
  assert.match(storefront, /pendingUser=\{identityPlatformAuth\?\.currentUser\}/)
  assert.match(storefront, /sessionError=\{error\}/)
  assert.match(storefront, /await completeCustomerSignIn\(user, \(\) => active\.current\)/)
  assert.match(phoneVerification, /await onSuccess\(signedInUser\)/)
  assert.match(phoneVerification, /verifiedUser \? retrySignIn/)
  assert.match(phoneVerification, /hasPendingPhoneSession \? <form onSubmit=\{resumeSignIn\}/)
  assert.match(phoneVerification, /setError\(phoneVerified[\s\S]*?verifyError\.message/)
  assert.match(phoneVerification, /<form noValidate=\{variant === 'customer-login'\}/)
  assert.match(phoneVerification, /if \(!confirmation \|\| !verificationCode\.trim\(\) \|\| requestInFlight\.current\) return/)
  assert.match(phoneVerificationCss, /#root \.phone-verification-backdrop\.is-customer-login \.phone-number-inline-country select:focus-visible,\s*#root \.phone-verification-backdrop\.is-customer-login \.phone-number-inline-field input:focus-visible \{\s*outline: 0;/)
  assert.match(phoneVerification, /function getPhoneRecaptchaVerifier/)
  assert.match(phoneVerification, /if \(verifier\.current\) return verifier\.current/)
  assert.match(phoneVerification, /size: 'invisible'/)
  assert.match(phoneVerification, /const phoneOtpResendDelayMs = 30_000/)
  assert.match(phoneVerification, /disabled=\{busy \|\| resendSeconds > 0\}/)
  assert.match(phoneVerification, /auth\/captcha-check-failed/)
  assert.match(phoneVerification, /auth\/quota-exceeded/)
  assert.match(storefront, /activeStorefrontPage !== 'home' && <div className="storefront-header-home-row">/)
  assert.match(storefront, /activeStorefrontPage === 'home' \? t\('Good health starts close to home\.'\) : t\('Choose your search location'\)/)
  assert.match(shell, /isConsumerShell && !customerAuthenticated && !hideConsumerHeader/)
  assert.match(shell, /getIdTokenResult\(nextUser\)/)
  assert.match(shell, /<LanguageSelector compact \/>/)
  assert.match(shell, /<AccessibilityControls compact shellControls \/>/)
  assert.match(shell, /href="\/shop#customer-account"/)
  const authenticatedHeaderStart = shell.indexOf('unified-authenticated-header')
  const locationButtonIndex = shell.indexOf('className="unified-location-button"')
  const authenticatedNavIndex = shell.indexOf('<nav className="unified-public-nav"', authenticatedHeaderStart)
  assert.ok(authenticatedHeaderStart >= 0 && locationButtonIndex > authenticatedHeaderStart && locationButtonIndex < authenticatedNavIndex)
  assert.match(shell, /customerSearchLocationChangeEvent/)
  assert.match(storefront, /window\.addEventListener\(customerSearchLocationChangeEvent/)
  assert.match(storefront, /customerSearchLocationUpdateEvent/)
  assert.match(storefront, /locationAddressFromGeocoder\(response\.results \|\| \[\]/)
  assert.match(storefront, /new Geocoder\(\)\.geocode/)
  assert.doesNotMatch(shell, /publicDestinations\.map/)
  assert.doesNotMatch(storefront, /Medical pharmacy stores are not available in/)
  assert.doesNotMatch(storefront, /Search for another location to find participating pharmacies\./)
})

test('Google Maps loader gets Geocoder from the geocoding library', async () => {
  const [mapsLoader, locationPicker] = await Promise.all([
    readFile(new URL('../lib/googleMaps.js', import.meta.url), 'utf8'),
    readFile(new URL('../GoogleLocationPicker.jsx', import.meta.url), 'utf8'),
  ])
  assert.match(mapsLoader, /importLibrary\('geocoding'\)/)
  assert.match(mapsLoader, /Geocoder:\s*geocoding\.Geocoder/)
  assert.match(locationPicker, /const geocoder = new Geocoder\(\)/)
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

test('shared footer omits the removed marketplace disclaimer while checkout keeps payment boundaries', async () => {
  const [storefront, footer, checkout] = await Promise.all([
    readFile(new URL('../Storefront.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../components/layout/SiteFooter.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../components/CheckoutPaymentPanel.jsx', import.meta.url), 'utf8'),
  ])
  assert.doesNotMatch(storefront, /PaymentMethodTiles mode="footer"/)
  assert.doesNotMatch(footer, /Pharmacy listings, stock, and prices are supplied by participating stores/)
  assert.doesNotMatch(footer, /No online payment/)
  assert.match(checkout, /Confirm the final bill and payment arrangements directly with the pharmacy/)
})

test('consumer website footer keeps one page surface and links to the local legal drafts', async () => {
  const [shell, footer, footerCss, storefront, legal, phoneVerification, compliance, imageCredits] = await Promise.all([
    readFile(new URL('../components/layout/AppShell.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../components/layout/SiteFooter.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../components/layout/SiteFooter.css', import.meta.url), 'utf8'),
    readFile(new URL('../Storefront.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../../public/legal.html', import.meta.url), 'utf8'),
    readFile(new URL('../PhoneVerification.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../../public/compliance.html', import.meta.url), 'utf8'),
    readFile(new URL('../../public/image-credits.html', import.meta.url), 'utf8'),
  ])
  assert.match(shell, /<SiteFooter/)
  assert.match(footer, /app-site-footer-brand-row/)
  assert.doesNotMatch(footer, /Back to top|app-site-footer-top|ArrowUpToLine/)
  assert.doesNotMatch(footerCss, /app-site-footer-top/)
  assert.match(footerCss, /\.unified-app-shell:has\(> \.unified-app-shell-content > \.storefront-page\) \{\s*--consumer-shell-surface: #f5f8f6;\s*background: var\(--consumer-shell-surface\);/)
  assert.match(footerCss, /\.unified-app-shell-content > \.storefront-page \{\s*border: 0;\s*border-radius: 0;\s*background-color: var\(--consumer-shell-surface\);\s*background-image: none;/)
  assert.match(footerCss, /\.storefront-page\.storefront-theme-dark\) \{\s*--consumer-shell-surface: var\(--theme-dark-surface, #17241e\);/)
  assert.match(footerCss, /html\[data-contrast="high"\] \.unified-app-shell:has\([\s\S]*?--consumer-shell-surface: var\(--color-page, #fff\);/)
  assert.match(footerCss, /\.storefront-page\) \.app-site-footer \{\s*border-top: 0;\s*background: var\(--consumer-shell-surface\);/)
  assert.match(footer, /app-site-footer-legal-links/)
  for (const href of ['/legal.html#about', '/legal.html#terms', '/legal.html#privacy']) {
    assert.ok(footer.includes(href), `footer should link to ${href}`)
    assert.ok(compliance.includes(href), `regulatory page footer should link to ${href}`)
    assert.ok(imageCredits.includes(href), `credits page footer should link to ${href}`)
  }
  assert.match(legal, /id="about"/)
  assert.match(legal, /id="terms"/)
  assert.match(legal, /id="privacy"/)
  assert.match(legal, /draft only/i)
  assert.match(phoneVerification, /href="\/legal\.html#terms"/)
  assert.match(phoneVerification, /href="\/legal\.html#privacy"/)
  assert.match(storefront, /href="\/legal\.html#privacy">Privacy information/)
  assert.doesNotMatch(footer, /app-site-footer-intro|Find participating pharmacies, compare their listed medicines/)
  assert.doesNotMatch(footerCss, /app-site-footer-intro/)
  assert.match(footer, /Pharmacy Directory/)
  assert.match(footer, /Medicine guide/)
  assert.doesNotMatch(footer, /app-site-footer-feature-actions/)
  assert.ok(footer.indexOf('app-site-footer-brand-row') < footer.indexOf('app-site-footer-links'))
  assert.match(storefront, /addEventListener\('medvaidya:open-support', openSupport\)/)
  assert.doesNotMatch(footer, /app-site-footer-whatsapp/)
  assert.doesNotMatch(footerCss, /app-site-footer-whatsapp/)
  assert.match(footer, /app-site-footer-social-icons/)
  for (const href of [
    'https://www.facebook.com/profile',
    'https://www.instagram.com/pagadalavenkateswarareddy97/',
    'https://www.linkedin.com/in/venkateswarlu-pagadala',
    'https://www.youtube.com/@venkateswarareddypagadala3398',
  ]) {
    assert.ok(footer.includes(href), `footer should link to ${href}`)
  }
  assert.match(footer, /target="_blank"\s+rel="noopener noreferrer"/)
  assert.match(footer, /app-site-footer-support-icons/)
  for (const href of ['mailto:support@venkateswaramedical.com', 'tel:112', 'tel:108']) {
    assert.ok(footer.includes(href), `footer should expose the ${href} contact`)
  }
  assert.match(footer, /app-site-footer-downloads/)
  assert.match(footerCss, /\.app-site-footer-store-badges \{\s*display: flex;\s*flex-wrap: nowrap;/)
  assert.match(footerCss, /\.app-site-footer-resource-row \{\s*display: grid;\s*grid-template-columns: minmax\(280px, 300px\) minmax\(0, 1fr\);/)
  assert.match(footerCss, /@media \(max-width: 680px\) \{[\s\S]*?\.unified-app-shell:has\(\.storefront-chat-launcher\) \.app-site-footer-bottom \{\s*padding-right: calc\(68px \+ env\(safe-area-inset-right\)\);/)
  assert.match(footerCss, /@media \(min-width: 681px\) \{[\s\S]*?\.unified-app-shell:has\(\.storefront-chat-launcher\) \.app-site-footer-brand-row \{\s*padding-right: 84px;/)
  assert.match(footerCss, /@media \(max-width: 680px\) \{\s*\.unified-app-shell:has\(\.storefront-chat-launcher\) \.app-site-footer-brand-row \{\s*padding-right: calc\(68px \+ env\(safe-area-inset-right\)\);/)
  for (const label of ['Apple App Store', 'Google Play']) {
    assert.ok(footer.includes(label), `footer should show the ${label} control`)
  }
  assert.match(footer, /src="\/images\/brand-icons\/app-store-badge\.svg"/)
  assert.match(footer, /src="\/images\/brand-icons\/google-play-badge\.png"/)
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

test('global scroll progress stays below shared headers and tabs without decorative framing', async () => {
  const [progress, progressCss, storefront, storefrontCss, visualPolish, routes] = await Promise.all([
    readFile(new URL('../PageScrollProgress.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../PageScrollProgress.css', import.meta.url), 'utf8'),
    readFile(new URL('../Storefront.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../Storefront.css', import.meta.url), 'utf8'),
    readFile(new URL('../VisualPolish.css', import.meta.url), 'utf8'),
    readFile(new URL('../ApplicationRoutes.jsx', import.meta.url), 'utf8'),
  ])
  assert.match(progress, /storefront-header-home-row/)
  assert.match(progress, /\.unified-consumer-header, \.unified-mobile-header/)
  assert.match(progress, /nav\[aria-label="Customer destinations"\], \.storefront-destination-nav/)
  assert.match(progress, /Math\.round\(bounds\.bottom\) \+ 2/)
  assert.match(progress, /style\.display !== 'none'/)
  assert.match(progress, /homeRowBounds\.bottom\) \+ 2/)
  assert.match(progress, /--page-scroll-progress-top/)
  assert.match(progressCss, /z-index: 48;/)
  assert.match(progressCss, /\.page-scroll-progress::after/)
  assert.match(progressCss, /z-index: 0;\s*top:/)
  assert.match(progressCss, /z-index: 1;\s*top/)
  assert.match(progressCss, /height: 3px;/)
  assert.match(progressCss, /background: #dbe5e1;/)
  assert.match(progressCss, /background: #0f766e;/)
  assert.doesNotMatch(progressCss, /::before|mask-composite|page-scroll-gradient-flow/)
  assert.match(progressCss, /data-contrast="high"/)
  assert.match(routes, /<PageScrollProgress \/>/)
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
  assert.match(storefront, /<img src="\/whatsapp\.svg" alt="" aria-hidden="true" width="22" height="22" \/>/)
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
