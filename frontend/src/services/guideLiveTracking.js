import { Capacitor } from '@capacitor/core'
import { SecureStorage } from '@aparajita/capacitor-secure-storage'
import { authenticatedRequest } from './authApi.js'

const QUEUE_PREFIX = 'guide-location-queue-'
const QUEUE_MAX_AGE_MS = 24 * 60 * 60 * 1000
const MAX_QUEUE_SIZE = 5000
const queueFlushes = new Map()
const queueMutations = new Map()
let secureStorageReady

function queueKey(guideId) {
  return `${QUEUE_PREFIX}${guideId}`
}

async function ensureSecureStorage() {
  if (!secureStorageReady) secureStorageReady = SecureStorage.setKeyPrefix('iwaste-mobile_')
  await secureStorageReady
}

async function readQueue(guideId) {
  const key = queueKey(guideId)
  let saved
  if (Capacitor.isNativePlatform()) {
    await ensureSecureStorage()
    saved = await SecureStorage.get(key)
  } else {
    saved = localStorage.getItem(key)
  }
  if (typeof saved !== 'string' || !saved) return []
  const queue = JSON.parse(saved)
  if (!Array.isArray(queue) || queue.some((ping) =>
    typeof ping?.ping_id !== 'string' ||
    !Number.isFinite(ping.recorded_at) ||
    !Number.isFinite(ping.lat) ||
    !Number.isFinite(ping.lng),
  )) {
    throw new Error('The saved Guide location queue is invalid.')
  }
  return queue
}

async function writeQueue(guideId, queue) {
  const key = queueKey(guideId)
  const value = queue.length ? JSON.stringify(queue) : null
  if (Capacitor.isNativePlatform()) {
    await ensureSecureStorage()
    if (value) await SecureStorage.set(key, value)
    else await SecureStorage.remove(key)
  } else if (value) {
    localStorage.setItem(key, value)
  } else {
    localStorage.removeItem(key)
  }
}

function updateQueue(guideId, update) {
  const previous = queueMutations.get(guideId) || Promise.resolve()
  const current = previous.catch(() => {}).then(async () => {
    const queue = await readQueue(guideId)
    const result = update(queue)
    await writeQueue(guideId, result.queue)
    return result.value
  })
  queueMutations.set(guideId, current)
  return current.finally(() => {
    if (queueMutations.get(guideId) === current) queueMutations.delete(guideId)
  })
}

function isRecentPing(ping, now) {
  return Math.abs(now - ping.recorded_at) <= QUEUE_MAX_AGE_MS
}

export function createGuidePingId() {
  const secureCrypto = globalThis.crypto
  if (typeof secureCrypto?.randomUUID === 'function') return secureCrypto.randomUUID()
  if (typeof secureCrypto?.getRandomValues !== 'function') {
    throw new Error('Secure UUID generation is unavailable on this device.')
  }
  const bytes = secureCrypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

export async function enqueueGuidePing(guideId, ping) {
  const now = Date.now()
  return updateQueue(guideId, (savedQueue) => {
    const queue = savedQueue.filter((item) => isRecentPing(item, now))
    if (queue.some((item) => item.ping_id === ping.ping_id)) return { queue, value: queue.length }
    if (queue.length >= MAX_QUEUE_SIZE) {
      throw new Error('The offline Guide location queue is full. Reconnect to send saved locations.')
    }
    queue.push(ping)
    return { queue, value: queue.length }
  })
}

async function flushOneBatch(guideId) {
  const now = Date.now()
  const batch = await updateQueue(guideId, (savedQueue) => {
    const queue = savedQueue.filter((ping) => isRecentPing(ping, now))
    return { queue, value: queue.slice(0, 50) }
  })
  if (!batch.length) return { accepted: 0, remaining: 0 }
  const response = await authenticatedRequest('/guides/location', { method: 'POST', body: batch })
  if (response?.ok !== true || !Number.isInteger(response.accepted)) {
    throw new Error('The server returned an invalid Guide location response.')
  }
  const sentIds = new Set(batch.map((ping) => ping.ping_id))
  const remaining = await updateQueue(guideId, (currentQueue) => {
    const queue = currentQueue.filter((ping) => !sentIds.has(ping.ping_id))
    return { queue, value: queue.length }
  })
  return { accepted: response.accepted, remaining }
}

export function flushGuideLocationQueue(guideId) {
  if (!guideId) return Promise.resolve({ accepted: 0, remaining: 0 })
  if (queueFlushes.has(guideId)) return queueFlushes.get(guideId)
  const flush = flushOneBatch(guideId).finally(() => queueFlushes.delete(guideId))
  queueFlushes.set(guideId, flush)
  return flush
}
