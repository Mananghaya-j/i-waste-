  import { useCallback, useEffect, useRef, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import { Geolocation } from '@capacitor/geolocation'
import { useNavigate } from 'react-router-dom'
import RouteMap from '../components/RouteMap.jsx'
import { useAuth } from '../hooks/useAuth.js'
import { authenticatedRequest, watchTrackingUpdates } from '../services/authApi.js'
import brandLogo from '../assets/i-WASTE-logo.svg'
import '../styles/guideTracking.css'

const GPS_UPDATE_INTERVAL = 10000

function routeForMap(route) {
  if (!route) return []
  return [{
    id: route.id,
    name: route.name,
    stops: (route.checkpoints || []).map((checkpoint) => ({
      id: checkpoint.id,
      name: checkpoint.streetName,
      state: 'pending',
      position: checkpoint.latitude !== null && checkpoint.longitude !== null
        ? [Number(checkpoint.latitude), Number(checkpoint.longitude)]
        : null,
    })),
  }]
}

function tripPosition(trip) {
  if (!trip || trip.latitude === null || trip.longitude === null) return null
  return [Number(trip.latitude), Number(trip.longitude)]
}

export default function GuideTrackingPage() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [trip, setTrip] = useState(null)
  const [loading, setLoading] = useState(true)
  const [starting, setStarting] = useState(false)
  const [gpsActive, setGpsActive] = useState(false)
  const [locationError, setLocationError] = useState('')
  const [pageError, setPageError] = useState('')
  const [lastSentAt, setLastSentAt] = useState(null)
  const [localPosition, setLocalPosition] = useState(null)
  const watchId = useRef(null)
  const lastSentAtRef = useRef(0)
  const sendingRef = useRef(false)
  const tripRef = useRef(null)
  const previousTripId = useRef(null)

  const stopGps = useCallback(async () => {
    const id = watchId.current
    watchId.current = null
    setGpsActive(false)
    if (id) await Geolocation.clearWatch({ id })
  }, [])

  const refreshTrip = useCallback(async () => {
    try {
      const response = await authenticatedRequest('/trips/guide/active')
      const activeTrip = response.data || null
      tripRef.current = activeTrip
      setTrip(activeTrip)
      setLastSentAt(activeTrip?.locationUpdatedAt || null)
      setPageError('')
      if (!activeTrip && watchId.current) await stopGps()
    } catch (requestError) {
      setPageError(requestError.message || 'The assigned route could not be loaded.')
    } finally {
      setLoading(false)
    }
  }, [stopGps])

  useEffect(() => {
    void Promise.resolve().then(refreshTrip)
    const controller = new AbortController()
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refreshTrip()
    }, 20000)
    watchTrackingUpdates(() => refreshTrip(), { signal: controller.signal })
    return () => {
      controller.abort()
      window.clearInterval(intervalId)
      const id = watchId.current
      watchId.current = null
      if (id) void Geolocation.clearWatch({ id })
    }
  }, [refreshTrip])

  useEffect(() => {
    if (previousTripId.current === trip?.id) return
    previousTripId.current = trip?.id || null
    setLocalPosition(null)
    lastSentAtRef.current = 0
    if (watchId.current) void stopGps()
  }, [stopGps, trip?.id])

  async function sendLocation(position) {
    const currentTrip = tripRef.current
    if (!currentTrip || sendingRef.current || Date.now() - lastSentAtRef.current < GPS_UPDATE_INTERVAL) return
    const { latitude, longitude } = position.coords
    const point = [latitude, longitude]
    lastSentAtRef.current = Date.now()
    sendingRef.current = true
    setLocalPosition(point)
    setLocationError('')

    try {
      const response = await authenticatedRequest(`/trips/${currentTrip.id}/gps`, {
        method: 'PATCH',
        body: { latitude, longitude },
      })
      setLastSentAt(response.data.locationUpdatedAt)
      setTrip((current) => current?.id === currentTrip.id
        ? { ...current, latitude, longitude, locationUpdatedAt: response.data.locationUpdatedAt }
        : current)
    } catch (requestError) {
      setLocationError(requestError.message || 'GPS could not be shared. Check the network connection.')
      if (requestError.status === 404) {
        await stopGps()
        await refreshTrip()
      }
    } finally {
      sendingRef.current = false
    }
  }

  async function startGps() {
    if (!tripRef.current || starting || watchId.current) return
    setLocationError('')
    if (!Capacitor.isNativePlatform() && !window.isSecureContext) {
      setLocationError('GPS sharing requires a secure HTTPS connection. Open the installed app or use the secure site.')
      return
    }
    setStarting(true)
    try {
      const id = await Geolocation.watchPosition(
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
        (position, watchError) => {
          if (watchError) {
            setLocationError(watchError.message || 'Device location is unavailable. Check location permissions.')
            return
          }
          if (position) void sendLocation(position)
        },
      )
      watchId.current = id
      setGpsActive(true)
    } catch (requestError) {
      setLocationError(requestError.message || 'Location permission is required to share GPS.')
    } finally {
      setStarting(false)
    }
  }

  async function signOut() {
    try {
      await stopGps()
      await logout()
      navigate('/', { replace: true })
    } catch (logoutError) {
      setPageError(logoutError.message || 'Sign out failed.')
    }
  }

  const position = trip ? localPosition || tripPosition(trip) : null
  const mapTruck = position
    ? [{ position, title: `Truck ${trip.truck.truckId}`, subtitle: `${trip.route?.name || 'Assigned route'} · Guide GPS` }]
    : []

  if (loading) {
    return <main className="guide-page"><p role="status">Loading your assigned route…</p></main>
  }

  return (
    <div className="guide-page">
      <header className="guide-header">
        <img src={brandLogo} alt="i-WASTE" />
        <div><span>Guide tracking</span><strong>{user?.fullName}</strong></div>
        <button type="button" onClick={signOut}>Sign out</button>
      </header>
      <main className="guide-main">
        <header className="guide-heading">
          <p>TRUCK LOCATION SHARING</p>
          <h1>Your assigned route</h1>
          <span>GPS sharing is available only while an administrator has an active route assigned to you.</span>
        </header>

        {pageError && <p className="guide-alert" role="alert">{pageError}</p>}
        {locationError && <p className="guide-alert" role="alert">{locationError}</p>}

        {!trip ? (
          <section className="guide-card guide-empty">
            <span className="guide-status guide-status--idle">No active assignment</span>
            <h2>Waiting for dispatch</h2>
            <p>Your administrator must confirm a truck and route before GPS tracking can begin. This page will refresh automatically when a route is assigned.</p>
          </section>
        ) : (
          <>
            <section className="guide-card guide-trip-card">
              <div className="guide-trip-title">
                <div>
                  <span className={`guide-status${gpsActive ? ' guide-status--live' : ' guide-status--idle'}`}>
                    {gpsActive ? 'GPS sharing is on' : 'Route active · GPS off'}
                  </span>
                  <h2>{trip.truck.truckId} · {trip.truck.plateNumber}</h2>
                  <p>{trip.route?.name || 'Route'} · Trip {trip.tripNo}</p>
                </div>
                {!gpsActive ? (
                  <button type="button" className="guide-primary" disabled={starting} onClick={startGps}>
                    {starting ? 'Starting GPS…' : 'Start live GPS'}
                  </button>
                ) : (
                  <button type="button" className="guide-stop" onClick={stopGps}>Stop sharing</button>
                )}
              </div>
              <dl className="guide-details">
                <div><dt>Vehicle</dt><dd>{trip.truck.vehicleType}</dd></div>
                <div><dt>Driver</dt><dd>{trip.truck.driverName || 'Not recorded'}</dd></div>
                <div><dt>Route stops</dt><dd>{trip.route?.checkpoints?.length || 0}</dd></div>
                <div><dt>Estimated arrival</dt><dd>{trip.estimatedArrivalAt
                  ? new Date(trip.estimatedArrivalAt).toLocaleString()
                  : 'Not set'}</dd></div>
              </dl>
              <p className="guide-notice">
                Location is shared only for this active trip. Keep i-WASTE open and location services enabled; mobile operating systems may pause GPS when the app is backgrounded or the device is offline.
              </p>
              {lastSentAt && <p className="guide-updated" role="status">Last GPS update sent {new Date(lastSentAt).toLocaleTimeString()}.</p>}
            </section>
            <section className="guide-card" aria-labelledby="guide-map-title">
              <div className="guide-map-heading">
                <div><h2 id="guide-map-title">Route map</h2><p>{position ? 'Showing the latest device GPS position.' : 'Your truck position will appear after the first GPS update.'}</p></div>
                <span className={`guide-live-dot${gpsActive ? ' guide-live-dot--active' : ''}`}>{gpsActive ? 'LIVE' : 'WAITING'}</span>
              </div>
              <RouteMap routes={routeForMap(trip.route)} trucks={mapTruck} />
            </section>
          </>
        )}
      </main>
    </div>
  )
}
