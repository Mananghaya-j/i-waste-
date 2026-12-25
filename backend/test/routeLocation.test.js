import test from 'node:test'
import assert from 'node:assert/strict'
import { nearestRouteCheckpoint } from '../src/utils/routeLocation.js'

test('route location selects the closest mapped checkpoint within 50 meters', () => {
  const checkpoints = [
    { streetName: 'Rizal Street', latitude: '14.6', longitude: '121.0' },
    { streetName: 'A. Bonifacio Street', latitude: '14.61', longitude: '121.0' },
  ]

  assert.equal(nearestRouteCheckpoint(checkpoints, { latitude: 14.6001, longitude: 121.0 }), checkpoints[0])
  assert.equal(nearestRouteCheckpoint(checkpoints, { latitude: 14.601, longitude: 121.0 }), null)
})

test('route location ignores checkpoints without valid coordinates', () => {
  assert.equal(nearestRouteCheckpoint([
    { streetName: 'Unmapped', latitude: null, longitude: null },
  ], { latitude: 14.6, longitude: 121.0 }), null)
})
