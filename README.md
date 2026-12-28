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

For isolated, fictional presentation records, follow [backend/DEMO_DATA.md](./backend/DEMO_DATA.md). Never seed production or a production database copy.

For phone testing on the same trusted network, open the `Network` URL printed by Vite (for example, `http://<computer-LAN-IP>:5173`). Development CORS permits HTTP localhost and private LAN addresses; production continues to require exact configured HTTPS origins. Allow port 5173 only from your local network in the firewall; do not forward the development server to the public internet.

The root `VITE_API_URL` may be a relative `/api` path when the web host proxies that path to the API. For local development, Vite provides that proxy; set `API_PROXY_TARGET` if the backend listens somewhere other than `http://127.0.0.1:4000`. For a separate API deployment, set `VITE_API_URL` to the API's HTTPS base URL. Vite embeds `VITE_API_URL` at build time.

## Production deployment

### Frontend

- Build with `npm ci` and `npm run build`; publish the generated `dist/` directory.
- For the web build, set `VITE_API_URL=/api`; the Worker already forwards this same-origin path to the backend, avoiding cross-origin browser requests. The browser client also uses `/api` on `i-waste.org` and `www.i-waste.org` if a stale cross-origin URL is configured. Mobile builds default to and require the absolute HTTPS URL `https://i-waste.org/api`. Set the backend's production `CLIENT_URL` to exactly `https://i-waste.org` so its Origin/CSRF checks accept the website. The mobile OTA workflow uses the GitHub `VITE_API_URL` repository variable, which should remain the absolute HTTPS URL.
- Keep `public/_headers` in the Cloudflare Workers asset deployment; it applies the HTTP security headers and CSP to static responses. Vite retains a compatible CSP meta policy for native WebViews.
- Configure the chosen static host to return `index.html` for client-side routes, and set its security headers. This repository intentionally does not include provider-specific hosting configuration.
- Do not put database credentials, JWT secrets, or other private values in `VITE_*` variables; Vite variables are public in the generated bundle.

### Backend

- Use Node.js 20+ and `npm ci`. The Prisma CLI is a development dependency, so migrations/generation need the full install; deployments may prune development dependencies after client generation and migration.
- Set `NODE_ENV=production`, `SERVER_URL` to the public HTTPS API origin, and `CLIENT_URL` to the exact HTTPS frontend origin(s), comma-separated when needed.
- Provide `DATABASE_URL` from a secret manager or deployment secret store. Use a managed PostgreSQL database with TLS, least-privilege credentials, backups, and tested restore procedures.
- Set a unique random `JWT_ACCESS_SECRET` of at least 32 characters (for example, generate one with Node's `crypto.randomBytes`). Keep `.env` and all credentials out of Git.
- Optional administrator TOTP MFA is disabled until `ADMIN_MFA_ENCRYPTION_KEY` is configured in the Node backend's secret store. Generate a base64-encoded 32-byte key locally without printing it:

  ```powershell
  $bytes = New-Object byte[] 32
  $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
  $rng.GetBytes($bytes)
  $key = [Convert]::ToBase64String($bytes)
  Set-Clipboard -Value $key
  [Array]::Clear($bytes, 0, $bytes.Length)
  Remove-Variable key, bytes
  $rng.Dispose()
  ```

  Paste the clipboard value directly into the Node backend's secret store (not the Cloudflare Worker or a `VITE_*` variable), then clear the clipboard. Run `npm run prisma:generate` and `npm run prisma:migrate` from `backend` before restarting/redeploying the API. Keep a protected backup of this key: losing or changing it prevents enrolled administrators from decrypting their TOTP seeds. MFA enrollment remains opt-in in account settings.
- Set `COOKIE_SECURE=true`; if behind a reverse proxy, set `TRUST_PROXY_HOPS` to the exact number of trusted proxies.
- Capacitor origins are strictly allowlisted by default (`capacitor://localhost`, `https://localhost`, and `http://localhost`); `CLIENT_URL` remains the exact HTTPS web-origin allowlist.
- Set `UPLOAD_DIR` to an absolute, private, durable volume path. Local disk uploads are not shared across multiple API instances; multi-instance deployments need private shared/object storage before enabling that topology.
- Apply Prisma migrations as a controlled release step with `npm run prisma:migrate`. Set one-time super-admin seed credentials only when initializing a new database, then remove them.
- Configure outbound email before enabling password recovery. Email delivery and shared object storage require deployment integrations.

For detailed endpoints and operational limitations, see [backend/API.md](./backend/API.md).

## Validation

Run `npm run lint` and `npm run build` at the repository root. Run `npm test` from `backend`.

## Capacitor mobile builds and OTA updates

The native app uses Capacitor 8, the existing React screens, and `HashRouter` only inside native WebViews; browser routes remain unchanged. Mobile builds use `https://i-waste.org/api` and reject other API URLs. Native access tokens remain in memory and rotating refresh tokens are stored in iOS Keychain / Android Keystore through the secure-storage plugin. No private API credentials belong in `VITE_*` variables.

1. Leave `VITE_API_URL` unset to use the official production API, or set it to exactly `https://i-waste.org/api`.
2. Generate native projects/resources once: `npx cap add android`, `npx cap add ios`, then `npx capacitor-assets generate --iconBackgroundColor '#032c1d' --splashBackgroundColor '#032c1d'`.
3. Build and sync native web assets with `npm run mobile:sync`.
4. Open Android Studio with `npm run mobile:android`; open Xcode on macOS with `npm run mobile:ios`. Release signing credentials belong in the platform/CI secret stores, never Git.
5. Create an encrypted OTA key pair with `npx @capgo/cli@8.123.2 key create`. The CLI stores the private key in the ignored `.capgo_key_v2` file and embeds only the public key in `capacitor.config.ts`. Copy the private key into the GitHub `CAPGO_PRIVATE_KEY` secret without committing or logging it. Configure the `VITE_API_URL` repository variable and `CAPGO_API_KEY` secret. The workflow at `.github/workflows/mobile-ota.yml` uploads compatible web-only updates when a `mobile-v<semver>` tag is pushed.

For a local Android build in PowerShell:

```powershell
$env:VITE_API_URL = 'https://i-waste.org/api'
npm run mobile:sync
$env:ANDROID_HOME = Join-Path $env:LOCALAPPDATA 'Android\Sdk'
$env:ANDROID_SDK_ROOT = $env:ANDROID_HOME
Push-Location android
.\gradlew.bat assembleDebug
Pop-Location
```
