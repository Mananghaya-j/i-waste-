function apiError(status, code, message) {
  return new Response(JSON.stringify({ error: { code, message } }), {
    status,
    headers: {
      'Cache-Control': 'no-store',
      'Content-Type': 'application/json; charset=utf-8',
    },
  })
}

export default {
  async fetch(request, env) {
    const requestUrl = new URL(request.url)

    // Preserve existing frontend asset handling
    if (requestUrl.pathname !== '/api' && !requestUrl.pathname.startsWith('/api/')) {
      return env.ASSETS.fetch(request)
    }

    // Verify that the private VPC Service binding exists
    if (!env.VPC_SERVICE) {
      return apiError(
        503,
        'API_BACKEND_UNAVAILABLE',
        'The private API backend is not configured.'
      )
    }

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

    // Preserve HTTP method, body, and authentication headers
    const backendRequest = new Request(backendUrl, request)

    for (const [name, value] of headers) {
      backendRequest.headers.set(name, value)
    }

    try {
      // Forward through the private Cloudflare Workers VPC Service
      return await env.VPC_SERVICE.fetch(backendRequest)
    } catch (error) {
      console.error('Private API backend request failed.', {
        name: error instanceof Error ? error.name : 'UnknownError',
      })

      return apiError(
        502,
        'API_BACKEND_UNAVAILABLE',
        'The private API backend could not be reached.'
      )
    }
  },
}