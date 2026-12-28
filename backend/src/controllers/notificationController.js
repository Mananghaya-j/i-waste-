import * as notificationService from '../services/notificationService.js'
import { subscribeToNotifications } from '../services/notificationEvents.js'

export async function list(req, res) {
  res.json(await notificationService.listNotifications(req.user.id, req.query))
}

export async function markRead(req, res) {
  await notificationService.markRead(req.user.id, req.params.id)
  res.status(204).end()
}

export async function markAllRead(req, res) {
  await notificationService.markAllRead(req.user.id)
  res.status(204).end()
}

export function stream(req, res) {
  res.status(200).set({
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  })
  res.flushHeaders()

  const unsubscribe = subscribeToNotifications(req.user.id, res)
  const heartbeat = setInterval(() => res.write(': keep-alive\n\n'), 25000)
  const expiresIn = req.accessTokenExpiresAt
    ? Math.max(1, req.accessTokenExpiresAt - Date.now())
    : 5 * 60 * 1000
  const expiry = setTimeout(() => res.end(), expiresIn)
  const cleanup = () => {
    clearInterval(heartbeat)
    clearTimeout(expiry)
    unsubscribe()
  }

  res.once('close', cleanup)
  res.write('event: connected\ndata: {}\n\n')
}
