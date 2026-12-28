import { useEffect, useRef } from 'react'
import L from 'leaflet'
import { CircleMarker, MapContainer, Marker, Polyline, TileLayer, Tooltip, useMap, ZoomControl } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'

const DEFAULT_CENTER = [14.6987, 121.1095]
const ROUTE_STYLE = { color: '#1e8e4c', weight: 5, opacity: 0.9 }
const ROUTE_COLORS = ['#1e8e4c', '#2468a2', '#b46b13', '#7750a3', '#ba4656']
const TRUCK_COLORS = ['#075d35', '#174e8c', '#9a5510', '#65408f', '#9c3042']
const REPORT_COLORS = {
  urgent: '#c62828',
  pending: '#e1b52f',
  assigned: '#2778bd',
  'in-progress': '#169b83',
  completed: '#168044',
  neutral: '#718574',
}
const STOP_STYLES = {
  done: { color: '#ffffff', weight: 3, fillColor: '#168044', fillOpacity: 1 },
  current: { color: '#ffffff', weight: 3, fillColor: '#075d35', fillOpacity: 1 },
  pending: { color: '#168044', weight: 3, fillColor: '#ffffff', fillOpacity: 1 },
}
const STATE_LABEL = { done: 'Completed', current: 'Being serviced now', pending: 'Upcoming' }
const TRUCK_ICON = L.divIcon({
  className: 'route-map-truck-marker',
  html: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 6h12v11H2zM14 10h4l4 4v3h-8z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><circle cx="6" cy="18" r="2" fill="currentColor"/><circle cx="18" cy="18" r="2" fill="currentColor"/></svg>',
  iconSize: [38, 38],
  iconAnchor: [19, 19],
})

function isValidPosition(position) {
  return Array.isArray(position) &&
    position.length >= 2 &&
    position.every(Number.isFinite) &&
    Math.abs(position[0]) <= 90 &&
    Math.abs(position[1]) <= 180
}

function MapResizeHandler() {
  const map = useMap()

  useEffect(() => {
    let frame = 0
    const invalidateSize = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        map.invalidateSize({ pan: false, debounceMoveend: true })
      })
    }
    const observer = new ResizeObserver(invalidateSize)

    observer.observe(map.getContainer())
    invalidateSize()

    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [map])

  return null
}

// Re-frames the map whenever a different route is shown.
function FitRoute({ positions, initialPositions, fitOnChange, reframeKey }) {
  const map = useMap()
  const hasFramedInitialPosition = useRef(false)
  const previousReframeKey = useRef(reframeKey)
  const key = positions.map((p) => p.join(',')).join('|')
  const initialKey = initialPositions.map((p) => p.join(',')).join('|')

  useEffect(() => {
    const routeChanged = previousReframeKey.current !== reframeKey
    if (!fitOnChange && hasFramedInitialPosition.current && !routeChanged) return
    const target = positions.length ? positions : !hasFramedInitialPosition.current ? initialPositions : []
    if (!target.length) {
      if (!fitOnChange) hasFramedInitialPosition.current = true
      previousReframeKey.current = reframeKey
      return
    }
    if (target.length > 1) map.fitBounds(target, { padding: [36, 36], maxZoom: 17 })
    else if (target.length === 1) map.setView(target[0], 15)
    hasFramedInitialPosition.current = true
    previousReframeKey.current = reframeKey
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitOnChange, map, key, initialKey, reframeKey])

  return null
}

function FocusMapPositions({ positions }) {
  const map = useMap()
  const validPositions = positions.filter((position) => isValidPosition(position))
  const currentPositions = useRef(validPositions)
  const key = validPositions.map((position) => position.slice(0, 2).join(',')).join('|')

  useEffect(() => {
    currentPositions.current = validPositions
  }, [validPositions])

  useEffect(() => {
    const target = currentPositions.current
    if (target.length > 1) map.fitBounds(target, { padding: [36, 36], maxZoom: 17 })
    else if (target.length === 1) map.setView(target[0].slice(0, 2), Math.max(map.getZoom(), 17), { animate: false })
  }, [map, key])

  return null
}

function MapBoundsReporter({ onBoundsChange }) {
  const map = useMap()

  useEffect(() => {
    if (!onBoundsChange) return undefined
    const reportBounds = () => {
      const bounds = map.getBounds()
      onBoundsChange([bounds.getSouth(), bounds.getWest(), bounds.getNorth(), bounds.getEast()])
    }
    map.on('moveend', reportBounds)
    reportBounds()
    return () => map.off('moveend', reportBounds)
  }, [map, onBoundsChange])

  return null
}

function ResetMapControl({ positions }) {
  const map = useMap()
  const currentPositions = useRef(positions)

  useEffect(() => {
    currentPositions.current = positions
  }, [positions])

  useEffect(() => {
    const control = L.control({ position: 'bottomleft' })
    control.onAdd = () => {
      const container = L.DomUtil.create('div', 'leaflet-control map-reset-control')
      const button = L.DomUtil.create('button', 'map-reset-control__button', container)
      button.type = 'button'
      button.textContent = 'Reset view'
      button.title = 'Reset map to the route or truck locations'
      button.setAttribute('aria-label', button.title)
      L.DomEvent.disableClickPropagation(container)
      L.DomEvent.on(button, 'click', () => {
        const target = currentPositions.current
        if (target.length > 1) map.fitBounds(target, { padding: [36, 36], maxZoom: 17 })
        else if (target.length === 1) map.setView(target[0], 15)
        else map.setView(DEFAULT_CENTER, 15)
      })
      return container
    }
    control.addTo(map)
    return () => control.remove()
  }, [map])

  return null
}

function CenterUserLocationControl({ position, onRequestLocation }) {
  const map = useMap()

  useEffect(() => {
    if (!position && !onRequestLocation) return undefined

    const control = L.control({ position: 'topleft' })
    control.onAdd = () => {
      const container = L.DomUtil.create('div', 'leaflet-control map-center-location')
      const button = L.DomUtil.create('button', 'map-center-location__button', container)
      button.type = 'button'
      button.textContent = position ? 'Center on me' : 'Show my location'
      button.title = position ? 'Center map on my location' : 'Show your device location on the map'
      button.setAttribute('aria-label', button.title)
      L.DomEvent.disableClickPropagation(container)
      L.DomEvent.on(button, 'click', () => {
        if (position) map.setView(position, Math.max(map.getZoom(), 16), { animate: true })
        else onRequestLocation?.()
      })
      return container
    }
    control.addTo(map)

    return () => control.remove()
  }, [map, onRequestLocation, position])

  return null
}

export default function RouteMap({
  stops = [],
  truck = null,
  routes = [],
  trucks = [],
  reports = [],
  userLocation = null,
  onRequestUserLocation,
  roadSegments = [],
  selectedRoadSegments = [],
  suggestedRoadIds = [],
  startPosition = null,
  startLabel = 'Starting point',
  endPosition = null,
  endLabel = 'Destination',
  showStopMarkers = true,
  focusPositions = [],
  fitRouteOnChange = true,
  fitRouteKey = null,
  onRoadSelect,
  onBoundsChange,
  mapClassName = '',
}) {
  const mapRoutes = routes.length ? routes : [{ id: 'default-route', stops }]
  const mappedRoutes = mapRoutes.map((route, index) => ({
    ...route,
    color: ROUTE_COLORS[index % ROUTE_COLORS.length],
    stops: (route.stops || []).filter((stop) => isValidPosition(stop.position)),
  }))
  const mappedReports = reports.filter((report) => isValidPosition(report.position))
  const mappedStops = mappedRoutes.flatMap((route) => route.stops.map((stop) => ({ ...stop, routeId: route.id })))
  const mappedUserLocation = Array.isArray(userLocation) &&
    userLocation.length >= 2 &&
    userLocation.every(Number.isFinite) &&
    Math.abs(userLocation[0]) <= 90 &&
    Math.abs(userLocation[1]) <= 180
    ? userLocation
    : null
  const staticPositions = [
    ...mappedStops.map((stop) => stop.position),
    ...mappedReports.map((report) => report.position),
    ...selectedRoadSegments.flatMap((segment) => segment.coordinates || []),
  ]
  const routeTrucks = trucks.length ? trucks : truck ? [truck] : []
  const mappedTrucks = routeTrucks.filter((routeTruck) => isValidPosition(routeTruck.position))
  const initialTruckPositions = mappedTrucks.slice(0, 1).map((routeTruck) => routeTruck.position)
  const resetPositions = [
    ...staticPositions,
    ...(isValidPosition(startPosition) ? [startPosition] : []),
    ...(isValidPosition(endPosition) ? [endPosition] : []),
    ...(mappedUserLocation ? [mappedUserLocation] : []),
    ...mappedTrucks.map((routeTruck) => routeTruck.position),
  ]
  const selectedIds = new Set(selectedRoadSegments.flatMap((segment) => [segment.id, segment.sourceId || segment.id]))
  const suggestedIds = new Set(suggestedRoadIds)
  const displayedRoads = roadSegments.filter((road) =>
    road.displayable && (!selectedIds.has(road.id) || suggestedIds.has(road.id)))

  return (
    <div className="route-map-shell" role="region" aria-label="Interactive collection route map">
      <MapContainer
        className={`route-map ${mapClassName}`.trim()}
        center={DEFAULT_CENTER}
        zoom={15}
        minZoom={12}
        maxZoom={19}
        scrollWheelZoom={false}
        attributionControl={false}
        zoomControl={false}
      >
        <MapResizeHandler />
        <FitRoute
          positions={staticPositions}
          initialPositions={initialTruckPositions}
          fitOnChange={fitRouteOnChange}
          reframeKey={fitRouteKey}
        />
        <FocusMapPositions positions={focusPositions} />
        <MapBoundsReporter onBoundsChange={onBoundsChange} />
        <CenterUserLocationControl position={mappedUserLocation} onRequestLocation={onRequestUserLocation} />
        <ResetMapControl positions={resetPositions} />
        <TileLayer url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" maxZoom={19} />
        {displayedRoads.map((road) => {
          const suggested = suggestedIds.has(road.id)
          const canSelect = (road.selectable || road.routeSelectable) && Boolean(onRoadSelect)
          const roadLabel = road.name || 'Unnamed mapped road'
          return (
            <Polyline
              key={`road-${road.id}`}
              positions={road.coordinates}
              pathOptions={{
                color: suggested ? '#1677c8' : '#68786d',
                weight: suggested ? 8 : 5,
                opacity: suggested ? 0.95 : 0.7,
                className: canSelect ? 'route-map-road--selectable' : undefined,
              }}
              eventHandlers={canSelect ? {
                click: (event) => onRoadSelect(road, event.latlng),
              } : undefined}
            >
              <Tooltip sticky className="route-map-street-tooltip">
                {roadLabel}
                {suggested
                  ? ' · Suggested connection'
                  : canSelect
                    ? ' · Click to add'
                    : ''}
              </Tooltip>
            </Polyline>
          )
        })}
        {selectedRoadSegments.map((road, index) => {
          const canSelectAgain = (road.selectable || road.routeSelectable) && Boolean(onRoadSelect)
          return (
            <Polyline
              key={`selected-road-${road.id}-${index}`}
              positions={road.coordinates}
              pathOptions={{ color: '#168044', weight: 8, opacity: 0.98 }}
              eventHandlers={canSelectAgain ? {
                click: (event) => onRoadSelect(road, event.latlng),
              } : undefined}
            >
              <Tooltip sticky className="route-map-street-tooltip">
                {road.name || 'Unnamed mapped road'} · In route{canSelectAgain ? ' · Click to remove' : ''}
              </Tooltip>
            </Polyline>
          )
        })}
        {mappedRoutes.map((route) => {
          const routePositions = route.stops.map((stop) => stop.position)
          return routePositions.length > 1
            ? <Polyline key={route.id} positions={routePositions} pathOptions={{ ...ROUTE_STYLE, color: route.color }} />
            : null
        })}
        {showStopMarkers && mappedStops.map((stop) => (
          <CircleMarker
            key={`${stop.routeId}-${stop.id || stop.name}`}
            center={stop.position}
            radius={stop.state === 'current' ? 9 : 7}
            pathOptions={STOP_STYLES[stop.state] || STOP_STYLES.pending}
          >
            <Tooltip>{stop.routeName ? `${stop.routeName} · ` : ''}{stop.name} · {STATE_LABEL[stop.state] || STATE_LABEL.pending}</Tooltip>
          </CircleMarker>
        ))}
        {mappedReports.map((report) => (
          <CircleMarker
            key={`report-${report.id}`}
            center={report.position}
            radius={9}
            pathOptions={{
              color: '#ffffff',
              weight: 3,
              fillColor: REPORT_COLORS[report.status] || REPORT_COLORS.neutral,
              fillOpacity: 1,
            }}
          >
            <Tooltip>{report.title} · {report.referenceNo}</Tooltip>
          </CircleMarker>
        ))}
        {mappedUserLocation && (
          <CircleMarker
            center={mappedUserLocation}
            radius={10}
            pathOptions={{ color: '#ffffff', weight: 4, fillColor: '#1769aa', fillOpacity: 1 }}
          >
            <Tooltip permanent direction="top" offset={[0, -10]} opacity={1}>Your device location</Tooltip>
          </CircleMarker>
        )}
        {isValidPosition(startPosition) && (
          <CircleMarker
            center={startPosition}
            radius={10}
            pathOptions={{ color: '#ffffff', weight: 3, fillColor: '#e8891c', fillOpacity: 1 }}
          >
            <Tooltip permanent direction="top" offset={[0, -9]} opacity={1}>{startLabel}</Tooltip>
          </CircleMarker>
        )}
        {isValidPosition(endPosition) && (
          <CircleMarker
            center={endPosition}
            radius={10}
            pathOptions={{ color: '#ffffff', weight: 3, fillColor: '#1677c8', fillOpacity: 1 }}
          >
            <Tooltip permanent direction="top" offset={[0, -9]} opacity={1}>{endLabel}</Tooltip>
          </CircleMarker>
        )}
        {mappedTrucks.map((routeTruck, index) => (
          <Marker
            key={`${routeTruck.title}-${index}`}
            position={routeTruck.position}
            icon={index === 0 ? TRUCK_ICON : L.divIcon({
              ...TRUCK_ICON.options,
              className: `route-map-truck-marker route-map-truck-marker--${index % TRUCK_COLORS.length}`,
            })}
            title={routeTruck.title}
          >
            <Tooltip permanent direction="right" offset={[12, 0]} opacity={1}>
              <span className="map-route-tooltip">
                <strong>{routeTruck.title}</strong>
                <small>{routeTruck.subtitle}</small>
              </span>
            </Tooltip>
          </Marker>
        ))}
        <ZoomControl position="topright" />
      </MapContainer>
      <a
        className="map-attribution"
        href="https://www.openstreetmap.org/copyright"
        target="_blank"
        rel="noreferrer"
      >
        © OpenStreetMap contributors
      </a>
    </div>
  )
}