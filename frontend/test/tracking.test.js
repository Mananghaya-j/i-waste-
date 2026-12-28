import test from 'node:test'
import assert from 'node:assert/strict'
import {
  estimateArrivals,
  guideLocationsNearAssignedRoute,
  liveTrackingSnapshot,
  nearestRouteCheckpointIndex,
  nearestRouteId,
  uniqueRouteStreets,
} from '../src/utils/tracking.js'

const route = {
  id: 'route-1',
  streets: [
    { id: 'stop-1', name: 'Rizal St.' },
    { id: 'stop-2', name: 'Mabini St.' },
    { id: 'stop-3', name: 'Bonifacio St.' },
  ],
}

test('tracking selects the route with the nearest mapped checkpoint', () => {
  const routes = [
    { id: 'far-route', streets: [{ position: [14.7, 121.12] }] },
    { id: 'near-route', streets: [{ position: [14.7, 121.11] }, { position: [14.71, 121.11] }] },
    { id: 'unmapped-route', streets: [{ position: null }] },
  ]

  assert.equal(nearestRouteId(routes, [14.7, 121.109]), 'near-route')
})

test('tracking returns no nearest route when location or route coordinates are unavailable', () => {
  assert.equal(nearestRouteId([{ id: 'unmapped', streets: [{ position: null }] }], [14.7, 121.109]), null)
  assert.equal(nearestRouteId([{ id: 'mapped', streets: [{ position: [14.7, 121.11] }] }], null), null)
})

test('route street list merges duplicate names without changing first-seen order', () => {
  const streets = [
    { name: 'A. Bonifacio Street' },
    { name: 'Rizal St.' },
    { name: 'A Bonifacio St' },
    { name: 'Rizal Street' },
    { name: 'Mabini Road' },
  ]

  assert.deepEqual(uniqueRouteStreets(streets).map((street) => street.name), [
    'A. Bonifacio Street',
    'Rizal St.',
    'Mabini Road',
  ])
})

test('tracking matches a current street only within 50 meters of a mapped route checkpoint', () => {
  const streets = [
    { id: 'near', position: [14.6, 121.0] },
    { id: 'far', position: [14.61, 121.0] },
  ]

  assert.equal(nearestRouteCheckpointIndex(streets, [14.6001, 121.0]), 0)
  assert.equal(nearestRouteCheckpointIndex(streets, [14.601, 121.0]), -1)
  assert.equal(nearestRouteCheckpointIndex([{ id: 'unmapped', position: null }], [14.6, 121.0]), -1)
})

test('guide locations are shown only on their assigned route near a mapped checkpoint', () => {
  const locations = [
    { guide_id: 'guide-near', route_id: 'route-1', lat: 14.6001, lng: 121.0 },
    { guide_id: 'guide-far', route_id: 'route-1', lat: 14.601, lng: 121.0 },
    { guide_id: 'guide-other-route', route_id: 'route-2', lat: 14.6, lng: 121.0 },
  ]
  const streets = [{ id: 'stop-1', position: [14.6, 121.0] }]

  assert.deepEqual(
    guideLocationsNearAssignedRoute(locations, 'route-1', streets).map((location) => location.guide_id),
    ['guide-near'],
  )
  assert.deepEqual(guideLocationsNearAssignedRoute(locations, 'route-1', []), [])
  assert.deepEqual(guideLocationsNearAssignedRoute(locations, null, streets), [])
})

test('live tracking snapshot derives the current route stop from active trip data', () => {
  const result = liveTrackingSnapshot([{
    status: 'ACTIVE',
    tripNo: 'TT-1',
    truck: { truckId: 'TRUCK-1', plateNumber: 'ABC-123', currentStreet: 'Mabini St.' },
    route: { checkpoints: [
      { id: 'stop-1', sequence: 1, streetName: 'Rizal St.', latitude: '14.6', longitude: '121.0' },
      { id: 'stop-2', sequence: 2, streetName: 'Mabini St.', latitude: null, longitude: null },
    ] },
    guideAssigned: true,
    routeId: 'route-1',
    checkpoints: [{ routeCheckpointId: 'stop-1', streetName: 'Rizal St.', completed: true, arrivedAt: '2026-12-13T10:00:00Z' }],
  }], '2026-12-13T10:01:00Z')

  assert.equal(result.activeTrucks, 1)
  assert.equal(result.activeRoute.routeId, 'route-1')
  assert.equal(result.activeRoute.guideAssigned, true)
  assert.equal(result.activeRoute.currentStreet, 'Mabini St.')
  assert.equal(result.activeRoute.nextStreet, null)
  assert.equal(result.streetsCompleted, 1)
  assert.equal(result.streetsTotal, 2)
  assert.equal(result.activeRoute.checkpoints[0].state, 'done')
  assert.equal(liveTrackingSnapshot([{
    status: 'ACTIVE',
    truck: { truckId: 'TRUCK-2', plateNumber: 'XYZ-789' },
    route: { checkpoints: [] },
    guideAssigned: false,
  }]).activeRoute.guideAssigned, false)
})

test('live tracking snapshot exposes only the Guide GPS position as the truck location', () => {
  const trip = {
    status: 'ACTIVE',
    tripNo: 'TT-1',
    truck: { truckId: 'TRUCK-1', plateNumber: 'ABC-123' },
    route: { checkpoints: [{ id: 'stop-1', sequence: 1, streetName: 'Rizal St.', latitude: '14.6', longitude: '121.0' }] },
    checkpoints: [],
  }

  assert.deepEqual(liveTrackingSnapshot([{ ...trip, latitude: '14.7', longitude: '121.1' }]).activeRoute.truckPosition, [14.7, 121.1])
  assert.equal(liveTrackingSnapshot([{ ...trip, latitude: null, longitude: null }]).activeRoute.truckPosition, null)
})

test('tracking estimates upcoming stop times from recorded route segment averages', () => {
  const history = [{
    routeId: route.id,
    routeStart: '2026-11-25T08:00:00.000Z',
    checkpoints: [
      { routeCheckpointId: 'stop-1', streetName: 'Rizal St.', arrivedAt: '2026-11-25T08:10:00.000Z' },
      { routeCheckpointId: 'stop-2', streetName: 'Mabini St.', arrivedAt: '2026-11-25T08:30:00.000Z' },
    ],
  }]
  const currentTrip = {
    routeId: route.id,
    routeStart: '2026-11-26T09:00:00.000Z',
    checkpoints: [
      { routeCheckpointId: 'stop-1', streetName: 'Rizal St.', arrivedAt: '2026-11-26T09:05:00.000Z' },
    ],
  }

  const result = estimateArrivals(currentTrip, route, [...history, currentTrip])

  assert.equal(result.actualTimes.get(0), '2026-11-26T09:05:00.000Z')
  assert.equal(result.estimates.get(1), '2026-11-26T09:25:00.000Z')
  assert.equal(result.estimates.get(2), '2026-11-26T09:36:40.000Z')
  assert.equal(result.sampleCount, 3)
})

test('tracking does not invent an ETA before any checkpoint timing is available', () => {
  const ticket = { routeId: route.id, routeStart: '2026-11-26T09:00:00.000Z', checkpoints: [] }

  const result = estimateArrivals(ticket, route, [ticket])

  assert.equal(result.estimates.size, 0)
  assert.equal(result.sampleCount, 0)
})
