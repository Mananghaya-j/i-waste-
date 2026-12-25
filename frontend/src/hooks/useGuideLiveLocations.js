import { useEffect, useMemo, useRef, useState } from 'react'
import { App } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import { publicRequest } from '../services/authApi.js'

const POLL_INTERVAL_MS = 5000
const STALE_AFTER_MS = 2 * 60 * 1000
const MAX_FUTURE_CLOCK_SKEW_MS = 24 * 60 * 60 * 1000
const ANIMATION_MS = 1000

function isFreshGuideLocation(location, now) {
  const age = now - location.updated_at
  return age <= STALE_AFTER_MS && age >= -MAX_FUTURE_CLOCK_SKEW_MS
}

function isValidGuideLocation(location, now) {
  const updatedAt = Number(location.updated_at)
  const latitude = Number(location.lat)
  const longitude = Number(location.lng)
  return typeof location.guide_id === 'string' &&
    Number.isFinite(updatedAt) &&
    isFreshGuideLocation({ updated_at: updatedAt }, now) &&
    Number.isFinite(latitude) &&
    Math.abs(latitude) <= 90 &&
    Number.isFinite(longitude) &&
    Math.abs(longitude) <= 180
}

export function useGuideLiveLocations(enabled = true) {
  const [locations, setLocations] = useState([])
  const [error, setError] = useState('')
  const [now, setNow] = useState(0)
  const locationsRef = useRef([])

  useEffect(() => {
    if (!enabled) {
      locationsRef.current = []
      return undefined
    }

    let active = true
    let visible = document.visibilityState === 'visible'
    let appActive = true
    let requestPending = false
    let timerId
    let animationId
    let appStateListener

    const shouldPoll = () => active && visible && appActive
    const stopTimer = () => {
      if (timerId) window.clearTimeout(timerId)
      timerId = undefined
    }

    function animateLocations(nextLocations) {
      if (animationId) cancelAnimationFrame(animationId)
      if (!nextLocations.length) {
        locationsRef.current = []
        setLocations([])
        return
      }

      const previousById = new Map(locationsRef.current.map((location) => [location.guide_id, location]))
      const transitions = nextLocations.map((location) => {
        const previous = previousById.get(location.guide_id)
        return {
          location,
          fromLat: previous?.lat ?? location.lat,
          fromLng: previous?.lng ?? location.lng,
        }
      })
      const startTime = performance.now()
      const animate = (time) => {
        if (!active) return
        const progress = Math.min(1, (time - startTime) / ANIMATION_MS)
        const interpolated = transitions.map(({ location, fromLat, fromLng }) => ({
          ...location,
          lat: fromLat + (location.lat - fromLat) * progress,
          lng: fromLng + (location.lng - fromLng) * progress,
        }))
        locationsRef.current = interpolated
        setLocations(interpolated)
        if (progress < 1) animationId = requestAnimationFrame(animate)
      }
      animationId = requestAnimationFrame(animate)
    }

    async function refresh() {
      if (!shouldPoll() || requestPending) return
      requestPending = true
      setNow(Date.now())
      try {
        const response = await publicRequest('/guides/active')
        if (!Array.isArray(response?.data)) throw new Error('The server returned an invalid active Guide list.')
        const receivedAt = Date.now()
        const nextLocations = response.data
          .filter((location) => isValidGuideLocation(location, receivedAt))
          .map((location) => ({
            ...location,
            lat: Number(location.lat),
            lng: Number(location.lng),
            updated_at: Number(location.updated_at),
          }))
        if (active) {
          setNow(receivedAt)
          setError('')
          animateLocations(nextLocations)
        }
      } catch (requestError) {
        if (active) {
          setNow(Date.now())
          setError(requestError instanceof Error ? requestError.message : 'Live Guide locations are unavailable.')
        }
      } finally {
        requestPending = false
        if (shouldPoll()) timerId = window.setTimeout(refresh, POLL_INTERVAL_MS)
      }
    }

    function updateActivity() {
      visible = document.visibilityState === 'visible'
      if (shouldPoll()) {
        stopTimer()
        void refresh()
      } else {
        stopTimer()
        if (animationId) cancelAnimationFrame(animationId)
      }
    }

    document.addEventListener('visibilitychange', updateActivity)
    if (Capacitor.isNativePlatform()) {
      void App.addListener('appStateChange', ({ isActive }) => {
        appActive = isActive
        updateActivity()
      }).then((listener) => {
        if (active) appStateListener = listener
        else void listener.remove()
      }).catch((listenerError) => {
        if (active) setError(listenerError.message || 'App activity state is unavailable.')
      })
    }

    void refresh()
    return () => {
      active = false
      stopTimer()
      if (animationId) cancelAnimationFrame(animationId)
      document.removeEventListener('visibilitychange', updateActivity)
      if (appStateListener) void appStateListener.remove()
    }
  }, [enabled])

  const freshLocations = useMemo(
    () => enabled
      ? locations.filter((location) => isFreshGuideLocation(location, now))
      : [],
    [enabled, locations, now],
  )
  return { locations: freshLocations, error: enabled ? error : '' }
}
