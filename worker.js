// Origins allowed to call the API from a browser.
const ALLOWED_ORIGINS = new Set([
  'https://i-waste.org',
  'https://www.i-waste.org',
  'capacitor://localhost',
  'https://localhost',
  'https://i-waste.mananghaya-justine-01.workers.dev',
  'http://localhost:5173',
  'http://localhost',
])
const NATIVE_ORIGINS = new Set([
  'capacitor://localhost',
  'https://localhost',
  'http://localhost',
])

function corsHeaders(origin) {
  if (!origin || !ALLOWED_ORIGINS.has(origin)) return null

  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
  }
}

function withCors(response, origin) {
  const cors = corsHeaders(origin)
  if (!cors) return response

  const out = new Response(response.body, response)
  for (const [name, value] of Object.entries(cors)) {
    out.headers.set(name, value)
  }
  return out
}

function apiError(status, code, message, origin) {
  const headers = {
    'Cache-Control': 'no-store',
    'Content-Type': 'application/json; charset=utf-8',
  }

  const cors = corsHeaders(origin)
  if (cors) Object.assign(headers, cors)

  return new Response(JSON.stringify({ error: { code, message } }), {
    status,
    headers,
  })
}

export default {
  async fetch(request, env) {
    const requestUrl = new URL(request.url)
    if (requestUrl.protocol !== 'https:') {
      requestUrl.protocol = 'https:'
      requestUrl.port = ''
      return Response.redirect(requestUrl, 308)
    }

    const origin = request.headers.get('Origin')

    if (requestUrl.pathname === '/download' || requestUrl.pathname === '/download/') {
      return Response.redirect('https://i-waste.org/downloads/i-WASTE.apk', 302)
    }

    // Preserve existing frontend asset handling
    if (requestUrl.pathname !== '/api' && !requestUrl.pathname.startsWith('/api/')) {
      return env.ASSETS.fetch(request)
    }

    if (origin && !ALLOWED_ORIGINS.has(origin)) {
      return apiError(403, 'CORS_ORIGIN_DENIED', 'Origin is not allowed by CORS.', origin)
    }

    // Answer CORS preflight without touching the backend
    if (request.method === 'OPTIONS') {
      const cors = corsHeaders(origin)
      if (!cors) return new Response(null, { status: 403 })

      return new Response(null, { status: 204, headers: cors })
    }

    // Verify that the private VPC Service binding exists
    if (!env.VPC_SERVICE) {
      return apiError(
        503,
        'API_BACKEND_UNAVAILABLE',
        'The private API backend is not configured.',
        origin
      )
    };


    // Preserve API paths and query parameters
    const backendPath =
      requestUrl.pathname === '/api/health'
        ? '/health'
        : requestUrl.pathname

    const backendUrl = new URL(
      `http://127.0.0.1:4000${backendPath}${requestUrl.search}`
    )

    // Preserve original request headers
    const headers = new Headers(request.headers)
    headers.set('X-Forwarded-Host', requestUrl.host)
    headers.set('X-Forwarded-Proto', 'https')
    // Keep native origins intact so the backend can apply its native-origin
    // policy. Normalize browser and originless calls to the canonical site.
    if (!origin || !NATIVE_ORIGINS.has(origin)) {
      headers.set('Origin', 'https://i-waste.org')
    }

    // Preserve HTTP method, body, and authentication headers
    const backendRequest = new Request(backendUrl, request)

    for (const [name, value] of headers) {
      backendRequest.headers.set(name, value)
    }

    try {
      // Forward through the private Cloudflare Workers VPC Service
      const response = await env.VPC_SERVICE.fetch(backendRequest)
      return withCors(response, origin)
    } catch (error) {
      console.error('Private API backend request failed.', {
        name: error instanceof Error ? error.name : 'UnknownError',
        message: error instanceof Error ? error.message : String(error),
        cause: error instanceof Error && error.cause ? String(error.cause) : undefined,
      })

      return apiError(
        502,
        'API_BACKEND_UNAVAILABLE',
        'The private API backend could not be reached.',
        origin
      )
    }
  },
}
