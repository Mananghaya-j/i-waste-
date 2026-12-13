import test from 'node:test'
import assert from 'node:assert/strict'
import { publicTripListQuerySchema, routeSchema, tripCheckpointSchema, tripPositionSchema, tripRouteChangeSchema, truckSchema, truckUpdateSchema } from '../src/validations/trucks.js'

test('truck creation validates bounded identifiers and positive capacity', () => {
  const valid = truckSchema.safeParse({
    truckId: 'TRUCK-12',
    plateNumber: 'ABC-1234',
    vehicleType: 'Compactor',
    capacityKg: '5000',
  })
  assert.equal(valid.success, true)
  assert.equal(truckSchema.safeParse({
    truckId: 'TRUCK-12',
    plateNumber: 'ABC-1234',
    vehicleType: 'Compactor',
    capacityKg: '-1',
  }).success, false)
})

test('truck updates can clear optional details without accepting invalid admin ids', () => {
  assert.equal(truckUpdateSchema.safeParse({ driverName: null, crew: null, capacityKg: null, adminId: null }).success, true)
  assert.equal(truckUpdateSchema.safeParse({ adminId: 'not-a-uuid' }).success, false)
  assert.equal(truckUpdateSchema.safeParse({ status: 'UNLOADING_LANDFILL' }).success, true)
  assert.equal(truckUpdateSchema.safeParse({ status: 'UNLOADING' }).success, false)
})

test('route checkpoints require paired coordinates and unique sequences', () => {
  const route = {
    name: 'Central collection',
    checkpoints: [{ sequence: 1, streetName: 'Rizal Street', latitude: 14.6, longitude: 121.0 }],
  }
  assert.equal(routeSchema.safeParse(route).success, true)
  assert.equal(routeSchema.safeParse({
    ...route,
    checkpoints: [{ sequence: 1, streetName: 'Rizal Street', latitude: 14.6 }],
  }).success, false)
  assert.equal(routeSchema.safeParse({
    ...route,
    checkpoints: [
      { sequence: 1, streetName: 'Rizal Street' },
      { sequence: 1, streetName: 'Bonifacio Street' },
    ],
  }).success, false)
})

test('trip stop check-ins require the truck QR code', () => {
  const checkIn = {
    streetName: 'Rizal Street',
    qrCodeValue: 'a434d6c4-e138-43a9-a702-35eb55d47f59',
    completed: false,
  }
  assert.equal(tripCheckpointSchema.safeParse(checkIn).success, true)
  assert.equal(tripCheckpointSchema.safeParse({ streetName: checkIn.streetName }).success, false)
  assert.equal(tripCheckpointSchema.safeParse({ ...checkIn, qrCodeValue: 'invalid' }).success, false)
})

test('manual trip positions require a route checkpoint id', () => {
  assert.equal(tripPositionSchema.safeParse({ routeCheckpointId: '11111111-1111-4111-8111-111111111111' }).success, true)
  assert.equal(tripPositionSchema.safeParse({ routeCheckpointId: 'not-a-uuid' }).success, false)
  assert.equal(tripPositionSchema.safeParse({ routeCheckpointId: '11111111-1111-4111-8111-111111111111', streetName: 'Unassigned street' }).success, false)
})

test('changing a trip route requires a route id and rejects extra fields', () => {
  assert.equal(tripRouteChangeSchema.safeParse({ routeId: '11111111-1111-4111-8111-111111111111' }).success, true)
  assert.equal(tripRouteChangeSchema.safeParse({ routeId: 'invalid' }).success, false)
  assert.equal(tripRouteChangeSchema.safeParse({ routeId: '11111111-1111-4111-8111-111111111111', truckId: 'other' }).success, false)
})

test('public trip filters accept supported trip statuses', () => {
  assert.equal(publicTripListQuerySchema.safeParse({ status: 'ACTIVE' }).success, true)
  assert.equal(publicTripListQuerySchema.safeParse({ status: 'CANCELLED' }).success, true)
  assert.equal(publicTripListQuerySchema.safeParse({ status: 'DISPATCHED' }).success, false)
})
