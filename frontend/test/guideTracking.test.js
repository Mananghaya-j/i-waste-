import test from 'node:test'
import assert from 'node:assert/strict'
import { distanceBetweenMeters, shouldSendGuidePing } from '../src/utils/guideTracking.js'

test('Guide ping throttling sends first, distance-triggered, and timed readings', () => {
  const first = { lat: 14.6, lng: 121.0, recorded_at: 1000 }
  assert.equal(shouldSendGuidePing(null, first), true)
  assert.equal(shouldSendGuidePing(first, { ...first, lat: 14.6003, recorded_at: 2000 }), true)
  assert.equal(shouldSendGuidePing(first, { ...first, lat: 14.60005, recorded_at: 21000 }), true)
})

test('Guide ping throttling skips duplicate stationary readings', () => {
  const first = { lat: 14.6, lng: 121.0, recorded_at: 1000 }
  const stationary = { ...first, recorded_at: 22000 }
  assert.equal(distanceBetweenMeters(first, stationary), 0)
  assert.equal(shouldSendGuidePing(first, stationary), false)
})
