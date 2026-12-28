export const DEMO_DATABASE_NAME = 'iwaste_demo_local'

const loopbackHosts = new Set(['localhost', '127.0.0.1', '::1'])
const loopbackServerAddresses = new Set(['127.0.0.1', '::1'])

export function validateDemoSeedConfig({ databaseUrl, nodeEnv, confirmation, accountPassword }) {
  if (confirmation !== 'LOCAL_ONLY') {
    throw new Error('Set DEMO_SEED_CONFIRM=LOCAL_ONLY to confirm this local-only demo seed.')
  }
  if (nodeEnv === 'production') {
    throw new Error('Demo data cannot be seeded when NODE_ENV is production.')
  }
  if (typeof accountPassword !== 'string' || accountPassword.length < 16) {
    throw new Error('Set a local-only DEMO_ACCOUNT_PASSWORD of at least 16 characters.')
  }
  if (!databaseUrl) throw new Error('DATABASE_URL is not configured.')

  let parsedUrl
  try {
    parsedUrl = new URL(databaseUrl)
  } catch {
    throw new Error('DATABASE_URL must be a valid PostgreSQL URL.')
  }

  if (!['postgres:', 'postgresql:'].includes(parsedUrl.protocol)) {
    throw new Error('Demo data requires a local PostgreSQL database.')
  }

  const hostname = parsedUrl.hostname.replace(/^\[|\]$/g, '').toLowerCase()
  if (!loopbackHosts.has(hostname)) {
    throw new Error('Demo data can only be seeded into a loopback/local database.')
  }

  let databaseName
  try {
    databaseName = decodeURIComponent(parsedUrl.pathname.replace(/^\/+/, ''))
  } catch {
    throw new Error('DATABASE_URL must use the dedicated local demo database.')
  }
  if (databaseName !== DEMO_DATABASE_NAME) {
    throw new Error(`Demo data requires the dedicated ${DEMO_DATABASE_NAME} database.`)
  }

  return { databaseName }
}

export function assertDemoDatabaseIdentity(identity) {
  if (identity?.database_name !== DEMO_DATABASE_NAME ||
      !loopbackServerAddresses.has(identity?.server_address)) {
    throw new Error('The connected database is not the dedicated local demo database.')
  }
}
