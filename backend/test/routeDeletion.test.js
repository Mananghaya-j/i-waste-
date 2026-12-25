import test from 'node:test'
import assert from 'node:assert/strict'
import { deleteRouteInTransaction } from '../src/services/truckService.js'

function createTransaction({ activeTrip = null } = {}) {
  const calls = { deleted: false, audit: null }
  const tx = {
    route: {
      findUnique: async () => ({
        id: 'route-id',
        name: 'Central collection',
        _count: { trips: 2 },
      }),
      delete: async () => { calls.deleted = true },
    },
    tripTicket: {
      findFirst: async () => activeTrip,
    },
    auditLog: {
      create: async ({ data }) => { calls.audit = data },
    },
  }
  return { tx, calls }
}

test('route deletion is blocked while an active trip uses the route', async () => {
  const { tx, calls } = createTransaction({ activeTrip: { id: 'active-trip-id' } })

  await assert.rejects(
    deleteRouteInTransaction(tx, 'route-id', { user: { id: 'admin-id' }, ip: '127.0.0.1' }),
    { status: 409, code: 'ROUTE_IN_USE' },
  )
  assert.equal(calls.deleted, false)
  assert.equal(calls.audit, null)
})

test('route deletion removes the route and records its detached trip count', async () => {
  const { tx, calls } = createTransaction()
  const result = await deleteRouteInTransaction(tx, 'route-id', {
    user: { id: 'admin-id' },
    ip: '127.0.0.1',
  })

  assert.deepEqual(result, {
    id: 'route-id',
    name: 'Central collection',
    detachedTripCount: 2,
  })
  assert.equal(calls.deleted, true)
  assert.equal(calls.audit.action, 'ROUTE_DELETED')
  assert.deepEqual(calls.audit.metadata, {
    routeName: 'Central collection',
    detachedTripCount: 2,
  })
})
