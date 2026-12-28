import assert from 'node:assert/strict'
import test from 'node:test'
import {
  assertDemoDatabaseIdentity,
  DEMO_DATABASE_NAME,
  validateDemoSeedConfig,
} from '../src/utils/demoSeedSafety.js'

const validConfig = {
  databaseUrl: `postgresql://local:local@127.0.0.1:5432/${DEMO_DATABASE_NAME}?sslmode=disable`,
  nodeEnv: 'development',
  confirmation: 'LOCAL_ONLY',
  accountPassword: 'local-only-demo-password',
}

test('allows only an explicitly confirmed loopback demo database', () => {
  assert.equal(validateDemoSeedConfig(validConfig).databaseName, DEMO_DATABASE_NAME)
  assert.doesNotThrow(() => assertDemoDatabaseIdentity({
    database_name: DEMO_DATABASE_NAME,
    server_address: '127.0.0.1',
  }))
})

test('rejects production, remote, and non-demo database targets', () => {
  assert.throws(() => validateDemoSeedConfig({ ...validConfig, nodeEnv: 'production' }))
  assert.throws(() => validateDemoSeedConfig({
    ...validConfig,
    databaseUrl: `postgresql://local:local@db.example.org:5432/${DEMO_DATABASE_NAME}`,
  }))
  assert.throws(() => validateDemoSeedConfig({
    ...validConfig,
    databaseUrl: 'postgresql://local:local@127.0.0.1:5432/iwaste_prod',
  }))
  assert.throws(() => assertDemoDatabaseIdentity({
    database_name: DEMO_DATABASE_NAME,
    server_address: '10.0.0.5',
  }))
})
