const officialWebsiteHosts = new Set(['i-waste.org', 'www.i-waste.org'])

export function resolveApiBaseUrl(hostname, isNativeApp, configuredApiUrl) {
  if (!isNativeApp && officialWebsiteHosts.has(hostname.toLowerCase())) return '/api'
  return (configuredApiUrl || '/api').replace(/\/+$/, '')
}
