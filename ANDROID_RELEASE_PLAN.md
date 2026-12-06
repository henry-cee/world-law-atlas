# Android APK and automatic update plan

World Law Atlas is being built as a responsive Progressive Web App first. The current web app and central gazetteer are the source of truth. This keeps legal and geographic data updates independent from native Android releases.

## Target architecture

1. **Shared web application:** the responsive PWA remains hosted centrally. The service worker checks for updated web assets and replaces old caches.
2. **Shared location and legal data:** country packs, search shards and later legal documents are loaded from the central site. Data changes become available to all users without rebuilding or reinstalling the APK.
3. **Android wrapper:** when the web product is stable, package it with a maintained Android web-app wrapper such as Capacitor. Keep the current app shell free of unnecessary browser-only dependencies.
4. **Automated Android build:** GitHub Actions builds a signed Android App Bundle (AAB) and, where needed, an APK from tagged releases. The signing key must be stored as protected GitHub Actions secrets, never committed to the repository.
5. **Native app updates:** publish production builds through Google Play so users can receive the store's normal automatic app updates. For installations distributed outside a store, the app can check a signed release manifest and offer an update that the user confirms through Android's package installer.

## What "always auto update" means

- **Location/legal data:** centrally updated and served to all users; no APK update required for every new document or place.
- **Web interface:** updated through the PWA service worker when a new web deployment is available.
- **Native Android code:** requires a new signed APK/AAB. Google Play can deliver updates automatically according to the user's Play Store settings. A separately distributed APK cannot silently replace itself on ordinary Android installations; Android's installer controls confirmation and installation.
- **Offline mode:** cache the app shell and recently opened data. Show the last refresh time and make stale data status visible.

## Release gates

Before the first APK release, verify:
- Production domain and Android application ID.
- App icon, splash screen, permission declarations and offline behaviour.
- Privacy disclosures for chat history, search and any location permission.
- Secure account sync, if enabled.
- Signing key ownership and backup.
- Update testing on representative Android devices.
- Clear legal-data source attribution and update timestamps.

## Current status

The repository is currently a PWA and GitHub Pages deployment. No Android project, APK, signing key or Play Store release has been created yet.
