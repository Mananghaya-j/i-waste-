# Local presentation data

The demo seed creates synthetic records only. Do not run it against production, a production clone, or a remote database.

## Prepare an isolated database

1. Create a new local PostgreSQL database named `iwaste_demo_local`. Do not restore production data into it.
2. In the untracked `backend/.env`, set:
   - `NODE_ENV=development`
   - `DATABASE_URL` to that local database on `127.0.0.1` or `localhost`
   - `DEMO_SEED_CONFIRM=LOCAL_ONLY`
   - `DEMO_ACCOUNT_PASSWORD` to a new local-only password of at least 16 characters
3. From `backend`, run `npm run prisma:generate`, `npm run prisma:migrate`, then `npm run db:seed:demo`.

The seed requires the explicit confirmation, exact demo database name, loopback connection, and loopback PostgreSQL server address. It refuses production mode, remote hosts, database tunnels, and collisions with non-demo records. It never prints the demo password. All three fictional roles use the email addresses `demo.resident@example.test`, `demo.admin@example.test`, and `demo.superadmin@example.test` with the local-only password you set.

The data includes labeled sample requests in supported states, three months of collection data, fictional junkshop reports, announcements, feedback/replies, notifications, and completed route trips. Trucks are left idle with no current street; demo trips have no GPS coordinates and are never marked active. Records and locations contain `DEMO ONLY` markers.

## Remove demo data

Keep this database dedicated to presentation data. When it is no longer needed, verify the target is the local `iwaste_demo_local` database and then drop that database using your local PostgreSQL administration tool. Do not run cleanup against any other database. The seed is manual and is never part of production startup or deployment.
