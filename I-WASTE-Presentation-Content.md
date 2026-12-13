# i-WASTE Presentation Content

Presentation-ready briefing for client, community, and administrator audiences. The content below reflects the application screens, routes, and API documented in this repository. Replace sample screenshots with current deployment screenshots before presenting.

## One-sentence introduction

**i-WASTE (Integrated Waste Access System, Tracking and Education)** is a community waste-services platform for Barangay Bagong Silangan that brings resident service requests, public collection tracking, community updates, and administrator operations together in one web and mobile-ready experience.

## Suggested slide deck

### Slide 1 — i-WASTE: Waste services, connected

- Integrated Waste Access System, Tracking and Education
- Built for residents and waste-service administrators in Barangay Bagong Silangan
- One place to request services, follow progress, and coordinate collection operations

**Talk track:** “i-WASTE connects the public-facing service experience with the operational tools staff use to manage requests and collections.”

### Slide 2 — The service experience i-WASTE supports

- Residents need a clear way to request collection or report local environmental concerns.
- Staff need requests, assignments, fleet activity, and service records in a coordinated workflow.
- i-WASTE provides a shared digital process from request submission through status updates and operational reporting.

**Position this as the platform’s value proposition**, not as a claim about measured local problems or proven impact.

### Slide 3 — One platform, two experiences

- **Resident experience:** public information, service request forms, collection tracking, request status, and community updates.
- **Administration experience:** dashboard, request handling, staff and truck assignment, fleet and route tools, announcements, and reporting.
- **Web:** responsive browser-based site with installable Progressive Web App (PWA) support.
- **Mobile:** Capacitor-based Android and iOS project configuration reuses the React experience.
- Residents can browse public information and request tracking; resident accounts add a personal sign-in/profile experience.

**Important:** The repository contains mobile build configuration. Do not claim that the app is already published in app stores or available for download unless that has been separately confirmed.

### Slide 4 — Resident home and public information

- Home page brings collection tracking and common service actions together.
- Quick actions include waste/oil pickup, missed-collection reporting, tree/waterway requests, and recyclable collection.
- Public overview displays community and collection metrics when data is available.
- Upcoming clean-up drives and links to wider community information help keep residents informed.
- Signed-in residents can open **My requests** from the navigation, home quick actions, or profile to review current and past submissions across service types.
- Navigation includes Home, Tracking, My requests (signed-in residents), Request status, Services, Community, Reports, and About.

**Talk track:** “Residents can start with the task they need, without having to understand the internal department workflow.”

### Slide 5 — Resident services

**Waste and cooking-oil pickup**
- Request normal household waste, bulky/special waste, or used cooking oil.
- Provide contact number, pickup address, category details, and a supporting photo.
- Special waste and oil requests collect additional relevant details.

**Tree cutting and pruning**
- Request pruning or cutting, or report a hazardous tree.
- Provide location, tree/request details, hazard description, and a photo.
- A DENR reference or document may be relevant for private-land work; the API documentation says it is optional at submission.

**Canal and waterway cleaning**
- Report a clogged or dirty canal, drainage, or public waterway.
- Include the location, description, and photo.

**Recyclables**
- Describe recyclable material, provide photos and an indicative estimated weight.
- Select pickup or drop-off fulfillment, address, and preferred date.
- Material examples include plastic, paper/cardboard, metal, and glass.

### Slide 6 — From request to resolution

1. Choose a service and complete its form.
2. Provide the required contact/location details and supporting evidence.
3. Submit the request and keep its unique reference number.
4. Track the reference online to see the current status and timestamped status history, or use **My requests** to see all submissions linked to the signed-in account and load older records.
5. Administrators review, assign, schedule, and update work through completion or rejection.

**Statuses:** Submitted → Under Review → Scheduled → In Progress → Completed; a request can also be Rejected.

Public tracking shows the request reference, current status, and status timeline. It does **not** show reporter contact details or internal notes.

### Slide 7 — Tracking, transparency, and community

- Public route tracker lets visitors select routes and view route stops and active trip information.
- Route/timeline progress is based on administrator-recorded trip checkpoints, entered through QR check-ins or manual route-stop updates.
- Any administrator can update a truck’s status or current stop, change its active route, or remove it from a route; canceled trip records remain in history.
- Estimated arrivals can be displayed when enough prior route timing data exists; estimates are not guarantees.
- The site explicitly states that truck positions reflect recorded or manually set checkpoints, **not GPS**.
- Request tracking is available by reference number without exposing personal details.
- Community pages display published events, activities, announcements, memos, and ordinance references.
- Signed-in residents can RSVP to eligible published events and activities.
- Environmental reports support illegal-dumping and missed-collection reports, including an anonymous option.

**Fictional tracking example for the presentation (not live or real service data):**

| Demo field | Sample value |
|---|---|
| Route | DEMO ROUTE - FICTIONAL |
| Trucks | DEMO-TRUCK-01 and DEMO-TRUCK-02 |
| Trips | DEMO-TRIP-ACTIVE-01 and DEMO-TRIP-ACTIVE-02 |
| Recorded checkpoints | DEMO STOP 1 and DEMO STOP 2 |
| Map note | Two fictional trucks appear on the same demo route |
| Example ETA | Estimated dynamically using two fictional historical trips |
| Tracking source | Simulated checkpoint entries for presentation only |

Put a visible **“DEMO DATA — FICTIONAL”** label beside this example. Do not enter these values into production records or describe them as actual truck locations, real trips, or GPS tracking.

### Slide 8 — Administrator dashboard and request handling

- Operational overview includes pending/active requests, urgent items, and fleet availability.
- Dashboard prioritizes urgent and newly submitted requests and links to common tasks.
- Administrators can filter and review pickup, tree, waterway, environmental, and recyclable requests.
- Request records include reference, service type, location/details, submission time, and status.
- Staff can update status, add internal notes, assign personnel, and attach proof of completion.
- Pickup and recyclable completion records support actual collected-weight entry.
- Environmental reports can be assigned to an investigator; pickup/recyclable requests can be assigned a truck.
- Administrator notifications include live updates with reconnection behavior.

### Slide 9 — Fleet, routes, and collections

- Register and update trucks, vehicle details, status, and assigned administrator.
- Create truck QR codes for operational verification/check-in.
- Maintain routes and ordered street checkpoints; route coordinates are optional.
- Create trip tickets, record checkpoint arrivals/completions, and complete trips.
- View truck status, route information, active collection activity, and trip history.
- Public/admin map views use the latest recorded checkpoint and available route coordinates.

**Accurate description:** “Checkpoint-based collection tracking,” not real-time GPS vehicle tracking.

### Slide 10 — Community, personnel, and management

- Publish and maintain community events, activity schedules, announcements, memos, and ordinance references.
- Maintain an active dispatch personnel roster and assign personnel to requests.
- Review registered user accounts.
- **ADMIN and SUPER_ADMIN** can perform the same operational administration: requests, fleet/routes, announcements, personnel, and reporting.
- **SUPER_ADMIN only:** change resident/admin roles, set temporary passwords, and delete eligible accounts.
- Personnel roster records are dispatch records; they are not administrator login accounts.

### Slide 11 — Reporting and service insight

- Monthly waste/recycling volume summaries, with optional month, truck, and household/address filters.
- Breakdown by household and truck; includes recorded junkshop recyclable material totals.
- Analytics view shows service-request counts by week, month, or year.
- Export supported report formats include CSV, Excel (XLSX), and PDF for server-generated exports.
- Trip/activity exports and monthly volume exports support operational review.
- Completion measurements provide the basis for recorded waste, recyclables, composting, and landfill summaries.
- Reports reflect recorded data; historical collections without weight measurements are not automatically backfilled.

### Slide 12 — Accounts, privacy, and safeguards

- Resident registration collects name and email; contact number is optional.
- Passwords must be at least 12 characters.
- Shared sign-in routes residents and administrators to the correct portal based on role.
- Email verification is currently optional for sign-in.
- Five consecutive invalid resident/admin password attempts trigger a 15-minute lockout.
- Browser access tokens remain in memory; refresh uses an HttpOnly cookie. Native refresh tokens use iOS Keychain/Android Keystore integration.
- Attachments are private and access-controlled; public request tracking is status-only.
- Production configuration is designed for HTTPS and a PostgreSQL-backed service.

### Slide 13 — Typical resident demo

1. Open the public home page and point out service shortcuts and collection tracking.
2. Open **Services** and compare the four request types.
3. Walk through a pickup or environmental-report form without submitting sample personal data.
4. Show the submission reference/confirmation flow using a prepared test request.
5. Open **Request status** and look up that request by reference.
6. Show route checkpoints and explain that positions are based on recorded check-ins, not GPS.
7. Open **Community** to show events, updates, and resident RSVP.

### Slide 14 — Typical administrator demo

1. Sign in with an administrator demo account and show the dashboard overview.
2. Review a prepared request, change its status, and demonstrate assignment fields.
3. Show schedule, truck/fleet, route, and map views; explain QR/checkpoint workflow.
4. Open notifications and announcements/personnel management.
5. Show a report/analytics view and one export.
6. If demonstrating user administration, explain that elevated user-account controls are limited to SUPER_ADMIN.

**Demo safety:** Use seeded/test records and non-sensitive contact information. Do not expose real resident details, uploaded evidence, account credentials, or deployment secrets on a presentation screen.

### Slide 15 — Value to each audience

**For residents**
- Clear entry point for common waste and environmental services.
- Reference-based request follow-up.
- Better visibility into route checkpoints and community updates.
- A resident account and profile for a more personalized experience.

**For administrators**
- A consolidated queue for multiple request categories.
- Assignment and completion records for staff and collections.
- Fleet/route coordination and checkpoint-based trip records.
- Trends and exportable service/volume data for review.

**Outcome statement:** These are capabilities intended to support service access and operational coordination. Quantified savings, response-time improvements, diversion rates, or satisfaction gains must be measured from actual deployment data before being claimed.

### Slide 16 — Deployment and items to confirm

- The codebase includes a React frontend, Express API, PostgreSQL/Prisma data layer, PWA assets, and Capacitor Android/iOS projects.
- Production deployment requires configured HTTPS hosting, API/database, file storage, and secrets.
- Password recovery email delivery requires an email-provider integration before it can deliver reset links.
- The current PWA offline behavior caches only the explicitly public dashboard endpoint; authenticated and user-specific API responses are not cached for offline use.
- Local disk attachments are not shared across multiple API instances; production multi-instance hosting needs durable private shared/object storage.
- iOS signing/building requires macOS and Xcode; mobile distribution and store approval are separate release steps.
- Before a client presentation, confirm the live URL, account provisioning, current data, hosting status, mobile distribution status, privacy notice, and support/contact details.

## Quick role comparison

| Capability | Public visitor / resident | ADMIN | SUPER_ADMIN |
|---|---|---|---|
| Browse public information and route/request tracking | Yes | Yes | Yes |
| Submit service requests and environmental reports | Public forms are available; required fields vary by service | Yes | Yes |
| Maintain and follow a resident profile | Registered resident | Own account profile | Own account profile |
| Review and manage service requests | No | Yes | Yes |
| Manage trucks, routes, and trip operations | Public route view only | Yes | Yes |
| Manage announcements and personnel | No | Yes | Yes |
| View operational reports and analytics | Public dashboard metrics only | Yes | Yes |
| Change roles, set temporary passwords, delete eligible accounts | No | No | Yes |

## Key terminology for the presenter

- **Reference number:** Unique identifier a resident keeps to check request status.
- **Trip ticket:** Administrator-recorded collection trip with route and checkpoint events.
- **Checkpoint-based tracking:** Truck/route progress derived from recorded stops, not GPS telemetry.
- **Personnel assignment:** Dispatch roster assignment to service work; does not create a login account.
- **SUPER_ADMIN:** Elevated account-management role, distinct from day-to-day operations administration.
- **PWA:** Installable web application experience supported by the browser and site manifest.

## Claims to avoid unless independently verified

- “The trucks are tracked by GPS in real time.”
- “The mobile app is published in Google Play or the Apple App Store.”
- “The platform guarantees a pickup time or estimated arrival.”
- “Password reset email is operational in production.”
- “The service has reduced waste, improved response time, or increased recycling by a specific amount.”
- “The platform works fully offline.”
- “All submitted service requests are anonymous” (anonymity behavior depends on request type; anonymous reporting is specifically available for environmental reports).

## Source files used to prepare this brief

- `README.md` and `PWA_SETUP.md` — platform/deployment and PWA/mobile context.
- `backend/API.md` — documented roles, services, security, tracking, reporting, and operational constraints.
- `frontend/src/routes/App.jsx` and `frontend/src/pages/` — user-facing routes and screens.
- `frontend/src/pages/AdminPortal.jsx` and `frontend/src/components/FleetManagement.jsx` — administrator workflow and fleet tools.
- `backend/prisma/schema.prisma` — data entities and role model.
