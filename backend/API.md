# i-WASTE Backend API

Base URL: `/api`. All dates are ISO-8601 UTC. JSON errors use `{ "error": { "code": "...", "message": "..." } }`; paginated responses use `{ "data": [], "pagination": { "page", "limit", "total", "pages" } }`.

## Database design

PostgreSQL remains the source of truth for accounts, authorization, routes, and trips. Guide live positions and breadcrumbs are stored separately in the local SQLite database configured by `GUIDE_LIVE_DB_PATH`; this database uses WAL mode and does not replace PostgreSQL. Prisma models include `users`, refresh/reset tokens, audit logs, trucks, routes and ordered route checkpoints, trip tickets and checkpoints, pickup/tree/waterway/environmental/recyclables requests, accredited junkshops and monthly material reports, private attachments, announcements, event RSVPs, community feedback, personnel and request-personnel assignments, and notifications. Completed pickup and recyclable collections store measured kilograms; environmental reports can be assigned to an active admin. Request records carry UUID primary keys and unique human-readable reference numbers.

Trip location normally comes from administrator trip-ticket/checkpoint events. When an active trip is assigned to a Guide, the Guide can explicitly start phone GPS sharing; coordinates are stored only for that active trip and cleared when it is cancelled or completed. Map-ready route coordinates are optional.

## Authentication and access

- `POST /auth/register` — create a resident; requires full name, email, and a 12+ character password. Email verification is currently optional and is not required for sign-in.
- `POST /auth/guest` — describes guest-accessible public features; does not issue credentials.
- `POST /auth/login` — shared resident and administrator email/password login; returns a short-lived access JWT and sets an HttpOnly refresh cookie. Administrators who enabled optional TOTP MFA first receive `{ "mfaRequired": true }`, then resubmit their credentials with `mfaCode`. The frontend redirects to the appropriate portal based on account role.
- `POST /auth/admin/login` — legacy admin-only endpoint retained for compatibility; the frontend uses the shared `/auth/login` endpoint.
- `POST /auth/refresh` — rotates the refresh token cookie and returns a new access JWT.
- `POST /auth/logout` — revokes the refresh token and clears its cookie.
- `POST /auth/native/login`, `/auth/native/refresh`, `/auth/native/logout` — native-app session endpoints. Native login uses the same optional `mfaCode` challenge. Native refresh tokens are returned only to the client for Keychain/Keystore storage, rotated on refresh, hashed in the database, and revoked on logout; native requests do not use browser cookies.
- `POST /auth/email/verify` — consumes a single-use, expiring email verification token.
- `POST /auth/password/change` — authenticated; body: `currentPassword`, `newPassword`.
- `POST /auth/password/reset` — privacy-preserving reset preparation response. A mail provider must be configured before this can deliver a reset link; this endpoint never returns a reset token.
- `GET /auth/profile`, `PATCH /auth/profile` — authenticated user's own name and contact details; email and role are read-only.
- `GET /auth/profile/photo`, `PUT /auth/profile/photo` — authenticated user's private profile picture; JPG, PNG, or WebP, up to 5 MB.
- `GET /auth/mfa/admin/status`, `POST /auth/mfa/admin/enroll`, `POST /auth/mfa/admin/confirm`, `POST /auth/mfa/admin/disable` — authenticated admin/super-admin-only optional TOTP enrollment and management. Enrollment requires `ADMIN_MFA_ENCRYPTION_KEY`; confirmation returns one-time recovery codes. The key is configured only in the Node backend secret store.
- `GET /users/roles` — admin and super-admin paginated user list.
- `PATCH /users/:id/role` — super-admin-only; set a non-super-admin account to `RESIDENT`, `ADMIN`, or `GUIDE`. Self-role changes and edits to super-admin accounts are rejected. A Guide cannot be demoted while assigned to an active trip. Role changes revoke the user's refresh sessions; demoting an admin also clears their truck assignments and report-investigator assignments.
- `PATCH /users/:id/password` — super-admin-only; sets a temporary password for a resident, Guide, or admin account. The account must change it at next sign-in; existing access and refresh sessions are invalidated.
- `DELETE /users/:id` — super-admin-only; permanently deletes a resident, Guide, or admin account, but not the acting account or a super-admin account. Deletion is rejected when the account authored trip tickets, announcements, or junkshop reports so operational audit attribution is retained.

Send short-lived access tokens as `Authorization: Bearer <token>`; they remain in frontend memory. Refresh cookies are HttpOnly, SameSite=Strict, path-scoped, and Secure in production. Native refresh tokens are stored in platform secure storage and are never persisted in browser storage. Refresh, logout, and login requests validate the trusted Origin. Exact Capacitor origins `capacitor://localhost`, `https://localhost`, and `http://localhost` are allowed for the native WebViews; other production origins must be explicitly configured as HTTPS `CLIENT_URL` values. Roles are `RESIDENT`, `ADMIN`, `SUPER_ADMIN`, and `GUIDE`. Admins and super-admins have the same access to operational administration, including request handling, fleet and route management, reporting, announcements, personnel, and shared settings. Guides can only read their assigned active trip and update that trip's GPS coordinates. Only super-admins can change account roles or passwords, or delete accounts. Five consecutive invalid password attempts lock resident, Guide, and admin accounts for 15 minutes. Super-admin accounts are exempt from account lockout; the API's IP-based rate limits still apply.

Email verification is currently not required for login. The verification endpoint and token model remain available for compatibility, but new resident and admin accounts do not require verification to sign in.

## Services and tracking

- `GET /trucks`, `GET /routes`, `GET /trips/public`, `GET /trips/:id` — public tracking data. Public truck listings omit QR secrets and public trip history is capped at the latest 100 matching records. `GET /trips/events` is a public Server-Sent Events stream that signals resident clients to refresh when committed fleet or stop data changes.
- `GET /trucks/manage` — admin and super-admin fleet data; both roles can manage the full fleet.
- `GET /trucks/qr/:code` — authenticated admin or super-admin QR verification.
- `POST /trucks`, `PUT /trucks/:id` — admin or super-admin fleet registration and updates. Both roles can manage any truck and assign it to an active admin. Truck creation returns a QR data URL.
- `POST /routes`, `PUT /routes/:id`, `GET /routes/manage` — admin or super-admin route/checkpoint maintenance, including inactive routes. Public `GET /routes` continues to list active routes only.
- `POST /trips`, `POST /trips/:id/checkpoints`, `PATCH /trips/:id/position`, `PATCH /trips/:id/route`, `POST /trips/:id/cancel`, `POST /trips/:id/complete`, `GET /trips` — admin or super-admin trip-ticket operations and historical records for all trucks. Dispatch accepts an optional active `GUIDE` account and an optional ISO-8601 `estimatedArrivalAt`; when no Guide is assigned, an estimated arrival is required. Any admin may assign an available Idle or Route Completed truck, manually set any active truck's stop, change its route, or remove it from its route. Dispatch rejects trucks with an active trip or unavailable status. Changing routes cancels the existing ticket and starts a fresh one; removing a truck cancels its active ticket, clears its GPS point, and sets it to Idle. Both keep the old ticket in history. GPS updates are rejected once a trip is no longer active. The legacy manual checkpoint endpoint remains available; the tracking UI uses a single truck QR verification during dispatch instead of per-stop QR scans. Route completion remains limited to the truck's assigned administrator. `GET /trips/route-changes?truckId=<uuid>` returns audited route-change history for admins.
- `GET /trips/guide/active`, `PATCH /trips/:id/gps` — Guide-only endpoints for reading the signed-in Guide's active dispatch and sending latitude/longitude updates. GPS collection begins only after the Guide explicitly starts it from the Guide tracking page. Within 50 m of a mapped route checkpoint, the GPS update automatically sets the truck's current street; no checkpoint QR scan is needed.
- `POST /guides/location` — Guide-only, route-assigned single or batched (up to 50) location pings stored idempotently in local SQLite; timestamps are limited to 24 hours of server time.
- `GET /guides/active` — public live positions updated within the last 10 minutes; responses omit account contact fields and are cached in memory for four seconds.
- `POST /pickup-requests` — resident, guest, or anonymous pickup submission.
- `POST /tree-requests` — tree cutting/pruning; multipart `photo` is required. A DENR reference or `denrDocument` may be included for private-land requests but is optional for submission.
- `POST /waterway-requests` — multipart `photo` is required.
- `POST /environmental-reports` — multipart `photo` is required; the resident selects illegal dumping or missed collection. `anonymous=true` omits reporter identity; identified reports require a phone number or email.
- `POST /recyclables-requests` — multipart `materials` JSON array (one to eight unique material types with liters per material), `materialType` matching the first entry, `fulfillment`, and `preferredDate`; `pickupAddress` and 1-5 `photos` are required for `Pickup` and omitted for `Drop-off`. Older clients may continue sending the existing single `materialType` and optional estimated weight fields.
- `GET /{pickup-requests|tree-requests|waterway-requests|environmental-reports|recyclables-requests}` — authenticated, paginated list; residents see their own records, admins see all.
- `GET /{collection}/track/:referenceNo` — public status tracking; does not return reporter contact details.
- `GET /requests/track/:referenceNo` — public tracker resolving any supported request prefix and returning a status history timeline. Recyclable requests include `salePricePhp` only when an administrator has set a total sale amount; other request types never expose it.
- `PATCH /{collection}/:id/status` — admin status transitions, completion proof uploads, and dispatch assignment. The multipart `assignedPersonnelIds` field accepts comma-separated active personnel roster IDs; an empty value clears current assignments. Completing pickup requests requires actual `measuredWasteKg`, with optional `measuredRecyclablesKg` and `measuredCompostKg` (kilograms). Completing a recyclable request requires `actualCollectedKg`. Recyclable requests may also receive an optional `salePricePhp` total in PHP (up to two decimal places); sending an empty value clears it. Environmental reports can be assigned to an active admin with `assignedInvestigatorId`.
- `GET /notifications`, `PATCH /notifications/:id/read` — authenticated user's notifications. Admins and super-admins can open `GET /notifications/stream` as an authenticated Server-Sent Events stream; it delivers committed notifications to the matching account and closes at access-token expiry so the client can refresh and reconnect. In-process delivery is immediate, with a short database-polling fallback for notifications created by another API instance.
- `GET /attachments/:id` — private attachment download; request owner, or an admin/super-admin with access to the relevant report or request.
- `GET /public/dashboard` — public aggregate dashboard metrics computed from database requests, trucks, trips, measurements, and resident accounts.
- `GET /dashboard/stats` — admin and super-admin operational request, pending-approval, complaint, and six-month activity counts, plus active-truck IDs and latest recorded streets.
- `GET /announcements` — public published events, activity schedules, greetings, announcements, memos, and ordinance references. Signed-in residents receive their RSVP status.
- `POST /announcements/:id/rsvp` — authenticated resident RSVP for a published community event or activity schedule.
- `POST /community-feedback` — authenticated user submits a suggestion or praise (type plus a 3–2,000 character message); the submission is stored and audited, and active admins receive an alert.
- `GET /community-feedback?page=1&limit=20` — admin and super-admin paginated feedback inbox, including any saved reply.
- `PATCH /community-feedback/:id/reply` — admin and super-admin save or update a 3–2,000 character reply; the reply author and time are recorded.
- `GET /announcements/:id/rsvps?page=1&limit=20` — admin and super-admin paginated attendee names and join times for a community event/activity schedule.
- `GET /announcements/manage`, `POST /announcements`, `PATCH /announcements/:id`, `DELETE /announcements/:id` — admin and super-admin announcement management. Create/update accepts an optional multipart `image`; an image is public only while linked to a published announcement.
- `GET /personnel` — admin and super-admin personnel roster.
- `POST /personnel`, `PATCH /personnel/:id` — add personnel or update their name, position, and active status. Personnel are dispatch records, not login accounts. Existing assignments are retained when a person is deactivated.
- `GET /reports/volumes?month=YYYY-MM[&truckId=<uuid>&household=<address>]` — admin-permission-protected monthly measured-weight summary, grouped by household address and truck; the household filter matches part of an address without case sensitivity. Includes accredited junkshop material totals by category and shop.
- `GET /reports/analytics?period=weekly|monthly|annually` — admin and super-admin request counts grouped by UTC day for the latest seven days, calendar month for the latest twelve months, or calendar year for the latest five years.
- `GET /reports/export?type=volumes&month=YYYY-MM[&truckId=<uuid>&household=<address>]&format=csv|xlsx|pdf` — export the filtered monthly volumes. Landfill kilograms are total measured kilograms minus recyclable kilograms.
- `GET /reports/export?type=pickup|land|water|environmental|trips&format=csv|xlsx|pdf&from=<date>&to=<date>` — admin-permission-protected export, capped at 5,000 records; each export is audited. CSV is the default.
- `GET /reports/export?type=city-hall&format=csv|xlsx|pdf&from=<date>&to=<date>` — audited comprehensive City Hall summary with service-request statuses, measured collection and recycling totals, fleet activity, and environmental-report counts. It aggregates records and excludes resident names, contact details, and household addresses. Excel downloads use separate sheets; CSV and PDF include labeled sections.
- `GET /junkshops` — active accredited junkshops, available only to admins with `reports:manage` and super-admins.
- `POST /junkshops` — register an accredited junkshop with its name, accreditation number, address, and optional contact details. Duplicate accreditation numbers are rejected and the action is audited.
- `GET /junkshop-reports?page=1&limit=10` — protected recent monthly reports, including material measurements and private supporting-document metadata.
- `POST /junkshop-reports` — protected multipart report submission. Fields: `junkshopId`, `month` (`YYYY-MM`), optional `truckId`, `householdAddress`, and `notes`, `materials` (JSON array of category, quantity/unit, weight in kg, and volume in m³), and 1–5 `supportingDocuments` files. Material rows and files are validated; records are audited and included in monthly reports and exports.

Volume reports include only collections with measurements recorded at completion; historical requests without measurements are not backfilled. Monthly junkshop reports contribute their recorded recyclable weight to diversion totals and, when provided, household/truck breakdowns. Landfill disposal is never reported as a negative value; an overage warning is included when recyclable measurements exceed the recorded collection weight. Household grouping uses the recorded pickup address or report household address.

Request statuses are `SUBMITTED`, `UNDER_REVIEW`, `SCHEDULED`, `IN_PROGRESS`, `COMPLETED`, and `REJECTED`. Truck statuses are `ACTIVE`, `IDLE`, `MAINTENANCE`, `ROUTE_COMPLETED`, and `UNLOADING_LANDFILL`. A truck unloading at the landfill cannot start another trip until an admin marks unloading complete and sets its status to `IDLE`. Query list endpoints with `page` (1-based), `limit` (1-100), and optional `status`.

New request references contain 64 bits of random entropy. Existing 48-bit references remain trackable. Status history starts at submission for new records; for records created before this migration, only submission and the latest known status can be reconstructed because intermediate updates were not stored.

## Attachments

Multipart files are held in memory only for validation, checked against allowed MIME types and magic bytes, then written with random names and restrictive file permissions. Uploads are not served statically. Local disk is suitable only when the deployment provides a durable private volume and backups; production multi-instance deployments should replace `src/utils/attachments.js` with private object storage and expiring authorized downloads. Maximum size is configured with `MAX_UPLOAD_BYTES`.

## Local setup

1. Use Node.js 20+ and PostgreSQL. From `backend`, copy `.env.example` to `.env`; set `SERVER_URL`, `CLIENT_URL`, a TLS-enabled `DATABASE_URL`, a strong random `JWT_ACCESS_SECRET` (32+ characters), and initial superadmin values. `FRONTEND_ORIGINS` remains supported for existing environments; `CLIENT_URL` is preferred. `NATIVE_APP_ORIGINS` defaults to the three exact Capacitor WebView origins documented above.
2. Install dependencies with `npm install`.
3. Generate the client and apply migrations with `npm run prisma:generate` and `npm run prisma:migrate`.
4. Bootstrap the initial superadmin using `npm run db:seed`, then remove the seed credentials from the environment.
5. Start with `npm run dev`; `GET /health` returns `{ "ok": true, "db": "ok" }` when PostgreSQL and local SQLite are available.

## Production deployment

- Terminate HTTPS at a trusted reverse proxy/load balancer; production requests without HTTPS are rejected. Set `SERVER_URL` to the public HTTPS API origin, `CLIENT_URL` to the exact HTTPS frontend origins, and `COOKIE_SECURE=true`.
- If deployed behind a proxy, set `TRUST_PROXY_HOPS` to the exact number of trusted hops; do not trust arbitrary forwarded headers.
- Use a managed PostgreSQL instance with TLS (`sslmode=require` or stronger), least-privilege database credentials, automated backups, and tested restore procedures.
- Inject secrets from a secret manager, never commit `.env`; rotate JWT/database credentials and remove bootstrap seed variables after initialization. Production startup requires HTTPS origins, TLS database connections, and an absolute upload-volume path.
- Run `npm run prisma:migrate` as a controlled release step before rolling out application instances. Run multiple stateless API instances behind a load balancer; use private durable/object storage for attachments.
- Configure outbound email and implement delivery/consumption for password-reset tokens before enabling account recovery in production.
- Monitor structured application logs, database health, rate-limit events, disk usage, and failed authentication; avoid logging credentials, tokens, or report contents.
- Consider malware scanning for uploads, retention/deletion policies, a formal privacy notice, and a government-approved incident response process.

Email delivery and production object storage require deployment integrations. The notification stream uses in-process delivery plus database polling, so it works across stateless API instances without a separate pub/sub service. Tracking event delivery is process-local; resident clients also refresh active-trip data every 60 seconds to recover updates across API instances or stream interruptions.
