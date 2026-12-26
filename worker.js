const ALLOWED_ORIGINS = new Set([
  'https://i-waste.org',
  'https://www.i-waste.org',
  'https://i-waste.mananghaya-justine-01.workers.dev',
])

function corsHeaders(origin) {
  if (!origin || !ALLOWED_ORIGINS.has(origin)) return null
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  }
}

function withCors(response, origin) {
  const cors = corsHeaders(origin)
  if (!cors) return response
  const out = new Response(response.body, response)
  for (const [key, value] of Object.entries(cors)) out.headers.set(key, value)
  return out
}

function apiError(status, code, message, origin) {
  const headers = {
    'Cache-Control': 'no-store',
    'Content-Type': 'application/json; charset=utf-8',
  }
  const cors = corsHeaders(origin)
  if (cors) Object.assign(headers, cors)
  return new Response(JSON.stringify({ error: { code, message } }), { status, headers })
}

export default {
  async fetch(request, env) {
    const requestUrl = new URL(request.url)
    const origin = request.headers.get('Origin')

    if (requestUrl.pathname !== '/api' && !requestUrl.pathname.startsWith('/api/')) {
      return env.ASSETS.fetch(request)
    }

    if (request.method === 'OPTIONS') {
      const cors = corsHeaders(origin)
      if (!cors) return new Response(null, { status: 403 })
      const requested = request.headers.get('Access-Control-Request-Headers')
      if (requested) cors['Access-Control-Allow-Headers'] = requested
      return new Response(null, { status: 204, headers: cors })
    }

    if (!env.VPC_SERVICE) {
      return apiError(503, 'API_BACKEND_UNAVAILABLE', 'The private API backend is not configured.', origin)
    }

    const backendPath = requestUrl.pathname === '/api/health' ? '/health' : requestUrl.pathname
    const backendUrl = new URL('http://127.0.0.1:4000' + backendPath + requestUrl.search)

    const headers = new Headers(request.headers)
    headers.set('X-Forwarded-Host', requestUrl.host)
    headers.set('X-Forwarded-Proto', 'https')
    headers.set('Origin', backendUrl.origin)

    const backendRequest = new Request(backendUrl, request)
    for (const [name, value] of headers) {
      backendRequest.headers.set(name, value)
    }

    try {
      const response = await env.VPC_SERVICE.fetch(backendRequest)
      return withCors(response, origin)
    } catch (error) {
      console.error('Private API backend request failed.', {
        name: error instanceof Error ? error.name : 'UnknownError',
        message: error instanceof Error ? error.message : String(error),
        cause: error instanceof Error && error.cause ? String(error.cause) : undefined,
      })
      return apiError(502, 'API_BACKEND_UNAVAILABLE', 'The private API backend could not be reached.', origin)
    }
  },
}
