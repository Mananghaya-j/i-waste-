import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'
import * as OTPAuth from 'otpauth'

const issuer = 'i-WASTE'

export function readMfaEncryptionKey(encodedKey) {
  if (typeof encodedKey !== 'string') return null
  const key = Buffer.from(encodedKey, 'base64')
  return key.length === 32 && key.toString('base64') === encodedKey ? key : null
}

export function encryptMfaSecret(secret, key) {
  if (!Buffer.isBuffer(key) || key.length !== 32) throw new Error('A 32-byte MFA encryption key is required.')
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const ciphertext = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()])
  return ['v1', iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), ciphertext.toString('base64url')].join('.')
}

export function decryptMfaSecret(encryptedSecret, key) {
  if (!Buffer.isBuffer(key) || key.length !== 32) throw new Error('A 32-byte MFA encryption key is required.')
  const [version, encodedIv, encodedTag, encodedCiphertext, extra] = encryptedSecret.split('.')
  if (version !== 'v1' || !encodedIv || !encodedTag || !encodedCiphertext || extra) {
    throw new Error('The stored MFA secret is invalid.')
  }
  const iv = Buffer.from(encodedIv, 'base64url')
  const tag = Buffer.from(encodedTag, 'base64url')
  if (iv.length !== 12 || tag.length !== 16) throw new Error('The stored MFA secret is invalid.')
  const decipher = createDecipheriv('aes-256-gcm', key, iv)
  decipher.setAuthTag(tag)
  return Buffer.concat([
    decipher.update(Buffer.from(encodedCiphertext, 'base64url')),
    decipher.final(),
  ]).toString('utf8')
}

export function createTotp(secret, label) {
  return new OTPAuth.TOTP({
    issuer,
    label,
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    secret: OTPAuth.Secret.fromBase32(secret),
  })
}

export function generateMfaSecret(label) {
  const secret = new OTPAuth.Secret({ size: 20 })
  const totp = createTotp(secret.base32, label)
  return { secret: secret.base32, otpauthUrl: totp.toString() }
}

export function verifyTotpCode(secret, token, lastCounter = null, timestamp = Date.now()) {
  if (!/^\d{6}$/.test(token)) return null
  const totp = createTotp(secret, issuer)
  const delta = totp.validate({
    token,
    timestamp,
    window: 1,
    ...(lastCounter === null ? {} : { afterCounter: lastCounter }),
  })
  return delta === null ? null : totp.counter({ timestamp }) + delta
}

export function generateRecoveryCodes(count = 10) {
  return Array.from({ length: count }, () => randomBytes(16).toString('hex').toUpperCase().match(/.{4}/g).join('-'))
}

export function hashRecoveryCode(code) {
  const normalized = code.trim().replace(/[-\s]/g, '').toUpperCase()
  if (!/^[0-9A-F]{32}$/.test(normalized)) return null
  return createHash('sha256').update(normalized).digest('hex')
}
