import jwt from 'jsonwebtoken'
import { prisma } from '../database/prisma.js'
import { env } from '../config/env.js'
import { AppError } from '../utils/errors.js'

export async function authenticate(req, res, next) {
  if (env.DEV_ADMIN_AUTH_BYPASS) {
    const user = await prisma.user.findFirst({
      where: { status: 'ACTIVE', role: { in: ['ADMIN', 'SUPER_ADMIN'] } },
      orderBy: { createdAt: 'asc' },
      select: { id: true, role: true, status: true, permissions: true, tokenVersion: true, passwordChangeRequired: true },
    })
    if (!user) return next(new AppError(503, 'Create an active administrator account before using the development admin bypass.', 'DEV_ADMIN_NOT_FOUND'))
    req.user = user
    req.accessTokenExpiresAt = null
    return next()
  }

  const header = req.get('authorization')
  if (!header?.startsWith('Bearer ')) return next(new AppError(401, 'Authentication required.', 'UNAUTHENTICATED'))

  let payload
  try {
    payload = jwt.verify(header.slice(7), env.JWT_ACCESS_SECRET, { algorithms: ['HS256'] })
    if (typeof payload !== 'object' || !payload.sub) throw new Error('Invalid token')
  } catch {
    return next(new AppError(401, 'Invalid or expired access token.', 'INVALID_TOKEN'))
  }

  const user = await prisma.user.findUnique({
    where: { id: payload.sub },
    select: { id: true, role: true, status: true, permissions: true, tokenVersion: true, passwordChangeRequired: true },
  })
  if (!user || user.status !== 'ACTIVE') return next(new AppError(401, 'Authentication required.', 'UNAUTHENTICATED'))
  if ((payload.tokenVersion ?? 0) !== user.tokenVersion) {
    return next(new AppError(401, 'This session is no longer valid. Sign in again.', 'INVALID_TOKEN'))
  }
  const isPasswordChangeRequest = req.baseUrl === '/api/auth' &&
    req.path === '/password/change' && req.method === 'POST'
  if (user.passwordChangeRequired && !isPasswordChangeRequest) {
    return next(new AppError(403, 'Change your temporary password before continuing.', 'PASSWORD_CHANGE_REQUIRED'))
  }
  req.user = user
  req.accessTokenExpiresAt = payload.exp ? payload.exp * 1000 : null
  return next()
}

export function authorize(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return next(new AppError(403, 'You do not have permission to perform this action.', 'FORBIDDEN'))
    }
    return next()
  }
}

export function requirePermission(permission) {
  return (req, res, next) => {
    if (!req.user || req.user.role === 'SUPER_ADMIN' || !req.user.permissions.includes(permission)) {
      return next(new AppError(403, 'You do not have permission to perform this action.', 'FORBIDDEN'))
    }
    return next()
  }
}

export function requireAdminOrSuperAdmin() {
  return (req, res, next) => {
    if (!req.user || !['ADMIN', 'SUPER_ADMIN'].includes(req.user.role)) {
      return next(new AppError(403, 'You do not have permission to perform this action.', 'FORBIDDEN'))
    }
    return next()
  }
}
