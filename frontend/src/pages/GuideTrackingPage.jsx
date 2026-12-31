import { useCallback, useEffect, useRef, useState } from 'react'
import { Capacitor, registerPlugin } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'
import { Geolocation } from '@capacitor/geolocation'
import { Network } from '@capacitor/network'
import { useNavigate } from 'react-router-dom'
import RouteMap from '../components/RouteMap.jsx'
import { useAuth } from '../hooks/useAuth.js'
import { authenticatedRequest, watchTrackingUpdates } from '../services/authApi.js'
import {
  createGuidePingId,
  enqueueGuidePing,
  flushGuideLocationQueue,
} from '../services/guideLiveTracking.js'
import { shouldSendGuidePing } from '../utils/guideTracking.js'
import { nearestRouteCheckpointIndex } from '../utils/tracking.js'
import brandLogo from '../assets/i-WASTE-logo.svg'
import '../styles/guideTracking.css'

const BackgroundGeolocation = registerPlugin('BackgroundGeolocation')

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

async function clearLocationWatcher(id) {
  if (Capacitor.isNativePlatform()) await BackgroundGeolocation.removeWatcher({ id })
  else await Geolocation.clearWatch({ id })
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
  const lastSentPositionRef = useRef(null)
  const sendingRef = useRef(false)
  const tripRef = useRef(null)
  const previousTripId = useRef(null)

  const stopGps = useCallback(async () => {
    const id = watchId.current
    watchId.current = null
    setGpsActive(false)
    if (id) await clearLocationWatcher(id)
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
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') void refreshTrip()
    }
    watchTrackingUpdates(() => refreshTrip(), { signal: controller.signal })
    document.addEventListener('visibilitychange', refreshWhenVisible)
    return () => {
      controller.abort()
      document.removeEventListener('visibilitychange', refreshWhenVisible)
      const id = watchId.current
      watchId.current = null
      if (id) void clearLocationWatcher(id).catch((error) => {
        console.error('Guide GPS watcher cleanup failed.', error)
      })
    }
  }, [refreshTrip])

  useEffect(() => {
    if (previousTripId.current === trip?.id) return
    previousTripId.current = trip?.id || null
    setLocalPosition(null)
    lastSentPositionRef.current = null
    if (watchId.current) void stopGps()
  }, [stopGps, trip?.id])

  async function sendLocation(position) {
    const currentTrip = tripRef.current
    if (!currentTrip) return
    const coordinates = position.coords || position
    const { latitude, longitude } = coordinates
    if (!Number.isFinite(latitude) || Math.abs(latitude) > 90 ||
      !Number.isFinite(longitude) || Math.abs(longitude) > 180) {
      setLocationError('The device returned an invalid GPS position.')
      return
    }
    const point = {
      lat: latitude,
      lng: longitude,
      recorded_at: Number.isFinite(position.time) ? position.time : Date.now(),
    }
    setLocalPosition([latitude, longitude])
    if (sendingRef.current || !shouldSendGuidePing(lastSentPositionRef.current, point)) return
    if (user?.role !== 'GUIDE') {
      setLocationError('Only an authenticated Guide can share route GPS.')
      return
    }
    lastSentPositionRef.current = point
    sendingRef.current = true
    setLocationError('')

    try {
      try {
        const locationPing = {
          ping_id: createGuidePingId(),
          route_id: currentTrip.routeId || currentTrip.route?.id || null,
          ...point,
          ...(Number.isFinite(coordinates.speed) && coordinates.speed >= 0
            ? { speed: coordinates.speed }
            : {}),
          ...(Number.isFinite(coordinates.heading ?? coordinates.bearing) &&
            (coordinates.heading ?? coordinates.bearing) >= 0
            ? { heading: coordinates.heading ?? coordinates.bearing }
            : {}),
        }
        await enqueueGuidePing(user.id, locationPing)
      } catch (queueError) {
        setLocationError(queueError.message || 'GPS could not be saved for offline recovery.')
      }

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
      }

      try {
        await flushGuideLocationQueue(user.id)
      } catch (queueError) {
        setLocationError(queueError.message || 'GPS is queued locally and will retry when connected.')
      }
    } finally {
      sendingRef.current = false
    }
  }

  async function startGps() {
    if (!tripRef.current || starting || watchId.current) return
    if (user?.role !== 'GUIDE') {
      setLocationError('Only an authenticated Guide can start route GPS sharing.')
      return
    }
    setLocationError('')
    if (!Capacitor.isNativePlatform() && !window.isSecureContext) {
      setLocationError('GPS sharing requires a secure HTTPS connection. Open the installed app or use the secure site.')
      return
    }
    setStarting(true)
    try {
      if (Capacitor.getPlatform() === 'android') {
        const permission = await LocalNotifications.checkPermissions()
        if (permission.display !== 'granted') {
          const requested = await LocalNotifications.requestPermissions()
          if (requested.display !== 'granted') {
            throw new Error('Allow notifications so Android can show the required background GPS indicator.')
          }
        }
      }
      const onLocation = (position, watchError) => {
        if (watchError) {
          setLocationError(watchError.message || 'Device location is unavailable. Check location permissions.')
          return
        }
        if (position) void sendLocation(position)
      }
      const id = Capacitor.isNativePlatform()
        ? await BackgroundGeolocation.addWatcher({
          backgroundMessage: 'i-WASTE is sharing GPS for your active collection route.',
          backgroundTitle: 'i-WASTE Guide tracking',
          requestPermissions: true,
          stale: false,
          distanceFilter: 10,
        }, onLocation)
        : await Geolocation.watchPosition(
          { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 },
          onLocation,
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
      void flushGuideLocationQueue(user?.id).catch((queueError) => {
        console.error('Guide location queue remains on this device after sign out.', queueError)
      })
      await logout()
      navigate('/', { replace: true })
    } catch (logoutError) {
      setPageError(logoutError.message || 'Sign out failed.')
    }
  }

  useEffect(() => {
    if (user?.role !== 'GUIDE' || !user.id) return undefined
    let active = true
    let networkListener
    const flush = () => {
      if (!active || (!Capacitor.isNativePlatform() && navigator.onLine === false)) return
      void flushGuideLocationQueue(user.id).catch((queueError) => {
        if (active) setLocationError(queueError.message || 'Saved Guide locations could not be sent yet.')
      })
    }
    const intervalId = window.setInterval(flush, 5000)
    window.addEventListener('online', flush)
    if (Capacitor.isNativePlatform()) {
      void Network.addListener('networkStatusChange', ({ connected }) => {
        if (connected) flush()
      }).then((listener) => {
        if (active) networkListener = listener
        else void listener.remove()
      }).catch((networkError) => {
        if (active) setLocationError(networkError.message || 'Network monitoring is unavailable.')
      })
    }
    flush()
    return () => {
      active = false
      window.clearInterval(intervalId)
      window.removeEventListener('online', flush)
      if (networkListener) void networkListener.remove()
    }
  }, [user?.id, user?.role])

  const mapRoutes = routeForMap(trip?.route)
  const position = trip ? localPosition || tripPosition(trip) : null
  const isPositionNearRoute = position &&
    nearestRouteCheckpointIndex(mapRoutes[0]?.stops, position) >= 0
  const mapTruck = isPositionNearRoute
    ? [{ position, title: `Truck ${trip.truck.truckId}`, subtitle: `${trip.route?.name || 'Assigned route'} · Guide GPS` }]
    : []

  if (loading) {
    return (
      <main className="guide-page guide-page--loading">
        <div className="guide-loading-card" role="status">
          <span aria-hidden="true" />
          <p>Loading your assigned route…</p>
        </div>
      </main>
    )
  }

  return (
    <div className="guide-page">
      <header className="guide-header">
        <div className="guide-header-inner">
          <img src={brandLogo} alt="i-WASTE" />
          <div><span>Guide tracking</span><strong>{user?.fullName}</strong></div>
          <button type="button" onClick={signOut}>Sign out</button>
        </div>
      </header>
      <main className="guide-main">
        <header className="guide-heading">
          <p>TRUCK LOCATION SHARING</p>
          <h1>Your assigned route</h1>
          <span>GPS sharing starts for your active route. Your current street updates automatically near mapped route points.</span>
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
                Location is shared only for this active trip. The truck QR code is scanned once to activate the route; current street detection uses mapped route points within 50 m. Allow background location when prompted.
              </p>
              {lastSentAt && <p className="guide-updated" role="status">Last GPS update sent {new Date(lastSentAt).toLocaleTimeString()}.</p>}
            </section>
            <section className="guide-card" aria-labelledby="guide-map-title">
              <div className="guide-map-heading">
                <div><h2 id="guide-map-title">Route map</h2><p>{position
                  ? isPositionNearRoute
                    ? 'Showing the latest device GPS position near your assigned route.'
                    : 'Your location is hidden unless it is within 50 m of a mapped route point.'
                  : 'Your truck position will appear after the first GPS update.'}</p></div>
                <span className={`guide-live-dot${gpsActive ? ' guide-live-dot--active' : ''}`}>{gpsActive ? 'LIVE' : 'WAITING'}</span>
              </div>
              <RouteMap routes={mapRoutes} trucks={mapTruck} />
            </section>
          </>
        )}
      </main>
    </div>
  )
}
