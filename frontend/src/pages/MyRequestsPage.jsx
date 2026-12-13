import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import SiteNavbar from '../components/SiteNavbar.jsx'
import { useAuth } from '../hooks/useAuth.js'
import { authenticatedRequest } from '../services/authApi.js'
import '../styles/myRequests.css'

const COLLECTIONS = [
  { path: '/pickup-requests', label: 'Waste pickup', key: 'pickup' },
  { path: '/tree-requests', label: 'Tree service', key: 'tree' },
  { path: '/waterway-requests', label: 'Waterway service', key: 'waterway' },
  { path: '/environmental-reports', label: 'Environmental report', key: 'environmental' },
  { path: '/recyclables-requests', label: 'Recyclables', key: 'recyclables' },
]
const PAGE_SIZE = 20

function displayStatus(status) {
  return status.replaceAll('_', ' ').toLowerCase().replace(/^\w/, (letter) => letter.toUpperCase())
}

function requestDescription(request) {
  return request.materialType || request.issueType || request.requestType ||
    request.category?.replaceAll('_', ' ') || request.type?.replaceAll('_', ' ') ||
    request.location || request.pickupAddress || request.address || 'Service request'
}

function requestLocation(request) {
  return request.location || request.pickupAddress || request.address || ''
}

export default function MyRequestsPage() {
  const { user, status } = useAuth()
  const location = useLocation()
  const [requests, setRequests] = useState([])
  const [nextPages, setNextPages] = useState({})
  const [loading, setLoading] = useState(true)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [error, setError] = useState('')

  async function fetchPages(pages) {
    const results = await Promise.all(COLLECTIONS.map(async (collection) => {
      const page = pages[collection.key]
      if (!page) return null
      const response = await authenticatedRequest(`${collection.path}?page=${page}&limit=${PAGE_SIZE}`)
      return {
        collection,
        page,
        items: (response.data || []).map((request) => ({
          ...request,
          requestKind: collection.key,
          requestLabel: collection.label,
        })),
        pages: response.pagination?.pages || 0,
      }
    }))
    const batches = results.filter(Boolean)
    const newRequests = batches.flatMap(({ items }) => items)
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    setRequests((current) => [...current, ...newRequests]
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)))
    setNextPages((current) => {
      const next = { ...current }
      for (const batch of batches) {
        next[batch.collection.key] = batch.page < batch.pages ? batch.page + 1 : null
      }
      return next
    })
  }

  useEffect(() => {
    if (status !== 'authenticated' || user?.role !== 'RESIDENT') {
      return undefined
    }
    let active = true
    Promise.all(COLLECTIONS.map(async (collection) => {
      const response = await authenticatedRequest(`${collection.path}?page=1&limit=${PAGE_SIZE}`)
      return {
        collection,
        items: (response.data || []).map((request) => ({
          ...request,
          requestKind: collection.key,
          requestLabel: collection.label,
        })),
        pages: response.pagination?.pages || 0,
      }
    }))
      .then((batches) => {
        if (!active) return
        setRequests(batches.flatMap(({ items }) => items)
          .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)))
        setNextPages(Object.fromEntries(batches.map(({ collection, pages }) => [
          collection.key,
          pages > 1 ? 2 : null,
        ])))
      })
      .catch((requestError) => {
        if (active) setError(requestError.message || 'Your requests could not be loaded.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [status, user?.id, user?.role])

  async function loadOlder() {
    const pages = Object.fromEntries(
      Object.entries(nextPages).filter(([, page]) => page).map(([key, page]) => [key, page]),
    )
    if (!Object.keys(pages).length) return
    setLoadingOlder(true)
    setError('')
    try {
      await fetchPages(pages)
    } catch (requestError) {
      setError(requestError.message || 'Older requests could not be loaded.')
    } finally {
      setLoadingOlder(false)
    }
  }

  const canLoadOlder = Object.values(nextPages).some(Boolean)

  return (
    <>
      <SiteNavbar />
      <main className="my-requests-page">
        <header className="my-requests-heading">
          <p className="my-requests-eyebrow">RESIDENT ACCOUNT</p>
          <h1>My requests</h1>
          <p>View requests submitted from your account, newest first. Load older requests to see your full history.</p>
        </header>
        {(status === 'loading' || (status === 'authenticated' && loading)) && <p className="my-requests-message" role="status">Loading your requests…</p>}
        {status !== 'authenticated' && status !== 'loading' && (
          <section className="my-requests-empty">
            <h2>Sign in to see your requests</h2>
            <p>Your request history is private and available only to the account that submitted it.</p>
            <Link className="my-requests-button" to="/login" state={{ from: { pathname: '/my-requests' }, backgroundLocation: location }}>
              Sign in
            </Link>
          </section>
        )}
        {error && <p className="my-requests-error" role="alert">{error}</p>}
        {status === 'authenticated' && !loading && !error && !requests.length && (
          <section className="my-requests-empty">
            <h2>No requests yet</h2>
            <p>Requests you submit while signed in will appear here, including their latest status.</p>
            <Link className="my-requests-button" to="/services">Explore services</Link>
          </section>
        )}
        {requests.length > 0 && (
          <section className="my-requests-list" aria-label="Your service requests">
            {requests.map((request) => (
              <article className="my-request-card" key={`${request.requestKind}-${request.id}`}>
                <div className="my-request-card__top">
                  <span className="my-request-kind">{request.requestLabel}</span>
                  <span className={`my-request-status my-request-status--${request.status.toLowerCase().replaceAll('_', '-')}`}>
                    {displayStatus(request.status)}
                  </span>
                </div>
                <h2>{requestDescription(request)}</h2>
                {requestLocation(request) && <p className="my-request-location">{requestLocation(request)}</p>}
                <div className="my-request-card__footer">
                  <span>
                    <strong>{request.referenceNo}</strong>
                    <time dateTime={request.createdAt}>
                      Submitted {new Date(request.createdAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
                    </time>
                  </span>
                  <Link to={`/request-tracking?reference=${encodeURIComponent(request.referenceNo)}`}>Track status</Link>
                </div>
              </article>
            ))}
          </section>
        )}
        {status === 'authenticated' && canLoadOlder && !loading && (
          <button className="my-requests-button my-requests-load-more" type="button" onClick={loadOlder} disabled={loadingOlder}>
            {loadingOlder ? 'Loading older requests…' : 'Load older requests'}
          </button>
        )}
      </main>
    </>
  )
}
