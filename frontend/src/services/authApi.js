import { Capacitor } from '@capacitor/core'
import { SecureStorage } from '@aparajita/capacitor-secure-storage'
import { resolveApiBaseUrl } from '../utils/apiBaseUrl.js'

const isNativeApp = Capacitor.isNativePlatform()
const configuredApiUrl = import.meta.env.VITE_API_URL || import.meta.env.VITE_API_BASE_URL ||
  (import.meta.env.MODE === 'mobile' ? 'https://i-waste.org/api' : undefined)
const API_BASE_URL = resolveApiBaseUrl(window.location.hostname, isNativeApp, configuredApiUrl)
const API_REQUEST_TIMEOUT_MS = 45000
const apiUrl = new URL(API_BASE_URL, window.location.origin)
if (!['http:', 'https:'].includes(apiUrl.protocol)) {
  throw new Error('VITE_API_URL must use HTTP or HTTPS.')
}
if (isNativeApp && (!configuredApiUrl || apiUrl.protocol !== 'https:' || !/^https:\/\//i.test(configuredApiUrl))) {
  throw new Error('Native apps require VITE_API_URL to be an absolute HTTPS API URL.')
}
if (import.meta.env.PROD && window.location.protocol === 'https:' && apiUrl.protocol !== 'https:') {
  throw new Error('The production API must use HTTPS.')
}

let accessToken = null
let refreshInFlight = null
let secureStorageReady = null
const refreshTokenKey = 'refresh-token'

function ensureSecureStorage() {
  if (!secureStorageReady) {
    secureStorageReady = SecureStorage.setKeyPrefix('iwaste-mobile_')
  }
  return secureStorageReady
}

async function saveNativeRefreshToken(token) {
  await ensureSecureStorage()
  await SecureStorage.set(refreshTokenKey, token)
}

async function readNativeRefreshToken() {
  await ensureSecureStorage()
  const token = await SecureStorage.get(refreshTokenKey)
  return typeof token === 'string' ? token : null
}

async function removeNativeRefreshToken() {
  await ensureSecureStorage()
  await SecureStorage.remove(refreshTokenKey)
}

export function setAccessToken(token) {
  accessToken = token
}

export function publicAssetUrl(path) {
  return `${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`
}

export async function checkApiHealth() {
  const controller = new AbortController()
  const timeoutId = window.setTimeout(() => controller.abort(), 8000)
  try {
    const response = await fetch(`${API_BASE_URL}/health`, {
      method: 'GET',
      credentials: isNativeApp ? 'omit' : 'include',
      cache: 'no-store',
      signal: controller.signal,
    })
    if (!response.ok) throw new Error(`API health check failed with status ${response.status}.`)
    const health = await response.json().catch(() => null)
    if (health?.ok !== true) throw new Error('The API health check returned an invalid response.')
  } finally {
    window.clearTimeout(timeoutId)
  }
}

async function request(
  path,
  { method = 'POST', body, authenticated = false, responseType = 'json' } = {},
  retryNativeAuth = true,
) {
  const headers = {}
  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData
  if (body !== undefined && !isFormData) headers['Content-Type'] = 'application/json'
  if (authenticated && accessToken) headers.Authorization = `Bearer ${accessToken}`

  const controller = new AbortController()
  const timeoutId = window.setTimeout(() => controller.abort(), API_REQUEST_TIMEOUT_MS)
  let response
  let responseBody
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers,
      credentials: isNativeApp ? 'omit' : 'include',
      body: body === undefined ? undefined : isFormData ? body : JSON.stringify(body),
      signal: controller.signal,
    })
    if (response.status !== 204) {
      responseBody = response.ok
        ? responseType === 'blob' ? await response.blob() : await response.json().catch(() => null)
        : await response.json().catch(() => null)
    }
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error('The request timed out. Check your connection and try again.', { cause: error })
    }
    if (!response) {
      throw new Error('Could not reach the i-WASTE server. Check your connection and try again.', { cause: error })
    }
    throw error
  } finally {
    window.clearTimeout(timeoutId)
  }

  if (response.status === 401 && authenticated && isNativeApp && retryNativeAuth && !path.startsWith('/auth/')) {
    const session = await restoreSession()
    if (session) return request(path, { method, body, authenticated, responseType }, false)
  }

  if (response.status === 204) return null
  if (!response.ok) {
    const error = new Error(responseBody?.error?.message || 'We couldn’t complete that request. Please try again.')
    error.status = response.status
    throw error
  }
  return responseBody
}

export async function loginRequest(credentials) {
  const session = await request(isNativeApp ? '/auth/native/login' : '/auth/login', { body: credentials })
  if (session?.mfaRequired) return session
  if (isNativeApp) {
    if (typeof session?.refreshToken !== 'string') {
      throw new Error('The native sign-in response did not include a refresh token.')
    }
    await saveNativeRefreshToken(session.refreshToken)
  }
  setAccessToken(session.accessToken)
  if (!isNativeApp) return session
  const publicSession = { ...session }
  delete publicSession.refreshToken
  return publicSession
}

export async function registerRequest(details) {
  return request('/auth/register', { body: details })
}

export async function authenticatedRequest(path, { method = 'GET', body } = {}) {
  return request(path, { method, body, authenticated: true })
}

export async function authenticatedEventStream(path, { signal } = {}) {
  const fetchStream = () => fetch(`${API_BASE_URL}${path}`, {
    method: 'GET',
    headers: {
      Accept: 'text/event-stream',
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    credentials: isNativeApp ? 'omit' : 'include',
    cache: 'no-store',
    signal,
  })

  let response = await fetchStream()
  if (response.status === 401) {
    const session = await restoreSession()
    if (!session) {
      const error = new Error('Your session has expired. Sign in again to receive notifications.')
      error.status = 401
      throw error
    }
    response = await fetchStream()
  }

  if (!response.ok) {
    const responseBody = await response.json().catch(() => null)
    const error = new Error(responseBody?.error?.message || 'Live notifications are unavailable.')
    error.status = response.status
    throw error
  }
  if (!response.headers.get('content-type')?.includes('text/event-stream') || !response.body) {
    throw new Error('The live notification connection returned an invalid response.')
  }
  return response.body
}

function waitForTrackingRetry(duration, signal) {
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve()
      return
    }
    const finish = () => {
      window.clearTimeout(timer)
      signal?.removeEventListener('abort', finish)
      resolve()
    }
    const timer = window.setTimeout(finish, duration)
    signal?.addEventListener('abort', finish, { once: true })
  })
}

async function publicEventStream(path, { signal } = {}) {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: 'GET',
    headers: { Accept: 'text/event-stream' },
    credentials: isNativeApp ? 'omit' : 'include',
    cache: 'no-store',
    signal,
  })
  if (!response.ok) {
    const responseBody = await response.json().catch(() => null)
    throw new Error(responseBody?.error?.message || 'Live tracking is unavailable.')
  }
  if (!response.headers.get('content-type')?.includes('text/event-stream') || !response.body) {
    throw new Error('The tracking event connection returned an invalid response.')
  }
  return response.body
}

export async function watchTrackingUpdates(onUpdate, { signal, onStatus } = {}) {
  let retryDelay = 1000
  onStatus?.('connecting')
  while (!signal?.aborted) {
    let reader
    try {
      const stream = await publicEventStream('/trips/events', { signal })
      if (signal?.aborted) return
      onStatus?.('live')
      retryDelay = 1000
      reader = stream.getReader()
      const decoder = new TextDecoder()
      let buffer = ''

      while (!signal?.aborted) {
        const { value, done } = await reader.read()
        if (done) throw new Error('The tracking event stream closed.')
        buffer += decoder.decode(value, { stream: true })
        if (buffer.length > 65536) throw new Error('The tracking event exceeded its size limit.')
        let boundary
        while ((boundary = buffer.indexOf('\n\n')) !== -1) {
          const frame = buffer.slice(0, boundary)
          buffer = buffer.slice(boundary + 2)
          let eventType = 'message'
          const data = []
          for (const line of frame.split(/\r?\n/)) {
            if (line.startsWith('event:')) eventType = line.slice(6).trim()
            else if (line.startsWith('data:')) data.push(line.slice(5).trimStart())
          }
          if (eventType === 'tracking-update' && data.length) {
            await onUpdate(JSON.parse(data.join('\n')))
          } else if (eventType === 'stream-error') {
            throw new Error('Live tracking updates are temporarily unavailable.')
          }
        }
      }
    } catch (error) {
      if (signal?.aborted || error?.name === 'AbortError') return
      onStatus?.('reconnecting')
      await waitForTrackingRetry(retryDelay, signal)
      retryDelay = Math.min(retryDelay * 2, 30000)
    } finally {
      if (reader) reader.cancel().catch(() => {})
    }
  }
}

export async function publicRequest(path) {
  return request(path, { method: 'GET' })
}

export async function publicMultipartRequest(path, formData) {
  return request(path, {
    method: 'POST',
    body: formData,
    authenticated: Boolean(accessToken),
  })
}

export async function authenticatedDownload(path) {
  return request(path, { method: 'GET', authenticated: true, responseType: 'blob' })
}

export async function authenticatedUpload(path, formData, method = 'PATCH') {
  return request(path, { method, body: formData, authenticated: true })
}

export function restoreSession() {
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      if (isNativeApp) {
        const refreshToken = await readNativeRefreshToken()
        if (!refreshToken) {
          setAccessToken(null)
          return null
        }

        try {
          const session = await request('/auth/native/refresh', { body: { refreshToken } })
          if (typeof session?.refreshToken !== 'string') {
            throw new Error('The native refresh response did not include a rotated refresh token.')
          }
          await saveNativeRefreshToken(session.refreshToken)
          setAccessToken(session.accessToken)
          const publicSession = { ...session }
          delete publicSession.refreshToken
          return publicSession
        } catch (error) {
          setAccessToken(null)
          if (error.status === 401) {
            await removeNativeRefreshToken()
            return null
          }
          throw error
        }
      }

      try {
        const session = await request('/auth/refresh')
        setAccessToken(session.accessToken)
        return session
      } catch (error) {
        setAccessToken(null)
        if (error.status === 401) return null
        throw error
      }
    })()
      .finally(() => {
        refreshInFlight = null
      })
  }
  return refreshInFlight
}

export async function logoutRequest() {
  if (isNativeApp) {
    try {
      const refreshToken = await readNativeRefreshToken()
      if (refreshToken) {
        await request('/auth/native/logout', { body: { refreshToken } })
      }
    } finally {
      await removeNativeRefreshToken()
      setAccessToken(null)
    }
    return
  }

  try {
    await request('/auth/logout')
  } finally {
    setAccessToken(null)
  }
}
