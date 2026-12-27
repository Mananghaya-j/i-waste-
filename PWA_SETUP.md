# PWA setup and deployment readiness

## Build and publish

1. Install dependencies and build from the repository root with `npm ci` and `npm run build`.
2. Publish the generated `dist/` directory to a static web host. This repository intentionally contains no provider-specific deployment configuration.
3. Configure the host to serve `index.html` for client-side routes and to send appropriate security headers. If using a Content Security Policy, allow the API origin and required map tile hosts in the relevant directives.
4. Configure the API before building the frontend. Set `VITE_API_URL=/api` only when the chosen host routes same-origin `/api` requests to the backend. Otherwise, set it to the backend's HTTPS API base URL, such as `https://api.example.com/api`.
5. Keep database credentials, signing secrets, and other private values on the backend. Vite-exposed `VITE_*` values are public.

The backend is a separate Node.js and PostgreSQL service. For production, use TLS for the database connection, set `NODE_ENV=production`, `SERVER_URL`, `CLIENT_URL`, `DATABASE_URL`, and a unique `JWT_ACCESS_SECRET` of at least 32 characters. Set `COOKIE_SECURE=true`, configure `TRUST_PROXY_HOPS` for the host's actual proxy chain, and provide an absolute private upload directory. Keep frontend and API on the same site, or use a same-origin API proxy, so secure refresh cookies work reliably.

## Test installation and offline behavior

1. Run `npm run dev` for local development. The Vite development server proxies `/api` to `API_PROXY_TARGET` (default `http://127.0.0.1:4000`).
2. In Chrome or Edge, check **Application → Manifest** and **Application → Service Workers** in DevTools.
3. Use **Network → Offline** after the app has loaded. Only the explicitly public dashboard endpoint uses network-first caching; authenticated and user-dependent API responses are not stored in the Cache API.
4. The manifest references the generated icons and preview screenshots under `public/icons` and `public/screenshots`.

## Test on a phone

Use the deployed HTTPS site or expose a preview over a secure HTTPS tunnel. Production QR codes use the website's origin; set `VITE_PUBLIC_URL` only for local or tunnel testing. A phone cannot access a development server through its own `localhost`; use the computer's reachable HTTPS origin.

Open the site on the phone and scan the install widget's website QR code. The device must be able to reach both the frontend and configured API.

For a local Wi-Fi demo, set `VITE_PUBLIC_URL=http://<computer-LAN-IP>:5173` in the root `.env.local`, restart Vite, and scan the install widget's website QR code. The phone and computer must be on the same trusted Wi-Fi network. The Vite server is configured to listen on network interfaces; allow port 5173 only on the private network if the firewall prompts. Do not use `localhost` in the QR URL, because on a phone it refers to the phone itself. Browser-based device location requires a secure HTTPS origin; the local HTTP LAN demo can display an explanatory message instead. Native apps require the device to grant location permission.

## Android packaging

- Build the existing Capacitor Android app with `npm run mobile:sync`, then run `.\gradlew.bat assembleRelease` from `android`. Mobile builds use `https://i-waste.org/api` by default and reject a different API base URL.
- Configure release signing with `ANDROID_KEYSTORE_PATH`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, and `ANDROID_KEY_PASSWORD` in the build environment or CI secret store. Keep the keystore and credentials private; retain the same keystore for future app updates.
- Place the signed APK at `public/downloads/i-WASTE.apk`. The website's install panel provides the direct download link and QR code; `public/_headers` sets the APK MIME type and attachment disposition. Production defaults to `https://i-waste.org/downloads/i-WASTE.apk`; set `VITE_APP_DOWNLOAD_URL` only to override it.
- The website QR opens the site; the APK QR downloads the APK. For tunnel testing, set `VITE_PUBLIC_URL` to the tunnel origin during development.
- For an Android Trusted Web Activity, replace the placeholders in `public/.well-known/assetlinks.json` with the exact Android application ID and signing-certificate SHA-256 fingerprint, then publish and verify that file on the same HTTPS origin.
- iOS distribution uses Apple signing and provisioning; it does not use `assetlinks.json`.
