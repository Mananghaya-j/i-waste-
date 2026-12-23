import { useEffect, useState } from 'react'
import { useLocation, useSearchParams } from 'react-router-dom'
import SiteNavbar from '../components/SiteNavbar.jsx'
import { trackServiceRequest } from '../services/api.js'
import '../styles/requestTracking.css'

function displayStatus(status) {
  return status.replaceAll('_', ' ').toLowerCase().replace(/^\w/, (letter) => letter.toUpperCase())
}

function formatPhp(value) {
  return new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(Number(value))
}

export default function RequestTrackingPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const { key: locationKey } = useLocation()
  // The URL is the single source of truth for which request is being looked up.
  const query = searchParams.get('reference')?.trim() || ''
  const [referenceNo, setReferenceNo] = useState(query)
  const [syncedQuery, setSyncedQuery] = useState(query)
  const [lookup, setLookup] = useState({ key: null, request: null, error: '' })

  // Keep the input in step with Back/Forward and links to another reference.
  if (syncedQuery !== query) {
    setSyncedQuery(query)
    setReferenceNo(query)
  }

  useEffect(() => {
    if (!query) return undefined
    let active = true
    trackServiceRequest(query)
      .then((request) => { if (active) setLookup({ key: locationKey, request, error: '' }) })
      .catch((trackingError) => {
        if (active) setLookup({ key: locationKey, request: null, error: trackingError.message || 'Unable to find that request.' })
      })
    return () => { active = false }
  }, [query, locationKey])

  const loading = Boolean(query) && lookup.key !== locationKey
  const request = query && !loading ? lookup.request : null
  const error = query && !loading ? lookup.error : ''

  function submit(event) {
    event.preventDefault()
    const value = referenceNo.trim()
    if (!value) return
    // Submitting the same number again still refreshes its status.
    setSearchParams({ reference: value }, { replace: value === query })
  }

  return (
    <>
      <SiteNavbar />
      <main className="request-tracking-page">
        <section className="request-tracking-card">
          <p className="request-tracking-eyebrow">PUBLIC SERVICE</p>
          <h1>Track a service request</h1>
          <p>Enter the reference number provided when the request was submitted.</p>
          <form onSubmit={submit}>
            <label htmlFor="request-reference">Reference number</label>
            <input id="request-reference" value={referenceNo} onChange={(event) => setReferenceNo(event.target.value)} required minLength={8} maxLength={32} autoComplete="off" />
            {error && <p className="request-tracking-error" role="alert">{error}</p>}
            <button type="submit" disabled={loading}>{loading ? 'Checking…' : 'Track request'}</button>
          </form>
          {request && (
            <section className="request-tracking-result" aria-live="polite">
              <div className="request-tracking-summary">
                <div><small>REFERENCE</small><strong>{request.referenceNo}</strong></div>
                <div><small>CURRENT STATUS</small><strong>{displayStatus(request.status)}</strong></div>
                {request.salePricePhp != null && (
                  <div><small>TOTAL SALE AMOUNT</small><strong>{formatPhp(request.salePricePhp)}</strong></div>
                )}
              </div>
              <h2>Status history</h2>
              <ol className="request-timeline">
                {(request.statusHistory || []).map((item, index) => (
                  <li key={`${item.createdAt}-${index}`}>
                    <i aria-hidden="true" />
                    <div><strong>{displayStatus(item.toStatus)}</strong><time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</time></div>
                  </li>
                ))}
              </ol>
              <p className="request-tracking-private">Personal details and internal notes are not shown on public tracking.</p>
            </section>
          )}
        </section>
      </main>
    </>
  )
}