function apiError(status, code, message) {
  return new Response(JSON.stringify({ error: { code, message } }), {
    status,
    headers: {
      'Cache-Control': 'no-store',
      'Content-Type': 'application/json; charset=utf-8',
    },
  })
}

function getBackendOrigin(value) {
  if (!value) return null

  try {
    const origin = new URL(value)
    if (
      origin.protocol !== 'https:' ||
      origin.username ||
      origin.password ||
      origin.pathname !== '/' ||
      origin.search ||
      origin.hash
    ) return null
    return origin
  } catch {
    return null
  }
}

export default {
  async fetch(request, env) {
    const requestUrl = new URL(request.url)
    if (requestUrl.pathname !== '/api' && !requestUrl.pathname.startsWith('/api/')) {
      return env.ASSETS.fetch(request)
    }

    const backendOrigin = getBackendOrigin(env.BACKEND_ORIGIN)
    if (!backendOrigin || backendOrigin.origin === requestUrl.origin) {
      return apiError(503, 'API_BACKEND_UNAVAILABLE', 'The API backend is not configured.')
    }

    const backendUrl = new URL(`${requestUrl.pathname}${requestUrl.search}`, backendOrigin)
    if (backendUrl.pathname === '/api/health') backendUrl.pathname = '/health'

    const headers = new Headers(request.headers)
    headers.set('X-Forwarded-Host', requestUrl.host)
    headers.set('X-Forwarded-Proto', 'https')

    const accessClientId = env.CF_ACCESS_CLIENT_ID
    const accessClientSecret = env.CF_ACCESS_CLIENT_SECRET
    if (Boolean(accessClientId) !== Boolean(accessClientSecret)) {
      return apiError(503, 'API_BACKEND_UNAVAILABLE', 'The API backend authentication is not configured.')
    }
    if (accessClientId && accessClientSecret) {
      headers.set('CF-Access-Client-Id', accessClientId)
      headers.set('CF-Access-Client-Secret', accessClientSecret)
    }

    const backendRequest = new Request(backendUrl, request)
    for (const [name, value] of headers) backendRequest.headers.set(name, value)

    try {
      return await fetch(backendRequest)
    } catch (error) {
      console.error('API backend request failed.', {
        name: error instanceof Error ? error.name : 'UnknownError',
      })
      return apiError(502, 'API_BACKEND_UNAVAILABLE', 'The API backend could not be reached.')
    }
  },
}
