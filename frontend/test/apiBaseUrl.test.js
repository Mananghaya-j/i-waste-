import assert from 'node:assert/strict'
import test from 'node:test'
import { resolveApiBaseUrl } from '../src/utils/apiBaseUrl.js'

test('official website builds use the same-origin API even when configured with the Worker hostname', () => {
  const workerApiUrl = 'https://i-waste.mananghaya-justine-01.workers.dev/api'

  assert.equal(resolveApiBaseUrl('i-waste.org', false, workerApiUrl), '/api')
  assert.equal(resolveApiBaseUrl('www.i-waste.org', false, workerApiUrl), '/api')
})

test('other web deployments retain their configured API URL', () => {
  assert.equal(
    resolveApiBaseUrl('preview.example.org', false, 'https://api.example.org/api/'),
    'https://api.example.org/api',
  )
})

test('native applications retain the required absolute API URL', () => {
  assert.equal(
    resolveApiBaseUrl('localhost', true, 'https://i-waste.org/api'),
    'https://i-waste.org/api',
  )
})
