import test from 'node:test'
import assert from 'node:assert/strict'
import { publishNotification, subscribeToNotifications } from '../src/services/notificationEvents.js'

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

test('notification events only reach active subscribers for their recipient', () => {
  const adminStream = createStream()
  const otherStream = createStream()
  const unsubscribe = subscribeToNotifications('admin-1', adminStream)
  const unsubscribeOther = subscribeToNotifications('admin-2', otherStream)
  const notification = { id: 'notice-1', userId: 'admin-1', type: 'ADMIN_ALERT' }

  publishNotification(notification)

  assert.equal(adminStream.messages.length, 1)
  assert.match(adminStream.messages[0], /event: notification/)
  assert.match(adminStream.messages[0], /"id":"notice-1"/)
  assert.equal(otherStream.messages.length, 0)

  unsubscribe()
  unsubscribeOther()
  publishNotification({ ...notification, id: 'notice-2' })
  assert.equal(adminStream.messages.length, 1)
})
