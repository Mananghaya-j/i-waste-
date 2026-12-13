const subscribers = new Set()

export function subscribeToTrackingUpdates(response) {
  subscribers.add(response)
  return () => subscribers.delete(response)
}

export function publishTrackingUpdate() {
  if (!subscribers.size) return

  const event = `event: tracking-update\ndata: ${JSON.stringify({ updatedAt: new Date().toISOString() })}\n\n`
  for (const response of subscribers) {
    if (response.destroyed || response.writableEnded) {
      subscribers.delete(response)
      continue
    }
    try {
      response.write(event)
    } catch {
      process.emitWarning('Tracking event stream write failed.', { type: 'TrackingStreamError' })
      response.end()
      subscribers.delete(response)
    }
  }
}
