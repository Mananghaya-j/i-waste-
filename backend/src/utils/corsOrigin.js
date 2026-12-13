import { isIP } from 'node:net'

const DEVELOPMENT_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])

function isPrivateNetworkAddress(hostname) {
  const address = hostname.replace(/^\[|\]$/g, '')
  const version = isIP(address)

  if (version === 4) {
    const [first, second] = address.split('.').map(Number)
    return first === 10
      || first === 127
      || (first === 172 && second >= 16 && second <= 31)
      || (first === 192 && second === 168)
      || (first === 169 && second === 254)
  }

  if (version === 6) {
    if (address === '::1') return true
    const firstSegment = Number.parseInt(address.split(':')[0] || '0', 16)
    return (firstSegment & 0xfe00) === 0xfc00
      || (firstSegment & 0xffc0) === 0xfe80
  }

  return false
}

export function isAllowedOrigin(origin, allowedOrigins, environment) {
  if (allowedOrigins.includes(origin)) return true
  if (environment !== 'development') return false

  try {
    const parsed = new URL(origin)
    return parsed.protocol === 'http:'
      && (DEVELOPMENT_HOSTS.has(parsed.hostname) || isPrivateNetworkAddress(parsed.hostname))
      && parsed.origin === origin
  } catch {
    return false
  }
}
