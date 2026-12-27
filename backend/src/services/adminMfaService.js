import bcrypt from 'bcryptjs'
import QRCode from 'qrcode'
import { prisma } from '../database/prisma.js'
import { env } from '../config/env.js'
import { AppError } from '../utils/errors.js'
import { writeAudit } from '../utils/audit.js'
import {
  decryptMfaSecret,
  encryptMfaSecret,
  generateMfaSecret,
  generateRecoveryCodes,
  hashRecoveryCode,
  readMfaEncryptionKey,
  verifyTotpCode,
} from './adminMfaSecurity.js'

const adminRoles = ['ADMIN', 'SUPER_ADMIN']

function requireAdmin(user) {
  if (!user || !adminRoles.includes(user.role)) {
    throw new AppError(403, 'You do not have permission to manage administrator MFA.', 'FORBIDDEN')
  }
}

function requireEncryptionKey() {
  const key = readMfaEncryptionKey(env.ADMIN_MFA_ENCRYPTION_KEY)
  if (!key) throw new AppError(503, 'Administrator MFA is not configured on this server.', 'MFA_UNAVAILABLE')
  return key
}

export async function getStatus(user) {
  requireAdmin(user)
  const stored = await prisma.user.findUnique({
    where: { id: user.id },
    select: { mfaSecretEncrypted: true, mfaEnabledAt: true },
  })
  return {
    available: Boolean(readMfaEncryptionKey(env.ADMIN_MFA_ENCRYPTION_KEY)),
    enabled: Boolean(stored?.mfaEnabledAt),
    enrollmentPending: Boolean(stored?.mfaSecretEncrypted && !stored?.mfaEnabledAt),
  }
}

export async function beginEnrollment(user, password, req) {
  requireAdmin(user)
  const key = requireEncryptionKey()
  const stored = await prisma.user.findUnique({
    where: { id: user.id },
    select: { id: true, role: true, email: true, passwordHash: true, mfaEnabledAt: true },
  })
  if (!stored || !adminRoles.includes(stored.role)) {
    throw new AppError(403, 'You do not have permission to manage administrator MFA.', 'FORBIDDEN')
  }
  if (stored.mfaEnabledAt) throw new AppError(409, 'Administrator MFA is already enabled.', 'MFA_ALREADY_ENABLED')
  if (!(await bcrypt.compare(password, stored.passwordHash))) {
    throw new AppError(400, 'Current password is incorrect.', 'INVALID_PASSWORD')
  }

  const enrollment = generateMfaSecret(stored.email)
  const encryptedSecret = encryptMfaSecret(enrollment.secret, key)
  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: stored.id },
      data: { mfaSecretEncrypted: encryptedSecret, mfaLastTotpCounter: null },
    })
    await writeAudit(tx, req, {
      actorId: stored.id,
      action: 'ADMIN_MFA_ENROLLMENT_STARTED',
      entityType: 'User',
      entityId: stored.id,
    })
  })
  return {
    qrCodeDataUrl: await QRCode.toDataURL(enrollment.otpauthUrl, { errorCorrectionLevel: 'M', margin: 2, width: 220 }),
  }
}

export async function confirmEnrollment(user, token, req) {
  requireAdmin(user)
  const key = requireEncryptionKey()
  const stored = await prisma.user.findUnique({
    where: { id: user.id },
    select: { id: true, role: true, mfaSecretEncrypted: true, mfaEnabledAt: true },
  })
  if (!stored || !adminRoles.includes(stored.role)) {
    throw new AppError(403, 'You do not have permission to manage administrator MFA.', 'FORBIDDEN')
  }
  if (stored.mfaEnabledAt) throw new AppError(409, 'Administrator MFA is already enabled.', 'MFA_ALREADY_ENABLED')
  if (!stored.mfaSecretEncrypted) throw new AppError(409, 'Start MFA enrollment before confirming it.', 'MFA_ENROLLMENT_REQUIRED')

  const secret = decryptMfaSecret(stored.mfaSecretEncrypted, key)
  const counter = verifyTotpCode(secret, token)
  if (counter === null) throw new AppError(400, 'The authenticator code is invalid or expired.', 'INVALID_MFA_CODE')

  const recoveryCodes = generateRecoveryCodes()
  await prisma.$transaction(async (tx) => {
    const enabled = await tx.user.updateMany({
      where: { id: stored.id, mfaEnabledAt: null, mfaSecretEncrypted: stored.mfaSecretEncrypted },
      data: { mfaEnabledAt: new Date(), mfaLastTotpCounter: BigInt(counter) },
    })
    if (enabled.count !== 1) throw new AppError(409, 'MFA enrollment changed. Start again.', 'MFA_ENROLLMENT_CHANGED')
    await tx.adminMfaRecoveryCode.deleteMany({ where: { userId: stored.id } })
    await tx.adminMfaRecoveryCode.createMany({
      data: recoveryCodes.map((code) => ({
        userId: stored.id,
        codeHash: hashRecoveryCode(code),
      })),
    })
    await writeAudit(tx, req, {
      actorId: stored.id,
      action: 'ADMIN_MFA_ENABLED',
      entityType: 'User',
      entityId: stored.id,
    })
  })
  return { recoveryCodes }
}

export async function consumeMfaCode(user, token) {
  if (!user?.mfaEnabledAt || !user.mfaSecretEncrypted) return false
  const key = requireEncryptionKey()
  const recoveryCodeHash = hashRecoveryCode(token)
  if (recoveryCodeHash) {
    const consumed = await prisma.adminMfaRecoveryCode.updateMany({
      where: { userId: user.id, codeHash: recoveryCodeHash, usedAt: null },
      data: { usedAt: new Date() },
    })
    return consumed.count === 1
  }

  const secret = decryptMfaSecret(user.mfaSecretEncrypted, key)
  const counter = verifyTotpCode(secret, token, user.mfaLastTotpCounter === null ? null : Number(user.mfaLastTotpCounter))
  if (counter === null) return false
  const consumed = await prisma.user.updateMany({
    where: {
      id: user.id,
      mfaEnabledAt: { not: null },
      mfaLastTotpCounter: user.mfaLastTotpCounter,
    },
    data: { mfaLastTotpCounter: BigInt(counter) },
  })
  return consumed.count === 1
}

export async function disableMfa(user, password, token, req) {
  requireAdmin(user)
  requireEncryptionKey()
  const stored = await prisma.user.findUnique({
    where: { id: user.id },
    select: { id: true, role: true, passwordHash: true, mfaEnabledAt: true, mfaSecretEncrypted: true, mfaLastTotpCounter: true },
  })
  if (!stored || !adminRoles.includes(stored.role)) {
    throw new AppError(403, 'You do not have permission to manage administrator MFA.', 'FORBIDDEN')
  }
  if (!stored.mfaEnabledAt || !stored.mfaSecretEncrypted) {
    throw new AppError(409, 'Administrator MFA is not enabled.', 'MFA_NOT_ENABLED')
  }
  if (!(await bcrypt.compare(password, stored.passwordHash))) {
    throw new AppError(400, 'Current password is incorrect.', 'INVALID_PASSWORD')
  }
  if (!(await consumeMfaCode(stored, token))) {
    throw new AppError(400, 'The authenticator or recovery code is invalid.', 'INVALID_MFA_CODE')
  }

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: stored.id },
      data: { mfaSecretEncrypted: null, mfaEnabledAt: null, mfaLastTotpCounter: null },
    })
    await tx.adminMfaRecoveryCode.deleteMany({ where: { userId: stored.id } })
    await writeAudit(tx, req, {
      actorId: stored.id,
      action: 'ADMIN_MFA_DISABLED',
      entityType: 'User',
      entityId: stored.id,
    })
  })
  return { available: true, enabled: false, enrollmentPending: false }
}
