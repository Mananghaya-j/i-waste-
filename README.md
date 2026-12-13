# i-WASTE

i-WASTE is a React single-page application with an Express API and PostgreSQL database for community waste services, collection tracking, environmental reports, and administration.

## Repository layout

```text
.
├── backend/
│   ├── prisma/              # Schema, migrations, and seed
│   ├── src/
│   │   ├── config/
│   │   ├── controllers/
│   │   ├── database/
│   │   ├── middleware/
│   │   ├── routes/
│   │   ├── services/
│   │   ├── utils/
│   │   └── validations/
│   ├── test/
│   ├── API.md
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── assets/
│   │   ├── components/
│   │   ├── context/
│   │   ├── hooks/
│   │   ├── layouts/
│   │   ├── pages/
│   │   ├── routes/
│   │   ├── services/
│   │   ├── styles/
│   │   └── utils/
│   └── test/
├── android/                  # Generated Capacitor Android project
├── ios/                      # Generated Capacitor iOS project (requires macOS for builds)
├── assets/                   # Source logo used to generate native icons and splash screens
├── capacitor.config.ts       # App identity, native plugins, and OTA configuration
├── public/                   # PWA manifest, icons, offline page, and static assets
├── package.json              # Vite scripts and frontend dependencies
└── vite.config.js
```

## Local development

Requirements: Node.js 20 or newer and a PostgreSQL database.

1. Copy the root `.env.example` to `.env.local`. For local development, set `VITE_API_URL=/api`; Vite proxies it to the backend at `API_PROXY_TARGET` (default `http://127.0.0.1:4000`).
2. Copy `backend/.env.example` to `backend/.env`. Set the database URL, a strong access-token secret, and the allowed client origin(s). For local development, set `NODE_ENV=development`, `COOKIE_SECURE=false`, and an upload directory writable by the backend.
3. Install frontend dependencies from the repository root with `npm ci`.
4. Install backend dependencies from `backend` with `npm ci`.
5. From `backend`, run `npm run prisma:generate`, `npm run prisma:migrate`, and, for a new database, `npm run db:seed`.
6. Start the API from `backend` with `npm run dev`, then start Vite from the repository root with `npm run dev`.

For phone testing on the same trusted network, open the `Network` URL printed by Vite (for example, `http://<computer-LAN-IP>:5173`). Development CORS permits HTTP localhost and private LAN addresses; production continues to require exact configured HTTPS origins. Allow port 5173 only from your local network in the firewall; do not forward the development server to the public internet.

The root `VITE_API_URL` may be a relative `/api` path when the web host proxies that path to the API. For local development, Vite provides that proxy; set `API_PROXY_TARGET` if the backend listens somewhere other than `http://127.0.0.1:4000`. For a separate API deployment, set `VITE_API_URL` to the API's HTTPS base URL. Vite embeds `VITE_API_URL` at build time.

## Production deployment

### Frontend

- Build with `npm ci` and `npm run build`; publish the generated `dist/` directory.
- Set `VITE_API_URL` in the hosting provider's build environment before building. Use `/api` only when the production web host forwards `/api` to the backend; otherwise use the backend's HTTPS API base URL. Keep the frontend and API same-site (for example, sibling subdomains) or use a same-origin proxy so the `SameSite=Strict` refresh cookie can be sent.
- Configure the chosen static host to return `index.html` for client-side routes, and set its security headers. This repository intentionally does not include provider-specific hosting configuration.
- Do not put database credentials, JWT secrets, or other private values in `VITE_*` variables; Vite variables are public in the generated bundle.

### Backend

- Use Node.js 20+ and `npm ci`. The Prisma CLI is a development dependency, so migrations/generation need the full install; deployments may prune development dependencies after client generation and migration.
- Set `NODE_ENV=production`, `SERVER_URL` to the public HTTPS API origin, and `CLIENT_URL` to the exact HTTPS frontend origin(s), comma-separated when needed.
- Provide `DATABASE_URL` from a secret manager or deployment secret store. Use a managed PostgreSQL database with TLS, least-privilege credentials, backups, and tested restore procedures.
- Set a unique random `JWT_ACCESS_SECRET` of at least 32 characters (for example, generate one with Node's `crypto.randomBytes`). Keep `.env` and all credentials out of Git.
- Set `COOKIE_SECURE=true`; if behind a reverse proxy, set `TRUST_PROXY_HOPS` to the exact number of trusted proxies.
- Capacitor origins are strictly allowlisted by default (`capacitor://localhost`, `https://localhost`, and `http://localhost`); `CLIENT_URL` remains the exact HTTPS web-origin allowlist.
- Set `UPLOAD_DIR` to an absolute, private, durable volume path. Local disk uploads are not shared across multiple API instances; multi-instance deployments need private shared/object storage before enabling that topology.
- Apply Prisma migrations as a controlled release step with `npm run prisma:migrate`. Set one-time super-admin seed credentials only when initializing a new database, then remove them.
- Configure outbound email before enabling password recovery. Email delivery and shared object storage require deployment integrations.

For detailed endpoints and operational limitations, see [backend/API.md](./backend/API.md).

## Validation

Run `npm run lint` and `npm run build` at the repository root. Run `npm test` from `backend`.

## Capacitor mobile builds and OTA updates

The native app uses Capacitor 8, the existing React screens, and `HashRouter` only inside native WebViews; browser routes remain unchanged. Set `VITE_API_URL` to the public HTTPS API base URL before creating a mobile bundle. Native access tokens remain in memory and rotating refresh tokens are stored in iOS Keychain / Android Keystore through the secure-storage plugin. No private API credentials belong in `VITE_*` variables.

1. Set `VITE_API_URL=https://<your-api-domain>/api` in the build environment.
2. Generate native projects/resources once: `npx cap add android`, `npx cap add ios`, then `npx capacitor-assets generate --iconBackgroundColor '#032c1d' --splashBackgroundColor '#032c1d'`.
3. Build and sync native web assets with `npm run mobile:sync`.
4. Open Android Studio with `npm run mobile:android`; open Xcode on macOS with `npm run mobile:ios`. Release signing credentials belong in the platform/CI secret stores, never Git.
5. Create an encrypted OTA key pair with `npx @capgo/cli@8.123.2 key create`. The CLI stores the private key in the ignored `.capgo_key_v2` file and embeds only the public key in `capacitor.config.ts`. Copy the private key into the GitHub `CAPGO_PRIVATE_KEY` secret without committing or logging it. Configure the `VITE_API_URL` repository variable and `CAPGO_API_KEY` secret. The workflow at `.github/workflows/mobile-ota.yml` uploads compatible web-only updates when a `mobile-v<semver>` tag is pushed.

For a local Android build in PowerShell:

```powershell
$env:VITE_API_URL = 'https://<your-api-domain>/api'
npm run mobile:sync
$env:ANDROID_HOME = Join-Path $env:LOCALAPPDATA 'Android\Sdk'
$env:ANDROID_SDK_ROOT = $env:ANDROID_HOME
Push-Location android
.\gradlew.bat assembleDebug
Pop-Location
```

For a production Android bundle, set `ANDROID_KEYSTORE_PATH`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, and `ANDROID_KEY_PASSWORD` in the protected build environment, then run `.\gradlew.bat bundleRelease` from `android`. To publish an OTA update, push a unique increasing SemVer tag such as `mobile-v1.0.1`; GitHub Actions uses `VITE_API_URL`, `CAPGO_API_KEY` (with bundle-upload permission), and `CAPGO_PRIVATE_KEY`. Do not put signing keys or credentials in the repository.

On macOS, configure the Apple team/signing profile in Xcode, then create an archive with `xcodebuild -workspace ios/App/App.xcworkspace -scheme App -configuration Release -destination 'generic/platform=iOS' -archivePath build/App.xcarchive archive`. Export the signed `.ipa` through Xcode Organizer or `xcodebuild -exportArchive` with an ExportOptions plist configured for your distribution method.

Before store submission:

- Test the signed Android AAB and iOS archive on real devices, including login/refresh, offline transitions, back navigation, and OTA rollback.
- Review `ios/App/App/PrivacyInfo.xcprivacy` and App Store Connect privacy disclosures against actual data collection and API usage; provide the required privacy/support URLs and permission disclosures.
- Ensure the app offers useful native functionality beyond a website wrapper. Apple may reject apps that do not meet App Store Review Guideline 4.2; approval cannot be guaranteed.

Capgo checks when the app returns to the foreground and stages updates for the next background transition. The app calls `notifyAppReady()` so failed bundles can be rolled back. OTA updates may contain compatible web assets only; native plugin, permission, or project changes require new signed App Store / Google Play releases. iOS builds/signing require macOS and Xcode.
