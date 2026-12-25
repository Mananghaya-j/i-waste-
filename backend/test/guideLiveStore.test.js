import test from 'node:test'
import assert from 'node:assert/strict'

process.env.GUIDE_LIVE_DB_PATH = ':memory:'
const { createGuideLiveStore, guideLiveStore } = await import('../src/database/guideLiveStore.js')
test.after(() => guideLiveStore.close())

test('Guide live writes are idempotent and delayed pings do not replace newer positions', () => {
  const store = createGuideLiveStore(':memory:', { scheduleCleanup: false })
  const now = Date.now()
  const newerPing = {
    ping_id: '3a4f8329-d213-4f78-9b11-e7528f49cc15',
    route_id: 'd6d8a0b3-b8ca-48e4-9652-7813ea96b05e',
    lat: 14.6,
    lng: 121.0,
    recorded_at: now,
  }

  try {
    assert.equal(store.savePings('6d9f86cf-749f-4f5c-aaad-dcd7919ecae8', [newerPing]), 1)
    assert.equal(store.savePings('6d9f86cf-749f-4f5c-aaad-dcd7919ecae8', [newerPing]), 0)
    assert.equal(store.savePings('6d9f86cf-749f-4f5c-aaad-dcd7919ecae8', [{
      ...newerPing,
      ping_id: '6e2f782f-6e69-4388-9449-9fb5d2c6ff3e',
      lat: 14.7,
      recorded_at: now - 1000,
    }]), 1)

    const activeGuides = JSON.parse(store.getActiveJson(now)).data
    assert.equal(activeGuides.length, 1)
    assert.equal(activeGuides[0].lat, 14.6)
  } finally {
    store.close()
  }
})
