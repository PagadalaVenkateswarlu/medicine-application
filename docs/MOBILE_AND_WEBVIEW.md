# Mobile and WebView Release

The Capacitor project packages the responsive web app. It is not production-mobile evidence
until device testing covers authentication, deep links, location permission, offline behavior,
safe areas, payment handoff, and store-release requirements.

- Use `?page=care` or `/health-hub` for the caregiver and emergency-information surface.
- `/shop` remains the customer storefront route.
- The emergency card caches synthetic or consented profile data only in local device storage.
- Native map handoff opens the platform map when valid coordinates are available.
- WebView builds must test 320 px widths, safe areas, 200% text scale, and screen capture.
