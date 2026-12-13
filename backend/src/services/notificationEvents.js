import { prisma } from '../database/prisma.js'

const subscribersByUser = new Map()
const streamState = new WeakMap()
let pollTimer
let pollCursor = new Date(Date.now() - 5000)
let pollInFlight = false

function sendToStream(response, notification) {
  const state = streamState.get(response)
  if (!state || response.destroyed || response.writableEnded || state.sentIds.has(notification.id)) return

  state.sentIds.add(notification.id)
  state.sentOrder.push(notification.id)
  if (state.sentOrder.length > 1000) {
    state.sentIds.delete(state.sentOrder.shift())
  }
  try {
    response.write(`event: notification\ndata: ${JSON.stringify(notification)}\n\n`)
  } catch {
    process.emitWarning('Notification stream write failed.', { type: 'NotificationStreamError' })
    response.end()
  }
}

async function pollNotifications() {
  if (pollInFlight) return
  const userIds = [...subscribersByUser.keys()]
  if (!userIds.length) return

  const checkedAt = Date.now()
  pollInFlight = true
  try {
    const notifications = await prisma.notification.findMany({
      where: { userId: { in: userIds }, createdAt: { gte: pollCursor } },
      orderBy: { createdAt: 'asc' },
      take: 1000,
    })
    for (const notification of notifications) {
      const streams = subscribersByUser.get(notification.userId)
      if (!streams) continue
      for (const response of streams) {
        const state = streamState.get(response)
        if (state && notification.createdAt.getTime() >= state.connectedAt - 5000) {
          sendToStream(response, notification)
        }
      }
    }
    pollCursor = new Date(checkedAt - 5000)
  } catch {
    process.emitWarning('Notification stream polling failed.', { type: 'NotificationStreamError' })
    for (const streams of subscribersByUser.values()) {
      for (const response of streams) {
        if (response.destroyed || response.writableEnded) continue
        response.write('event: stream-error\ndata: {}\n\n')
        response.end()
      }
    }
  } finally {
    pollInFlight = false
  }
}

export function subscribeToNotifications(userId, response) {
  const subscribers = subscribersByUser.get(userId) || new Set()
  subscribers.add(response)
  subscribersByUser.set(userId, subscribers)
  streamState.set(response, {
    connectedAt: Date.now(),
    sentIds: new Set(),
    sentOrder: [],
  })
  if (!pollTimer) {
    pollCursor = new Date(Date.now() - 5000)
    pollTimer = setInterval(pollNotifications, 2500)
  }

  return () => {
    subscribers.delete(response)
    streamState.delete(response)
    if (!subscribers.size) subscribersByUser.delete(userId)
    if (!subscribersByUser.size && pollTimer) {
      clearInterval(pollTimer)
      pollTimer = undefined
      pollCursor = new Date(Date.now() - 5000)
    }
  }
}

export function publishNotification(notification) {
  const subscribers = subscribersByUser.get(notification.userId)
  if (!subscribers) return

  for (const response of subscribers) {
    if (response.destroyed || response.writableEnded) {
      subscribers.delete(response)
    } else {
      sendToStream(response, notification)
    }
  }
  if (!subscribers.size) {
    subscribersByUser.delete(notification.userId)
    if (!subscribersByUser.size && pollTimer) {
      clearInterval(pollTimer)
      pollTimer = undefined
      pollCursor = new Date(Date.now() - 5000)
    }
  }
}
