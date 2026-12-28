import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '')
  const configuredApiUrl = env.VITE_API_URL || env.VITE_API_BASE_URL ||
    (mode === 'mobile' ? 'https://i-waste.org/api' : '/api')

  if (mode === 'production') {
    if (!env.VITE_API_URL && !env.VITE_API_BASE_URL) {
      throw new Error('Production builds require VITE_API_URL to point to the deployed HTTPS API or same-origin /api path.')
    }

    if (configuredApiUrl !== '/api') {
      let productionApiUrl
      try {
        productionApiUrl = new URL(configuredApiUrl)
      } catch {
        throw new Error('Production builds require VITE_API_URL to be an absolute HTTPS API URL or exactly /api.')
      }

      if (productionApiUrl.protocol !== 'https:' ||
        productionApiUrl.username ||
        productionApiUrl.password ||
        ['localhost', '127.0.0.1', '[::1]'].includes(productionApiUrl.hostname)) {
        throw new Error('Production builds require a public HTTPS API URL without embedded credentials.')
      }
    }
  }

  if (mode === 'mobile') {
    let mobileApiUrl
    try {
      mobileApiUrl = new URL(configuredApiUrl)
    } catch {
      throw new Error('Mobile builds require VITE_API_URL to be an absolute HTTPS API URL.')
    }
    if (mobileApiUrl.origin !== 'https://i-waste.org' ||
      mobileApiUrl.username ||
      mobileApiUrl.password ||
      mobileApiUrl.pathname.replace(/\/+$/, '') !== '/api' ||
      mobileApiUrl.search ||
      mobileApiUrl.hash) {
      throw new Error('Mobile builds must use https://i-waste.org/api.')
    }
  }

  const apiOrigin = /^https?:\/\//i.test(configuredApiUrl)
    ? new URL(configuredApiUrl).origin
    : "'self'"
  const localConnectOrigins = mode === 'production'
    ? []
    : ['capacitor://localhost', 'https://localhost', 'http://localhost']
  const contentSecurityPolicy = [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "form-action 'self'",
    "script-src 'self' https://static.cloudflareinsights.com",
    "script-src-attr 'none'",
    `style-src 'self' https://fonts.googleapis.com`,
    "style-src-attr 'none'",
    `font-src 'self' data: https://fonts.gstatic.com`,
    `img-src 'self' data: blob: ${apiOrigin} https://tile.openstreetmap.org`,
    `connect-src 'self' ${apiOrigin} https://tile.openstreetmap.org https://overpass-api.de https://nominatim.openstreetmap.org ${localConnectOrigins.join(' ')}`,
    'upgrade-insecure-requests',
  ].join('; ')

  return {
    optimizeDeps: {
      entries: ['index.html'],
    },
    oxc: mode === 'production' || mode === 'mobile'
      ? { dropConsole: true, dropDebugger: true }
      : false,
    plugins: [
      react(),
      {
        name: 'i-waste-content-security-policy',
        transformIndexHtml: {
          order: 'pre',
          handler() {
            return [{
              tag: 'meta',
              attrs: { 'http-equiv': 'Content-Security-Policy', content: contentSecurityPolicy },
              injectTo: 'head',
            }]
          },
        },
      },
    ],
    build: {
      sourcemap: false,
      minify: 'oxc',
      rolldownOptions: {
        output: {
          minify: {
            compress: { dropConsole: true, dropDebugger: true },
          },
        },
      },
    },
    server: {
      host: '0.0.0.0',
      proxy: {
        '/api': {
          target: env.API_PROXY_TARGET || 'http://127.0.0.1:4000',
        },
      },
    },
  }
})
