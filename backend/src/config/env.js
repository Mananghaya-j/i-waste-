import 'dotenv/config'
import path from 'node:path'
import { z } from 'zod'

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DEV_ADMIN_AUTH_BYPASS: z.enum(['true', 'false']).default('false'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_URL: z.string().url(),
  GUIDE_LIVE_DB_PATH: z.string().min(1).optional(),
  SERVER_URL: z.string().url().optional(),
  CLIENT_URL: z.string().optional(),
  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_ACCESS_TTL: z.string().default('15m'),
  ADMIN_MFA_ENCRYPTION_KEY: z.string().optional().refine((value) => {
    if (!value) return true
    const key = Buffer.from(value, 'base64')
    return key.length === 32 && key.toString('base64') === value
  }, 'ADMIN_MFA_ENCRYPTION_KEY must be a base64-encoded 32-byte key'),
  REFRESH_TOKEN_DAYS: z.coerce.number().int().min(1).max(90).default(30),
  FRONTEND_ORIGINS: z.string().optional(),
  NATIVE_APP_ORIGINS: z.string().default('capacitor://localhost,https://localhost,http://localhost'),
  UPLOAD_DIR: z.string().optional(),
  UPLOAD_STORAGE: z.enum(['local', 'r2']).default('local'),
  R2_ACCOUNT_ID: z.string().optional(),
  R2_BUCKET: z.string().optional(),
  R2_ACCESS_KEY_ID: z.string().optional(),
  R2_SECRET_ACCESS_KEY: z.string().optional(),
  MAX_UPLOAD_BYTES: z.coerce.number().int().min(1024).max(20 * 1024 * 1024).default(8 * 1024 * 1024),
  COOKIE_SECURE: z.enum(['true', 'false']).default('false'),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(10).default(0),
})

const result = schema.safeParse(process.env)
if (!result.success) {
  throw new Error(`Invalid environment configuration: ${result.error.issues.map((issue) => issue.path.join('.')).join(', ')}`)
}
if (result.data.DEV_ADMIN_AUTH_BYPASS === 'true' && result.data.NODE_ENV !== 'development') {
  throw new Error('DEV_ADMIN_AUTH_BYPASS is only available when NODE_ENV=development')
}

const clientOrigins = result.data.CLIENT_URL ?? result.data.FRONTEND_ORIGINS
if (!clientOrigins) throw new Error('Invalid environment configuration: CLIENT_URL')

const clientOriginList = clientOrigins.split(',').map((origin) => origin.trim()).filter(Boolean)
if (!clientOriginList.length) throw new Error('Invalid environment configuration: CLIENT_URL')

for (const origin of clientOriginList) {
  let parsedOrigin
  try {
    parsedOrigin = new URL(origin)
  } catch {
    throw new Error('Invalid environment configuration: CLIENT_URL')
  }
  if (parsedOrigin.origin !== origin || (result.data.NODE_ENV === 'production' && parsedOrigin.protocol !== 'https:')) {
    throw new Error('Invalid environment configuration: CLIENT_URL')
  }
}

const nativeAppOrigins = result.data.NATIVE_APP_ORIGINS.split(',').map((origin) => origin.trim()).filter(Boolean)
const supportedNativeOrigins = new Set(['capacitor://localhost', 'https://localhost', 'http://localhost'])
if (!nativeAppOrigins.length || nativeAppOrigins.some((origin) => !supportedNativeOrigins.has(origin))) {
  throw new Error('Invalid environment configuration: NATIVE_APP_ORIGINS')
}

if (result.data.NODE_ENV === 'production') {
  const serverUrl = result.data.SERVER_URL ? new URL(result.data.SERVER_URL) : null
  if (!serverUrl || serverUrl.origin !== result.data.SERVER_URL || serverUrl.protocol !== 'https:') {
    throw new Error('Invalid environment configuration: SERVER_URL')
  }
  const databaseUrl = new URL(result.data.DATABASE_URL)
  if (!['postgres:', 'postgresql:'].includes(databaseUrl.protocol) ||
      !['require', 'verify-ca', 'verify-full'].includes(databaseUrl.searchParams.get('sslmode'))) {
    throw new Error('Invalid environment configuration: DATABASE_URL')
  }
  if (result.data.UPLOAD_STORAGE === 'r2') {
    if (!result.data.R2_ACCOUNT_ID || !result.data.R2_BUCKET ||
        !result.data.R2_ACCESS_KEY_ID || !result.data.R2_SECRET_ACCESS_KEY) {
      throw new Error('Invalid environment configuration: R2_ACCOUNT_ID, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY')
    }
  } else if (!result.data.UPLOAD_DIR || !path.isAbsolute(result.data.UPLOAD_DIR)) {
    throw new Error('Invalid environment configuration: UPLOAD_DIR')
  }
}

export const env = {
  ...result.data,
  DEV_ADMIN_AUTH_BYPASS: result.data.DEV_ADMIN_AUTH_BYPASS === 'true',
  FRONTEND_ORIGINS: [...new Set([...clientOriginList, ...nativeAppOrigins])],
  NATIVE_APP_ORIGINS: nativeAppOrigins,
  UPLOAD_DIR: result.data.UPLOAD_DIR || './src/uploads',
  COOKIE_SECURE: result.data.COOKIE_SECURE === 'true' || result.data.NODE_ENV === 'production',
}
