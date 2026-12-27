import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createTotp,
  decryptMfaSecret,
  encryptMfaSecret,
  generateMfaSecret,
  generateRecoveryCodes,
  hashRecoveryCode,
  readMfaEncryptionKey,
  verifyTotpCode,
} from '../src/services/adminMfaSecurity.js'

test('encrypts MFA seeds with authenticated encryption', () => {
  const key = Buffer.alloc(32, 7)
  const ciphertext = encryptMfaSecret('JBSWY3DPEHPK3PXP', key)
  assert.equal(decryptMfaSecret(ciphertext, key), 'JBSWY3DPEHPK3PXP')
  assert.throws(() => decryptMfaSecret(ciphertext, Buffer.alloc(32, 8)))
  const parts = ciphertext.split('.')
  parts[2] = `${parts[2][0] === 'A' ? 'B' : 'A'}${parts[2].slice(1)}`
  assert.throws(() => decryptMfaSecret(parts.join('.'), key))
})

test('validates a TOTP and rejects reuse of its accepted time counter', () => {
  const { secret } = generateMfaSecret('admin@example.test')
  const timestamp = Date.now()
  const token = createTotp(secret, 'admin@example.test').generate({ timestamp })
  const acceptedCounter = verifyTotpCode(secret, token, null, timestamp)

  assert.equal(typeof acceptedCounter, 'number')
  assert.equal(verifyTotpCode(secret, token, acceptedCounter, timestamp), null)
  assert.equal(verifyTotpCode(secret, 'not-a-code', null, timestamp), null)
})

test('generates one-time recovery codes and hashes normalized values', () => {
  const codes = generateRecoveryCodes()
  assert.equal(codes.length, 10)
  assert.equal(new Set(codes).size, codes.length)
  assert.match(codes[0], /^(?:[0-9A-F]{4}-){7}[0-9A-F]{4}$/)
  assert.equal(hashRecoveryCode(codes[0]), hashRecoveryCode(codes[0].replace(/-/g, '').toLowerCase()))
  assert.equal(hashRecoveryCode('invalid'), null)
})

test('accepts only canonical base64-encoded 32-byte MFA keys', () => {
  const encodedKey = Buffer.alloc(32, 4).toString('base64')
  assert.equal(readMfaEncryptionKey(encodedKey).length, 32)
  assert.equal(readMfaEncryptionKey('not-a-key'), null)
})
