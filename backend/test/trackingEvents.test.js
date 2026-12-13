import test from 'node:test'
import assert from 'node:assert/strict'
import { publishTrackingUpdate, subscribeToTrackingUpdates } from '../src/services/trackingEvents.js'

function createStream() {
  return {
    destroyed: false,
    writableEnded: false,
    messages: [],
    write(message) {
      this.messages.push(message)
    },
  }
}

test('tracking updates reach active public subscribers and stop after unsubscribe', () => {
  const stream = createStream()
  const unsubscribe = subscribeToTrackingUpdates(stream)

  publishTrackingUpdate()

  assert.equal(stream.messages.length, 1)
  assert.match(stream.messages[0], /event: tracking-update/)
  assert.match(stream.messages[0], /"updatedAt":/)

  unsubscribe()
  publishTrackingUpdate()
  assert.equal(stream.messages.length, 1)
})
