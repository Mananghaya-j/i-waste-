import { useCallback, useEffect, useRef, useState } from 'react'
import { authenticatedRequest } from '../services/authApi.js'
import AdminDataTable from './AdminDataTable.jsx'
import ModalDialog from './ModalDialog.jsx'
import { listData } from '../utils/apiResponse.js'
import {
  closestRoadStart,
  connectedRoadSegmentsByName,
  connectedRoadOptions,
  connectRoadSelection,
  loadOsmRoadNetwork,
  MAX_ROUTE_ROADS,
  MAX_ROUTE_STOPS,
  mapOrderedStreetList,
  normalizeStreetName,
  parseStreetList,
  removeRoadFromSelection,
  routeCheckpointsFromRoads,
  searchOsmAddresses,
} from '../utils/osmRoadNetwork.js'
import { readDocxRouteRows } from '../utils/docxRouteImport.js'
import RouteMap from './RouteMap.jsx'

const EMPTY_CHECKPOINT = { streetName: '', latitude: '', longitude: '' }
const EMPTY_TRUCK = {
  truckId: '',
  plateNumber: '',
  vehicleType: '',
  capacityKg: '',
  driverName: '',
  crew: '',
  adminId: '',
  status: 'IDLE',
}

function truckFormFrom(truck) {
  return truck ? {
    truckId: truck.truckId,
    plateNumber: truck.plateNumber,
    vehicleType: truck.vehicleType,
    capacityKg: truck.capacityKg ?? '',
    driverName: truck.driverName ?? '',
    crew: truck.crew ?? '',
    adminId: truck.adminId ?? '',
    status: truck.status,
  } : { ...EMPTY_TRUCK }
}

function routeFormFrom(route) {
  return route ? {
    form: {
      name: route.name,
      description: route.description ?? '',
      isActive: route.isActive,
    },
    checkpoints: route.checkpoints?.length
      ? route.checkpoints.map((stop) => ({
          streetName: stop.streetName,
          latitude: stop.latitude ?? '',
          longitude: stop.longitude ?? '',
        }))
      : [{ ...EMPTY_CHECKPOINT }],
  } : {
    form: { name: '', description: '', isActive: true },
    checkpoints: [{ ...EMPTY_CHECKPOINT }],
  }
}

function uniqueNewRouteStops(existingStops, newStops) {
  const existingNames = new Set(existingStops
    .map((stop) => normalizeStreetName(stop.streetName || ''))
    .filter(Boolean))
  const lastIndexByName = new Map()
  newStops.forEach((stop, index) => {
    const name = normalizeStreetName(stop.streetName || '')
    if (name && !existingNames.has(name)) lastIndexByName.set(name, index)
  })
  return newStops.filter((stop, index) => {
    const name = normalizeStreetName(stop.streetName || '')
    return name && !existingNames.has(name) && lastIndexByName.get(name) === index
  })
}

async function fetchAllPages(path, resourceName) {
  const firstPage = await authenticatedRequest(`${path}?page=1&limit=100`)
  const pagination = firstPage.data?.pagination || firstPage.pagination
  const remainingPages = Array.from({ length: Math.max(0, (pagination?.pages || 1) - 1) }, (_, index) => index + 2)
  const responses = await Promise.all(remainingPages.map((page) =>
    authenticatedRequest(`${path}?page=${page}&limit=100`)))
  return [
    ...listData(firstPage, resourceName),
    ...responses.flatMap((response) => listData(response, resourceName)),
  ]
}

function RouteAddressControl({
  id,
  label,
  value,
  onChange,
  onSearch,
  searching,
  results,
  candidateId,
  onSelect,
  selectedAddress,
  onClear,
  error,
  status,
  helpText,
}) {
  return (
    <>
      <div className="admin-route-builder__address">
        <label htmlFor={id}>{label}</label>
        <div>
          <input
            id={id}
            type="search"
            value={value}
            maxLength="200"
            placeholder="Street, barangay, or landmark"
            onChange={(event) => onChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                onSearch()
              }
            }}
          />
          <button type="button" className="admin-button" onClick={onSearch} disabled={searching}>
            {searching ? 'Searching…' : 'Find address'}
          </button>
        </div>
        <small>{helpText}</small>
      </div>
      {results.length > 1 && (
        <label className="admin-route-builder__address-choice">
          Choose the matching address
          <select
            value={candidateId}
            onChange={(event) => {
              const address = results.find((candidate) => candidate.id === event.target.value)
              if (address) onSelect(address)
            }}
          >
            <option value="">Select an address</option>
            {results.map((address) => (
              <option key={address.id} value={address.id}>{address.displayName}</option>
            ))}
          </select>
        </label>
      )}
      {selectedAddress && (
        <>
          <p className="admin-route-builder__address-result">Selected: {selectedAddress.displayName}</p>
          <button type="button" className="admin-button admin-button--small admin-button--quiet" onClick={onClear}>
            Clear starting point
          </button>
        </>
      )}
      {error && <p className="admin-message admin-message--error" role="alert">{error}</p>}
      {status && <p className="admin-panel-note" role="status">{status}</p>}
    </>
  )
}

function FleetManagement() {
  const [trucks, setTrucks] = useState([])
  const [routes, setRoutes] = useState([])
  const [tickets, setTickets] = useState([])
  const [admins, setAdmins] = useState([])
  const [guides, setGuides] = useState([])
  const [activeTab, setActiveTab] = useState('assign')
  const [configurationTab, setConfigurationTab] = useState('trucks')
  const [positionSelection, setPositionSelection] = useState({})
  const [routeChangeSelection, setRouteChangeSelection] = useState({})
  const [statusSelection, setStatusSelection] = useState({})
  const [managedTruckId, setManagedTruckId] = useState('')
  const [pendingTripAction, setPendingTripAction] = useState(null)
  const [pendingRouteDelete, setPendingRouteDelete] = useState(null)
  const [routeDeleteError, setRouteDeleteError] = useState('')
  const [routeHistoryTruck, setRouteHistoryTruck] = useState(null)
  const [routeHistory, setRouteHistory] = useState([])
  const [routeHistoryLoading, setRouteHistoryLoading] = useState(false)
  const [routeHistoryError, setRouteHistoryError] = useState('')
  const [selectedTruckId, setSelectedTruckId] = useState('')
  const [selectedRouteId, setSelectedRouteId] = useState('')
  const [truckForm, setTruckForm] = useState(EMPTY_TRUCK)
  const [routeForm, setRouteForm] = useState({ name: '', description: '', isActive: true })
  const [checkpoints, setCheckpoints] = useState([{ ...EMPTY_CHECKPOINT }])
  const [guidedRouteBuilding, setGuidedRouteBuilding] = useState(true)
  const [roadNetwork, setRoadNetwork] = useState([])
  const [selectedRoads, setSelectedRoads] = useState([])
  const [highlightedRoads, setHighlightedRoads] = useState([])
  const [roadMapReady, setRoadMapReady] = useState(false)
  const roadBounds = useRef(null)
  const [roadLoading, setRoadLoading] = useState(false)
  const [roadError, setRoadError] = useState('')
  const [roadStatus, setRoadStatus] = useState('')
  const roadRequest = useRef(null)
  const roadAutoLoadAttempted = useRef(false)
  const loadRoadsRef = useRef(null)
  const [startAddress, setStartAddress] = useState('')
  const [addressResults, setAddressResults] = useState([])
  const [selectedAddress, setSelectedAddress] = useState(null)
  const [addressCandidateId, setAddressCandidateId] = useState('')
  const [addressSearching, setAddressSearching] = useState(false)
  const [addressError, setAddressError] = useState('')
  const [addressStatus, setAddressStatus] = useState('')
  const [streetListText, setStreetListText] = useState('')
  const [docxRouteRows, setDocxRouteRows] = useState([])
  const [selectedDocxRouteId, setSelectedDocxRouteId] = useState('')
  const [docxImporting, setDocxImporting] = useState(false)
  const [docxImportNotice, setDocxImportNotice] = useState('')
  const addressRequest = useRef(null)
  const lastAddressSearch = useRef(0)
  const updateRoadBounds = useCallback((bounds) => {
    roadBounds.current = bounds
    setRoadMapReady(true)
  }, [])
  const [tripTruckId, setTripTruckId] = useState('')
  const [tripRouteId, setTripRouteId] = useState('')
  const [tripGuideId, setTripGuideId] = useState('')
  const [tripEstimatedArrival, setTripEstimatedArrival] = useState('')
  const [pendingDispatch, setPendingDispatch] = useState(false)
  const [routeDispatchOpen, setRouteDispatchOpen] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const refresh = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [allTrucks, routeResult, allUsers, allTickets] = await Promise.all([
        fetchAllPages('/trucks/manage', 'truck'),
        authenticatedRequest('/routes/manage'),
        fetchAllPages('/users/roles', 'user'),
        fetchAllPages('/trips', 'trip'),
      ])
      setTrucks(allTrucks)
      setRoutes(listData(routeResult, 'route'))
      setAdmins(allUsers.filter((user) => user.role === 'ADMIN' && user.status === 'ACTIVE'))
      setGuides(allUsers.filter((user) => user.role === 'GUIDE' && user.status === 'ACTIVE'))
      setTickets(allTickets)
    } catch (requestError) {
      setError(requestError.message || 'Fleet configuration could not be loaded.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    Promise.resolve().then(() => active && refresh())
    return () => { active = false }
  }, [refresh])

  useEffect(() => () => {
    const controller = roadRequest.current
    roadRequest.current = null
    controller?.abort()
    const addressController = addressRequest.current
    addressRequest.current = null
    addressController?.abort()
  }, [])

  useEffect(() => {
    if (
      !roadMapReady ||
      !guidedRouteBuilding ||
      addressSearching ||
      roadAutoLoadAttempted.current
    ) return
    roadAutoLoadAttempted.current = true
    loadRoadsRef.current?.()
  }, [addressSearching, guidedRouteBuilding, roadMapReady, selectedAddress?.id, selectedRouteId])

  useEffect(() => {
    if (!routeHistoryTruck) return undefined
    let active = true
    authenticatedRequest(`/trips/route-changes?truckId=${encodeURIComponent(routeHistoryTruck.id)}`)
      .then((response) => {
        if (active) setRouteHistory(listData(response, 'route changes'))
      })
      .catch((requestError) => {
        if (active) setRouteHistoryError(requestError.message || 'Route-change history could not be loaded.')
      })
      .finally(() => {
        if (active) setRouteHistoryLoading(false)
      })
    return () => { active = false }
  }, [routeHistoryTruck])

  async function submitTruck(event) {
    event.preventDefault()
    setSaving(true)
    setError('')
    setNotice('')
    const form = new FormData(event.currentTarget)
    const body = {
      truckId: form.get('truckId'),
      plateNumber: form.get('plateNumber'),
      vehicleType: form.get('vehicleType'),
      status: form.get('status'),
      capacityKg: form.get('capacityKg') ? Number(form.get('capacityKg')) : null,
      driverName: form.get('driverName') || null,
      crew: form.get('crew') || null,
      adminId: form.get('adminId') || null,
    }
    const currentTruck = trucks.find((truck) => truck.id === selectedTruckId)
    if (selectedTruckId && body.adminId === (currentTruck?.adminId ?? null)) delete body.adminId
    if (!selectedTruckId) {
      for (const key of ['capacityKg', 'driverName', 'crew', 'adminId', 'status']) {
        if (body[key] === null || key === 'status') delete body[key]
      }
    }
    try {
      const saved = await authenticatedRequest(
        selectedTruckId ? `/trucks/${selectedTruckId}` : '/trucks',
        { method: selectedTruckId ? 'PUT' : 'POST', body },
      )
      setNotice(`Truck ${saved.data.truckId} ${selectedTruckId ? 'updated' : 'registered'}.`)
      setSelectedTruckId(saved.data.id)
      setTruckForm(truckFormFrom(saved.data))
      await refresh()
    } catch (requestError) {
      setError(requestError.message || 'Truck information could not be saved.')
    } finally {
      setSaving(false)
    }
  }

  async function submitRoute(event) {
    event.preventDefault()
    setSaving(true)
    setError('')
    setNotice('')
    const form = new FormData(event.currentTarget)
    const body = {
      name: form.get('name'),
      description: form.get('description') || null,
      isActive: form.get('isActive') === 'on',
      checkpoints: checkpoints.filter((stop) => stop.streetName.trim()).map((stop, index) => ({
        sequence: index + 1,
        streetName: stop.streetName.trim(),
        ...(stop.latitude !== '' ? { latitude: Number(stop.latitude) } : {}),
        ...(stop.longitude !== '' ? { longitude: Number(stop.longitude) } : {}),
      })),
    }
    try {
      const saved = await authenticatedRequest(
        selectedRouteId ? `/routes/${selectedRouteId}` : '/routes',
        { method: selectedRouteId ? 'PUT' : 'POST', body },
      )
      setNotice(`Route "${saved.data.name}" ${selectedRouteId ? 'updated' : 'created'}.`)
      setSelectedRouteId(saved.data.id)
      const savedRoute = routeFormFrom(saved.data)
      setRouteForm(savedRoute.form)
      setCheckpoints(savedRoute.checkpoints)
      await refresh()
    } catch (requestError) {
      setError(requestError.message || 'Route information could not be saved.')
    } finally {
      setSaving(false)
    }
  }

  async function confirmRouteDelete() {
    if (!pendingRouteDelete) return
    setSaving(true)
    setRouteDeleteError('')
    try {
      await authenticatedRequest(`/routes/${pendingRouteDelete.id}`, { method: 'DELETE' })
      setNotice(`Route "${pendingRouteDelete.name}" deleted.`)
      setPendingRouteDelete(null)
      selectRoute('')
      await refresh()
    } catch (requestError) {
      setRouteDeleteError(requestError.message || 'The route could not be deleted.')
    } finally {
      setSaving(false)
    }
  }

  async function startTrip(event) {
    event.preventDefault()
    if (!tripGuideId && !tripEstimatedArrival) {
      setError('Choose a Guide or enter an estimated arrival time before dispatch.')
      return
    }
    if (tripEstimatedArrival && new Date(tripEstimatedArrival).getTime() <= Date.now()) {
      setError('Estimated arrival must be in the future.')
      return
    }
    setError('')
    setNotice('')
    setPendingDispatch(true)
  }

  async function confirmDispatch() {
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const result = await authenticatedRequest('/trips', {
        method: 'POST',
        body: {
          truckId: tripTruckId,
          routeId: tripRouteId,
          ...(tripGuideId ? { guideId: tripGuideId } : {}),
          ...(tripEstimatedArrival ? { estimatedArrivalAt: new Date(tripEstimatedArrival).toISOString() } : {}),
        },
      })
      setNotice(`Route "${result.data.route?.name || 'route'}" assigned to truck ${result.data.truck.truckId}.`)
      setPendingDispatch(false)
      setTripGuideId('')
      setTripEstimatedArrival('')
      await refresh()
    } catch (requestError) {
      setError(requestError.message || 'The route could not be assigned to this truck.')
    } finally {
      setSaving(false)
    }
  }

  async function setTripPosition(ticket, routeCheckpointId) {
    setSaving(true)
    setError('')
    setNotice('')
    try {
      await authenticatedRequest(`/trips/${ticket.id}/position`, {
        method: 'PATCH',
        body: { routeCheckpointId },
      })
      const stop = ticket.route.checkpoints.find((checkpoint) => checkpoint.id === routeCheckpointId)
      setNotice(`Truck ${ticket.truck.truckId} position set to ${stop.streetName}.`)
      await refresh()
    } catch (requestError) {
      setError(requestError.message || 'The truck position could not be updated.')
    } finally {
      setSaving(false)
    }
  }

  function changeTripRoute(ticket, routeId) {
    setPendingTripAction({ type: 'change', ticket, routeId })
  }

  function removeTripRoute(ticket) {
    setPendingTripAction({ type: 'remove', ticket })
  }

  async function confirmTripAction() {
    const action = pendingTripAction
    if (!action) return
    setSaving(true)
    setError('')
    setNotice('')
    try {
      if (action.type === 'change') {
        await authenticatedRequest(`/trips/${action.ticket.id}/route`, {
          method: 'PATCH',
          body: { routeId: action.routeId },
        })
        const route = routes.find((item) => item.id === action.routeId)
        setNotice(`Truck ${action.ticket.truck.truckId} moved to ${route?.name || 'the selected route'} with a new trip ticket. Its previous trip remains in history as cancelled.`)
        setRouteChangeSelection((current) => ({ ...current, [action.ticket.id]: '' }))
        setStatusSelection((current) => ({ ...current, [action.ticket.truck.id]: 'ACTIVE' }))
      } else {
        await authenticatedRequest(`/trips/${action.ticket.id}/cancel`, { method: 'POST', body: {} })
        setNotice(`Truck ${action.ticket.truck.truckId} was removed from its route and set to Idle. Its trip remains in history as cancelled.`)
        setStatusSelection((current) => ({ ...current, [action.ticket.truck.id]: 'IDLE' }))
      }
      setPendingTripAction(null)
      await refresh()
    } catch (requestError) {
      setError(requestError.message || 'The route action could not be completed.')
    } finally {
      setSaving(false)
    }
  }

  async function updateTruckStatus(truckId, status) {
    setSaving(true)
    setError('')
    setNotice('')
    try {
      await authenticatedRequest(`/trucks/${truckId}`, { method: 'PUT', body: { status } })
      setNotice(`Truck status updated to ${status.replaceAll('_', ' ').toLowerCase()}.`)
      setStatusSelection((current) => {
        const next = { ...current }
        delete next[truckId]
        return next
      })
      await refresh()
    } catch (requestError) {
      setError(requestError.message || 'The truck status could not be updated.')
    } finally {
      setSaving(false)
    }
  }

  function updateCheckpoint(index, field, value) {
    setCheckpoints((current) => current.map((stop, stopIndex) =>
      stopIndex === index ? { ...stop, [field]: value } : stop))
  }

  function selectTruck(id) {
    setSelectedTruckId(id)
    setTruckForm(truckFormFrom(trucks.find((truck) => truck.id === id)))
  }

  function selectRoute(id) {
    roadRequest.current?.abort()
    roadRequest.current = null
    addressRequest.current?.abort()
    addressRequest.current = null
    setRoadLoading(false)
    setAddressSearching(false)
    setRoadNetwork([])
    setSelectedRouteId(id)
    roadAutoLoadAttempted.current = false
    setStreetListText('')
    setDocxRouteRows([])
    setSelectedDocxRouteId('')
    setDocxImportNotice('')
    const selected = routeFormFrom(routes.find((route) => route.id === id))
    setRouteForm(selected.form)
    setCheckpoints(selected.checkpoints)
    setGuidedRouteBuilding(true)
    setSelectedRoads([])
    setHighlightedRoads([])
    setRoadError('')
    setRoadStatus('')
    setAddressResults([])
    setSelectedAddress(null)
    setAddressCandidateId('')
    setAddressError('')
    setAddressStatus('')
  }

  async function importRouteDocument(file) {
    setDocxImporting(true)
    setDocxImportNotice('')
    setRoadError('')
    try {
      const result = await readDocxRouteRows(file)
      setDocxRouteRows(result.routes)
      setSelectedDocxRouteId(result.routes[0].id)
      setStreetListText(result.routes[0].routeText)
      setDocxImportNotice(result.hasWarnings
        ? `Read ${result.routes.length} route${result.routes.length === 1 ? '' : 's'} from AREA ROUTE only. Formatting was simplified; review the selected route.`
        : `Read ${result.routes.length} route${result.routes.length === 1 ? '' : 's'} from AREA ROUTE only. The document was processed on this device.`)
    } catch (importError) {
      setDocxRouteRows([])
      setSelectedDocxRouteId('')
      setRoadError(importError.message || 'The Word document could not be read. Paste the route text instead.')
    } finally {
      setDocxImporting(false)
    }
  }

  function chooseDocxRoute(routeId) {
    const route = docxRouteRows.find((candidate) => candidate.id === routeId)
    setSelectedDocxRouteId(routeId)
    if (route) setStreetListText(route.routeText)
    setRoadError('')
    setRoadStatus('')
  }

  function clearStreetRoute() {
    roadRequest.current?.abort()
    roadRequest.current = null
    setRoadLoading(false)
    roadAutoLoadAttempted.current = false
    setRoadNetwork([])
    setSelectedRoads([])
    setHighlightedRoads([])
    setCheckpoints([{ ...EMPTY_CHECKPOINT }])
    setRoadError('')
    setRoadStatus('')
  }

  function chooseStartingAddress(address) {
    clearStreetRoute()
    setSelectedAddress(address)
    setAddressCandidateId(address.id)
    setAddressError('')
    setAddressStatus('Starting area selected. Load mapped streets to snap the route to a nearby road.')
  }

  function clearStartingAddress() {
    addressRequest.current?.abort()
    addressRequest.current = null
    setAddressSearching(false)
    setStartAddress('')
    setSelectedAddress(null)
    setAddressResults([])
    setAddressCandidateId('')
    setAddressError('')
    setAddressStatus('Starting point cleared. The first listed street or map selection will define the route start.')
    clearSelectedRoads()
  }

  async function searchStartingAddress() {
    if (addressSearching) return
    const now = Date.now()
    if (now - lastAddressSearch.current < 1000) {
      setAddressError('Please wait a moment before searching again.')
      return
    }
    addressRequest.current?.abort()
    const controller = new AbortController()
    addressRequest.current = controller
    lastAddressSearch.current = now
    let timedOut = false
    const timeout = window.setTimeout(() => {
      timedOut = true
      controller.abort()
    }, 15000)
    setAddressSearching(true)
    setAddressError('')
    setAddressStatus('')
    setAddressResults([])
    setSelectedAddress(null)
    setAddressCandidateId('')
    try {
      const addresses = await searchOsmAddresses(startAddress, controller.signal)
      if (addressRequest.current !== controller) return
      setAddressResults(addresses)
      if (addresses.length === 1) {
        chooseStartingAddress(addresses[0])
      } else {
        setAddressStatus('Choose the matching starting area from the list.')
      }
    } catch (requestError) {
      if (addressRequest.current === controller) {
        setAddressError(requestError.name === 'AbortError' && timedOut
          ? 'Address search took too long. Try again or enter a nearby address.'
          : requestError.message || 'Address search failed. Try a nearby address instead.')
      }
    } finally {
      window.clearTimeout(timeout)
      if (addressRequest.current === controller) {
        addressRequest.current = null
        setAddressSearching(false)
      }
    }
  }

  function mapStreetList() {
    if (!roadNetwork.length) {
      setRoadError('Load mapped streets for this map area before mapping the list.')
      return
    }
    setRoadError('')
    setRoadStatus('')
    try {
      const streetNames = parseStreetList(streetListText)
      const route = mapOrderedStreetList(roadNetwork, streetNames, selectedAddress?.position || null)
      if (route.unmatched.length) {
        const preview = route.unmatched.slice(0, 5).join(', ')
        const remaining = route.unmatched.length > 5 ? ` and ${route.unmatched.length - 5} more` : ''
        setRoadError(`No mapped street was found for: ${preview}${remaining}. Check the names and starting point, then try again.`)
        return
      }
      if (route.outOfRange) {
        setRoadError('The selected starting point is more than 150 m from a truck-suitable mapped street. Choose a closer starting point or clear it before mapping the list.')
        return
      }
      if (route.routeLimit) {
        setRoadError(`The full mapped street needs more than ${MAX_ROUTE_STOPS} route stops. Split it into shorter routes to keep saving and map previews responsive.`)
        return
      }
      if (route.needsStart) {
        setRoadError('The first entry must match a mapped street when no starting point is selected. Check the name or select a starting point.')
        return
      }
      if (route.disconnected || !route.roads.length) {
        setRoadError('The listed streets could not be connected using the mapped roads. Check their order or load a different map area.')
        return
      }

      const mappedRoads = route.roads
      if (mappedRoads.length > MAX_ROUTE_ROADS) {
        setRoadError(`The mapped route exceeds the ${MAX_ROUTE_STOPS}-stop limit. Split it into shorter route sections.`)
        return
      }
      setSelectedRoads(mappedRoads)
      setHighlightedRoads([])
      setCheckpoints(routeCheckpointsFromRoads(mappedRoads, selectedAddress))
      setRoadStatus(
        `Mapped ${streetNames.length} listed street${streetNames.length === 1 ? '' : 's'}${selectedAddress ? ' from the selected starting point' : ' from the first entry (start)'} to the last entry (end), covering their full mapped road sections in a ${(route.totalDistanceMeters / 1000).toFixed(1)} km route. Review the map and reset if needed.` +
        (route.fallbacks?.length
          ? ` ${route.fallbacks.length} name${route.fallbacks.length === 1 ? '' : 's'} had no exact match; nearest mapped streets were used. Check these sections on the map.`
          : '') +
        (route.ambiguous.length
          ? ` ${route.ambiguous.length} name${route.ambiguous.length === 1 ? '' : 's'} matched multiple road sections; verify their locations.`
          : ''),
      )
    } catch (routeError) {
      setRoadError(routeError.message || 'The street list could not be mapped. Check the names and try again.')
    }
  }

  async function loadRoads() {
    if (!roadBounds.current) {
      setRoadError('The map area is not ready yet. Wait for the map, then try again.')
      return
    }
    roadRequest.current?.abort()
    const controller = new AbortController()
    roadRequest.current = controller
    let timedOut = false
    const timeout = window.setTimeout(() => {
      timedOut = true
      controller.abort()
    }, 30000)
    setRoadLoading(true)
    setRoadError('')
    setRoadStatus('')
    setRoadNetwork([])
    setSelectedRoads([])
    setHighlightedRoads([])
    if (!selectedRouteId) setCheckpoints([{ ...EMPTY_CHECKPOINT }])
    try {
      const roads = await loadOsmRoadNetwork(roadBounds.current, controller.signal)
      if (roadRequest.current !== controller) return
      setRoadNetwork(roads)
      const selectableCount = roads.filter((road) => road.selectable || road.routeSelectable).length
      const addressStart = selectedAddress && closestRoadStart(roads, selectedAddress.position)
      if (addressStart) {
        const next = [addressStart]
        setSelectedRoads(next)
        setHighlightedRoads([])
        setCheckpoints(routeCheckpointsFromRoads(next, selectedAddress))
        setRoadStatus(`Route starts on ${addressStart.name}, about ${Math.round(addressStart.distanceMeters)} m from the selected address. Click any named street to continue; the map will find a mapped connection.`)
      } else if (selectedAddress) {
        setRoadStatus('No truck-suitable mapped street was found within 150 m. Choose a street on the map or move the address closer to a road.')
      } else {
        setRoadStatus(selectableCount
          ? `${selectableCount} named mapped street sections are ready. Click a street to add it to the route.`
          : 'No named streets suitable for truck routes were found here. Move the map or enter stops manually.')
      }
    } catch (requestError) {
      if (roadRequest.current === controller) {
        setRoadError(requestError.name === 'AbortError' && timedOut
          ? 'Loading mapped streets took too long. Try again or enter stops manually.'
          : requestError.message || 'Mapped streets could not be loaded. Enter stops manually.')
      }
    } finally {
      window.clearTimeout(timeout)
      if (roadRequest.current === controller) {
        roadRequest.current = null
        setRoadLoading(false)
      }
    }
  }
  loadRoadsRef.current = loadRoads

  function chooseRoad(road, position = null) {
    const isHighlightedRoad = highlightedRoads.some((highlighted) =>
      (highlighted.sourceId || highlighted.id) === (road.sourceId || road.id))
    if (isHighlightedRoad) {
      setHighlightedRoads((current) => current.filter((highlighted) =>
        (highlighted.sourceId || highlighted.id) !== (road.sourceId || road.id)))
      setRoadError('')
      setRoadStatus(`${road.name || 'Unnamed mapped road'} segment unselected.`)
      return
    }

    const isSelectedRoad = selectedRoads.some((selected) =>
      (selected.sourceId || selected.id) === (road.sourceId || road.id))
    if (isSelectedRoad) {
      const result = removeRoadFromSelection(roadNetwork, selectedRoads, road)
      if (result.reason) {
        const messages = {
          NO_MAPPED_CONNECTION: 'That section cannot be removed because the remaining route has no mapped road connection.',
          ROUTE_LIMIT: `The rerouted path would exceed the ${MAX_ROUTE_STOPS}-stop limit.`,
        }
        setRoadError(messages[result.reason] || 'That path section could not be removed.')
        setRoadStatus('')
        return
      }
      setSelectedRoads(result.roads)
      setHighlightedRoads([])
      if (selectedRouteId) {
        const savedStops = routeFormFrom(routes.find((route) => route.id === selectedRouteId)).checkpoints
        const baseStops = checkpoints.slice(0, savedStops.length)
        const mappedStops = routeCheckpointsFromRoads(result.roads).slice(1)
        setCheckpoints([...baseStops, ...uniqueNewRouteStops(baseStops, mappedStops)])
      } else {
        setCheckpoints(routeCheckpointsFromRoads(result.roads, selectedAddress))
      }
      setRoadError('')
      setRoadStatus('Selected road section removed from the map path; connected sections were rerouted where possible.')
      return
    }

    const roadName = normalizeStreetName(road.name || '')
    if (roadName && selectedRouteId && checkpoints.some((stop) =>
      normalizeStreetName(stop.streetName || '') === roadName)) {
      setHighlightedRoads(connectedRoadSegmentsByName(roadNetwork, road))
      setRoadError('')
      setRoadStatus(`Connected ${road.name} road sections highlighted; click an individual section to remove its highlight.`)
      return
    }

    if (selectedRoads.length >= MAX_ROUTE_ROADS) {
      setRoadError(`This route has reached the ${MAX_ROUTE_STOPS}-stop limit. Reset the route to start a shorter route.`)
      return
    }
    const lastCheckpoint = checkpoints.at(-1)
    const existingEndPosition = lastCheckpoint &&
      lastCheckpoint.latitude !== '' &&
      lastCheckpoint.longitude !== '' &&
      lastCheckpoint.latitude != null &&
      lastCheckpoint.longitude != null
      ? [Number(lastCheckpoint.latitude), Number(lastCheckpoint.longitude)]
      : null
    const canExtendExistingRoute = Boolean(
      selectedRouteId &&
      !selectedAddress &&
      !selectedRoads.length &&
      existingEndPosition?.every(Number.isFinite),
    )
    const result = connectRoadSelection(
      roadNetwork,
      selectedRoads,
      road,
      selectedAddress?.position || (canExtendExistingRoute ? existingEndPosition : null),
      position,
      canExtendExistingRoute,
    )
    if (result.reason) {
      const messages = {
        ROAD_UNAVAILABLE: 'That street is not available for truck routes.',
        NO_START_ROAD: 'No suitable mapped street was found close enough to the selected address. Choose a closer address or clear the starting point.',
        NO_MAPPED_CONNECTION: 'No mapped road path reaches that street from the current route end. Move the map and reload streets, or choose another street.',
        ROUTE_LIMIT: 'Adding that street would exceed the route stop limit. Reset the route to start a shorter route.',
      }
      setRoadError(messages[result.reason] || 'That street could not be added to this route.')
      setRoadStatus('')
      return
    }
    const addedRoads = result.roads.slice(selectedRoads.length)
    const hasExistingAnchor = selectedRoads.length > 0 || Boolean(selectedAddress) || canExtendExistingRoute
    const rawAddedCheckpoints = selectedRouteId
      ? routeCheckpointsFromRoads(addedRoads).slice(hasExistingAnchor ? 1 : 0)
      : []
    const addedCheckpoints = uniqueNewRouteStops(checkpoints, rawAddedCheckpoints)
    if (selectedRouteId && checkpoints.length + addedCheckpoints.length > MAX_ROUTE_STOPS) {
      setRoadError(`Adding that street would exceed the ${MAX_ROUTE_STOPS}-stop limit. Remove a stop before continuing.`)
      setRoadStatus('')
      return
    }
    setSelectedRoads(result.roads)
    setHighlightedRoads([])
    if (selectedRouteId) {
      setCheckpoints((current) => [...current, ...addedCheckpoints])
    } else {
      setCheckpoints(routeCheckpointsFromRoads(result.roads, selectedAddress))
    }
    if (road.name) {
      setStreetListText((current) => current ? `${current}\n${road.name}` : road.name)
    }
    setRoadError('')
    setRoadStatus(road.name
      ? selectedRouteId
        ? `${road.name} was added to the existing route.`
        : `${road.name} was added to the street list.`
      : 'Unnamed mapped road added to the map path; it will not appear in route details.')
  }

  function clearSelectedRoads() {
    setSelectedRoads([])
    setHighlightedRoads([])
    setCheckpoints(selectedRouteId
      ? routeFormFrom(routes.find((route) => route.id === selectedRouteId)).checkpoints
      : [{ ...EMPTY_CHECKPOINT }])
    setRoadError('')
    setRoadStatus('')
  }

  function resetRouteSelection() {
    clearSelectedRoads()
    setRoadStatus(selectedAddress
      ? 'Route reset. The selected address is still the starting point. Click any suitable street to map a new route.'
      : 'Route reset. Click any suitable street on the map to start a new route.')
  }

  function openRouteHistory(truck) {
    setRouteHistory([])
    setRouteHistoryError('')
    setRouteHistoryLoading(true)
    setRouteHistoryTruck(truck)
  }

  const selectedTruck = trucks.find((truck) => truck.id === selectedTruckId)
  const visibleTrucks = trucks
  const visibleTickets = tickets
  const activeTickets = visibleTickets.filter((ticket) => ticket.status === 'ACTIVE')
  const completedTickets = visibleTickets.filter((ticket) => ticket.status === 'COMPLETED')
  const assignableTrucks = visibleTrucks.filter((truck) =>
    ['IDLE', 'ROUTE_COMPLETED'].includes(truck.status) &&
    !activeTickets.some((ticket) => ticket.truckId === truck.id),
  )
  const managedTruck = visibleTrucks.find((truck) => truck.id === managedTruckId)
  const managedTicket = managedTruck && activeTickets.find((ticket) => ticket.truckId === managedTruck.id)
  const managedStops = managedTicket?.route?.checkpoints || []
  const managedLastCheckpoint = [...(managedTicket?.checkpoints || [])]
    .reverse()
    .find((checkpoint) => managedStops.some((stop) => stop.id === checkpoint.routeCheckpointId))
  const managedStopId = managedTicket
    ? positionSelection[managedTicket.id] || managedLastCheckpoint?.routeCheckpointId || managedStops[0]?.id || ''
    : ''
  const selectedDispatchTruck = visibleTrucks.find((truck) => truck.id === tripTruckId)
  const selectedDispatchRoute = routes.find((route) => route.id === tripRouteId)
  const selectedDispatchGuide = guides.find((guide) => guide.id === tripGuideId)
  const suggestedRoads = connectedRoadOptions(roadNetwork, selectedRoads)
  const existingRouteStops = selectedRouteId
    ? checkpoints.flatMap((stop, index) => {
        if (stop.latitude === '' || stop.longitude === '' || stop.latitude == null || stop.longitude == null) return []
        return [{
          id: `${selectedRouteId}-${index}`,
          name: stop.streetName || `Stop ${index + 1}`,
          position: [Number(stop.latitude), Number(stop.longitude)],
          state: 'pending',
        }]
      })
    : []
  const editingRouteMap = selectedRouteId
    ? [{ id: selectedRouteId, stops: existingRouteStops }]
    : []

  const fleetColumns = [
    { id: 'truckId', name: 'Truck', minWidth: '145px', sortable: true, selector: (truck) => truck.truckId, cell: (truck) => <>{truck.truckId}<small>{truck.plateNumber}</small></> },
    { id: 'status', name: 'Status', minWidth: '140px', sortable: true, selector: (truck) => truck.status, cell: (truck) => truck.status.replaceAll('_', ' ') },
    { id: 'route', name: 'Assigned route', minWidth: '180px', sortable: true, selector: (truck) => visibleTickets.find((ticket) => ticket.truckId === truck.id)?.route?.name || '', cell: (truck) => {
      const activeTicket = activeTickets.find((ticket) => ticket.truckId === truck.id)
      const latestTicket = visibleTickets.find((ticket) => ticket.truckId === truck.id)
      const route = activeTicket?.route || (latestTicket?.status === 'CANCELLED' ? null : latestTicket?.route)
      return <>{route?.name || '—'}{activeTicket && <small>{activeTicket.tripNo}</small>}</>
    } },
    { id: 'position', name: 'Current stop', minWidth: '200px', sortable: true, selector: (truck) => truck.currentStreet || '', cell: (truck) => truck.currentStreet || '—' },
    { id: 'actions', name: 'Action', width: '220px', cell: (truck) => {
      const activeTicket = activeTickets.find((ticket) => ticket.truckId === truck.id)
      return <div className="admin-actions admin-fleet-row-actions">
        <button type="button" className="admin-button admin-button--small" onClick={() => { setManagedTruckId(truck.id); setStatusSelection((current) => ({ ...current, [truck.id]: truck.status })) }}>Manage</button>
        <button type="button" className="admin-button admin-button--small" onClick={() => openRouteHistory(truck)}>Route history</button>
        {activeTicket && <button type="button" className="admin-button admin-button--small admin-button--danger" disabled={saving} onClick={() => removeTripRoute(activeTicket)}>Remove from route</button>}
      </div>
    }, ignoreRowClick: true },
  ]

  return (
    <section className="admin-stack admin-fleet-management" aria-labelledby="fleet-management-title">
      <div className="admin-dashboard-panel">
        <div className="admin-panel-heading">
          <h3 id="fleet-management-title">Fleet operations</h3>
          {loading && <span role="status">Loading fleet…</span>}
        </div>
        {error && <p className="admin-message admin-message--error" role="alert">{error}</p>}
        {notice && <p className="admin-message" role="status">{notice}</p>}
        <div className="admin-fleet-tabs" role="tablist" aria-label="Fleet sections">
          <button type="button" role="tab" aria-selected={activeTab === 'assign'} onClick={() => setActiveTab('assign')}>Route assignments</button>
          <button type="button" role="tab" aria-selected={activeTab === 'config'} onClick={() => setActiveTab('config')}>Fleet configuration</button>
        </div>

        {activeTab === 'assign' ? (
          <div className="admin-stack" role="tabpanel">
            <div className="admin-fleet-summary">
              <article><span>Active routes</span><strong>{activeTickets.length}</strong></article>
              <article><span>Idle trucks</span><strong>{visibleTrucks.filter((truck) => truck.status === 'IDLE').length}</strong></article>
              <article><span>Routes completed</span><strong>{completedTickets.length}</strong></article>
            </div>
            <section className="admin-form admin-form--wide admin-route-dispatch" aria-labelledby="route-dispatch-title">
              <div className="admin-route-dispatch__heading">
                <div>
                  <h4 id="route-dispatch-title">Route dispatch</h4>
                  <small>Assign an active route to an available truck.</small>
                </div>
                <button
                  type="button"
                  className="admin-button"
                  aria-expanded={routeDispatchOpen}
                  aria-controls="route-dispatch-form"
                  onClick={() => setRouteDispatchOpen((open) => !open)}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    {routeDispatchOpen ? <path d="M5 12h14" /> : <path d="M12 5v14M5 12h14" />}
                  </svg>
                  {routeDispatchOpen ? 'Close assignment' : 'Assign active route'}
                </button>
              </div>
              <form id="route-dispatch-form" className="admin-route-dispatch__form" hidden={!routeDispatchOpen} onSubmit={startTrip}>
                  <div className="admin-junkshop-grid">
                    <label>Idle or route-completed truck
                      <select value={tripTruckId} onChange={(event) => setTripTruckId(event.target.value)} required>
                        <option value="">Select an available truck</option>
                        {assignableTrucks.map((truck) => <option key={truck.id} value={truck.id}>{truck.truckId} · {truck.plateNumber} · {truck.status.replaceAll('_', ' ').toLowerCase()}</option>)}
                      </select>
                    </label>
                    <label>Active route
                      <select value={tripRouteId} onChange={(event) => setTripRouteId(event.target.value)} required>
                        <option value="">Select a route</option>
                        {routes.filter((route) => route.isActive).map((route) => <option key={route.id} value={route.id}>{route.name}</option>)}
                      </select>
                    </label>
                  </div>
                  <div className="admin-junkshop-grid">
                    <label>Guide assigned to this truck (optional)
                      <select value={tripGuideId} onChange={(event) => setTripGuideId(event.target.value)}>
                        <option value="">No Guide · use estimated arrival</option>
                        {guides.map((guide) => <option key={guide.id} value={guide.id}>{guide.fullName}</option>)}
                      </select>
                    </label>
                    <label>Estimated route arrival{tripGuideId ? ' (optional)' : ''}
                      <input
                        type="datetime-local"
                        value={tripEstimatedArrival}
                        onChange={(event) => setTripEstimatedArrival(event.target.value)}
                        required={!tripGuideId}
                      />
                    </label>
                  </div>
                  <p className="admin-panel-note">
                    {tripGuideId
                      ? 'The Guide’s phone can share GPS only after this dispatch is confirmed and the Guide starts tracking.'
                      : 'No Guide is assigned. Enter an estimated arrival time to show residents the planned schedule.'}
                  </p>
                  <p className="admin-panel-note">Unloading trucks must be marked idle before they can be assigned another route.</p>
                  <button className="admin-button" disabled={saving || !tripTruckId || !tripRouteId || (!tripGuideId && !tripEstimatedArrival)}>
                    Review and confirm dispatch
                  </button>
              </form>
            </section>

            <section className="admin-form admin-form--wide" aria-labelledby="active-routes-title">
              <div className="admin-panel-heading admin-fleet-table-heading">
                <div><h4 id="active-routes-title">Active routes and manual stop updates</h4><small>All trucks are listed; sort by column or open Manage to update status or position.</small></div>
              </div>
              <AdminDataTable columns={fleetColumns} data={visibleTrucks} emptyTitle="No trucks registered" emptyDetail="Registered trucks will appear here." defaultSortFieldId="truckId" />
            </section>

            <section className="admin-form admin-form--wide" aria-labelledby="completed-routes-title">
              <h4 id="completed-routes-title">Completed routes and landfill unloading</h4>
              {visibleTrucks.filter((truck) => ['ROUTE_COMPLETED', 'UNLOADING_LANDFILL'].includes(truck.status)).map((truck) => (
                <article className="admin-active-route" key={truck.id}>
                  <div className="admin-panel-heading">
                    <div><h5>{truck.truckId} · {truck.plateNumber}</h5><small>{truck.currentStreet || 'Route completed'}</small></div>
                    <span className="admin-status-badge admin-status-badge--assigned">{truck.status.replaceAll('_', ' ')}</span>
                  </div>
                  <div className="admin-active-route__controls">
                    <p className="admin-panel-note">{truck.status === 'UNLOADING_LANDFILL' ? 'Truck is unloading at the landfill.' : 'Route is complete. Mark unloading if the truck must empty a full load.'}</p>
                    {truck.status === 'ROUTE_COMPLETED'
                      ? <button type="button" className="admin-button" disabled={saving} onClick={() => updateTruckStatus(truck.id, 'UNLOADING_LANDFILL')}>Mark unloading at landfill</button>
                      : <button type="button" className="admin-button" disabled={saving} onClick={() => updateTruckStatus(truck.id, 'IDLE')}>Finish unloading · set idle</button>}
                  </div>
                </article>
              ))}
              {!visibleTrucks.some((truck) => ['ROUTE_COMPLETED', 'UNLOADING_LANDFILL'].includes(truck.status)) && <p className="admin-panel-empty">No trucks are waiting for route completion or landfill unloading.</p>}
            </section>
          </div>
        ) : (
          <div className="admin-stack" role="tabpanel">
            <div className="admin-fleet-tabs admin-fleet-tabs--nested" role="tablist" aria-label="Fleet configuration options">
              <button type="button" role="tab" aria-selected={configurationTab === 'trucks'} onClick={() => setConfigurationTab('trucks')}>Register trucks</button>
              <button type="button" role="tab" aria-selected={configurationTab === 'routes'} onClick={() => setConfigurationTab('routes')}>Create routes</button>
            </div>
            {configurationTab === 'trucks' ? (
              <form className="admin-form admin-form--wide" onSubmit={submitTruck}>
                <h4>{selectedTruckId ? 'Update truck' : 'Register truck'}</h4>
                <label>Existing truck
                  <select value={selectedTruckId} onChange={(event) => selectTruck(event.target.value)}>
                    <option value="">Register a new truck</option>
                    {trucks.map((truck) => <option key={truck.id} value={truck.id}>{truck.truckId} · {truck.plateNumber}</option>)}
                  </select>
                </label>
                <div className="admin-junkshop-grid">
                  <label>Truck ID<input name="truckId" value={truckForm.truckId} onChange={(event) => setTruckForm({ ...truckForm, truckId: event.target.value })} required minLength="2" maxLength="32" /></label>
                  <label>Plate number<input name="plateNumber" value={truckForm.plateNumber} onChange={(event) => setTruckForm({ ...truckForm, plateNumber: event.target.value })} required minLength="2" maxLength="20" /></label>
                  <label>Vehicle type<input name="vehicleType" value={truckForm.vehicleType} onChange={(event) => setTruckForm({ ...truckForm, vehicleType: event.target.value })} required minLength="2" maxLength="80" /></label>
                  <label>Capacity (kg)<input name="capacityKg" type="number" min="0.01" max="100000" step="0.01" value={truckForm.capacityKg} onChange={(event) => setTruckForm({ ...truckForm, capacityKg: event.target.value })} /></label>
                  <label>Driver name<input name="driverName" value={truckForm.driverName} onChange={(event) => setTruckForm({ ...truckForm, driverName: event.target.value })} maxLength="120" /></label>
                  <label>Crew<input name="crew" value={truckForm.crew} onChange={(event) => setTruckForm({ ...truckForm, crew: event.target.value })} maxLength="500" /></label>
                  <label>Assigned admin
                    <select name="adminId" value={truckForm.adminId} onChange={(event) => setTruckForm({ ...truckForm, adminId: event.target.value })}>
                      <option value="">Unassigned</option>
                      {selectedTruck?.adminId && !admins.some((admin) => admin.id === selectedTruck.adminId) && (
                        <option value={selectedTruck.adminId} disabled>{selectedTruck.admin?.fullName || 'Inactive admin'} · currently assigned</option>
                      )}
                      {admins.map((admin) => <option key={admin.id} value={admin.id}>{admin.fullName}</option>)}
                    </select>
                  </label>
                  {selectedTruckId && (
                    <label>Status
                      <select name="status" value={truckForm.status} onChange={(event) => setTruckForm({ ...truckForm, status: event.target.value })}>
                        {['IDLE', 'ACTIVE', 'MAINTENANCE', 'ROUTE_COMPLETED', 'UNLOADING_LANDFILL'].map((status) => <option key={status} value={status}>{status.replaceAll('_', ' ')}</option>)}
                      </select>
                    </label>
                  )}
                </div>
                <div className="admin-actions">
                  <button className="admin-button" disabled={saving}>{saving ? 'Saving…' : selectedTruckId ? 'Save truck changes' : 'Register truck'}</button>
                  {selectedTruckId && <button type="button" className="admin-button admin-button--quiet" onClick={() => selectTruck('')}>Cancel edit</button>}
                </div>
              </form>
            ) : (
              <form className="admin-form admin-form--wide" onSubmit={submitRoute}>
                <h4>{selectedRouteId ? 'Update collection route' : 'Create collection route'}</h4>
                <label>Existing route
                  <select value={selectedRouteId} onChange={(event) => selectRoute(event.target.value)}>
                    <option value="">Create a new route</option>
                    {routes.map((route) => <option key={route.id} value={route.id}>{route.name}{route.isActive ? '' : ' · inactive'}</option>)}
                  </select>
                </label>
                <label>Route name<input name="name" value={routeForm.name} onChange={(event) => setRouteForm({ ...routeForm, name: event.target.value })} required minLength="2" maxLength="120" /></label>
                <label>Description<input name="description" value={routeForm.description} onChange={(event) => setRouteForm({ ...routeForm, description: event.target.value })} maxLength="500" /></label>
                <label className="admin-checkbox-label"><input name="isActive" type="checkbox" checked={routeForm.isActive} onChange={(event) => setRouteForm({ ...routeForm, isActive: event.target.checked })} /> Active route</label>
                <section className="admin-route-builder" aria-labelledby="route-builder-title">
                    <div className="admin-route-builder__heading">
                      <div>
                        <h5 id="route-builder-title">Build route from mapped streets</h5>
                        <p>Streets load automatically. Choose an optional starting address, then click named streets to cover their mapped length. Connections are added along the mapped road network.</p>
                      </div>
                      <button
                        type="button"
                        className="admin-button admin-button--quiet"
                        onClick={() => {
                          const useStreetMap = !guidedRouteBuilding
                          setGuidedRouteBuilding(useStreetMap)
                          if (useStreetMap && selectedRoads.length) {
                            setCheckpoints(routeCheckpointsFromRoads(selectedRoads, selectedAddress))
                          }
                        }}
                      >
                        {guidedRouteBuilding ? 'Cancel map builder' : 'Build with mapped streets'}
                      </button>
                    </div>
                    {guidedRouteBuilding && (
                      <div className="admin-route-builder__content">
                        <div className="admin-route-builder__map">
                          <RouteMap
                            routes={editingRouteMap}
                            roadSegments={roadNetwork}
                            selectedRoadSegments={[...selectedRoads, ...highlightedRoads]}
                            suggestedRoadIds={suggestedRoads.map((road) => road.id)}
                            startPosition={selectedAddress?.position || selectedRoads[0]?.coordinates[0] || existingRouteStops[0]?.position || null}
                            startLabel={selectedAddress ? 'Selected starting point' : selectedRoads.length ? 'Route starts here' : selectedRouteId ? 'Current route start' : 'Starting area'}
                            endPosition={selectedRoads.length
                              ? selectedRoads[selectedRoads.length - 1].coordinates.at(-1)
                              : existingRouteStops.at(-1)?.position || null}
                            focusPositions={[selectedAddress?.position].filter(Boolean)}
                            fitRouteOnChange={false}
                            fitRouteKey={selectedRouteId}
                            onRoadSelect={chooseRoad}
                            onBoundsChange={updateRoadBounds}
                            mapClassName="route-map--route-builder"
                          />
                        </div>
                        <div className="admin-route-builder__controls">
                          <RouteAddressControl
                            id="route-start-address"
                            label="Optional starting address or landmark"
                            value={startAddress}
                            onChange={setStartAddress}
                            onSearch={searchStartingAddress}
                            searching={addressSearching}
                            results={addressResults}
                            candidateId={addressCandidateId}
                            onSelect={chooseStartingAddress}
                            selectedAddress={selectedAddress}
                            onClear={clearStartingAddress}
                            error={addressError}
                            status={addressStatus}
                            helpText="A selected starting point is kept when mapping a street list. Without one, the first listed street or map selection sets the route start."
                          />
                          <details className="admin-route-builder__import">
                            <summary>Import or paste a street list (optional)</summary>
                            <div className="admin-route-builder__street-list">
                              <label htmlFor="route-docx-upload">Import route sheet (.docx)</label>
                              <input
                                id="route-docx-upload"
                                type="file"
                                accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                                disabled={docxImporting}
                                onChange={(event) => {
                                  const file = event.currentTarget.files?.[0]
                                  event.currentTarget.value = ''
                                  if (file) importRouteDocument(file)
                                }}
                              />
                              <small>Only the AREA ROUTE column is read. The document is processed on this device; other columns are ignored.</small>
                              {docxRouteRows.length > 0 && (
                                <label htmlFor="route-docx-row">Choose a route from the document
                                  <select
                                    id="route-docx-row"
                                    value={selectedDocxRouteId}
                                    onChange={(event) => chooseDocxRoute(event.target.value)}
                                  >
                                    {docxRouteRows.map((route) => (
                                      <option key={route.id} value={route.id}>{route.label}</option>
                                    ))}
                                  </select>
                                </label>
                              )}
                              {docxImporting && <p className="admin-panel-note" role="status">Reading the route sheet on this device…</p>}
                              {docxImportNotice && <p className="admin-panel-note" role="status">{docxImportNotice}</p>}
                              <label htmlFor="route-street-list">Ordered streets · separate names with commas or new lines</label>
                              <textarea
                                id="route-street-list"
                                rows="5"
                                maxLength="20000"
                                value={streetListText}
                                onChange={(event) => setStreetListText(event.target.value)}
                                placeholder={'Example: Road 9, Mascardo Street, Villamor Street'}
                              />
                              <small>A selected starting point stays as the route start; otherwise the first street starts it. The last street is always the route end. Each entry covers its full mapped OSM way, with connector roads between entries. Later names can be abbreviated and are matched near the starting point or previous street; any nearby fallback is flagged for review.</small>
                              <button
                                type="button"
                                className="admin-button"
                                onClick={mapStreetList}
                                disabled={roadLoading || docxImporting || !streetListText.trim()}
                              >
                                Map street list
                              </button>
                            </div>
                          </details>
                          <p className="admin-route-builder__instructions">
                            {selectedRouteId
                              ? 'Click a named street to extend the existing route. Its saved stops stay in place, and the new street is appended after the current end.'
                              : 'Choose an optional starting address, then click named streets on the map to build the route. Use Reset route to clear your map selections.'}
                          </p>
                          <div className="admin-route-builder__legend" aria-label="Map colors">
                            <span><i className="admin-route-builder__swatch admin-route-builder__swatch--selected" />Selected</span>
                            <span><i className="admin-route-builder__swatch admin-route-builder__swatch--suggested" />Connected</span>
                            <span><i className="admin-route-builder__swatch admin-route-builder__swatch--road" />Mapped street</span>
                            <span><i className="admin-route-builder__swatch admin-route-builder__swatch--start" />Start</span>
                            <span><i className="admin-route-builder__swatch admin-route-builder__swatch--end" />End</span>
                          </div>
                          <div className="admin-actions">
                            <button type="button" className="admin-button admin-button--quiet" onClick={loadRoads} disabled={roadLoading || !roadMapReady}>
                              {roadLoading ? 'Loading mapped streets…' : roadNetwork.length ? 'Reload mapped streets' : 'Load mapped streets'}
                            </button>
                            {selectedRoads.length > 0 && (
                              <button type="button" className="admin-button admin-button--quiet" onClick={resetRouteSelection}>
                                Reset route
                              </button>
                            )}
                          </div>
                          {roadError && <p className="admin-message admin-message--error" role="alert">{roadError}</p>}
                          {roadStatus && <p className="admin-panel-note" role="status">{roadStatus}</p>}
                          {selectedRoads.length > 0 && (
                            <p className="admin-panel-note" role="status">
                              {selectedRoads.length} mapped road section{selectedRoads.length === 1 ? '' : 's'} in this route. Click a named or unnamed road to continue, or click a selected section to remove it.
                            </p>
                          )}
                          {selectedRouteId === '' && selectedRoads.length > 0 && !checkpoints.some((stop) => stop.streetName.trim()) && (
                            <p className="admin-panel-note">Unnamed roads can connect the map path, but add at least one named street before saving this route.</p>
                          )}
                          {selectedRoads.length >= MAX_ROUTE_ROADS && <p className="admin-panel-note">This route has reached the {MAX_ROUTE_STOPS}-stop limit. Reset the route to start a shorter route.</p>}
                        </div>
                      </div>
                    )}
                </section>
                {!guidedRouteBuilding && <fieldset className="admin-fleet-checkpoints">
                  <legend>Stops in route order</legend>
                  {checkpoints.map((stop, index) => (
                    <div className="admin-fleet-checkpoint" key={index}>
                      <label>Stop {index + 1}<input value={stop.streetName} onChange={(event) => updateCheckpoint(index, 'streetName', event.target.value)} maxLength="160" placeholder="Street or landmark" /></label>
                      <label>Latitude<input type="number" min="-90" max="90" step="0.000001" value={stop.latitude} onChange={(event) => updateCheckpoint(index, 'latitude', event.target.value)} /></label>
                      <label>Longitude<input type="number" min="-180" max="180" step="0.000001" value={stop.longitude} onChange={(event) => updateCheckpoint(index, 'longitude', event.target.value)} /></label>
                      {checkpoints.length > 1 && <button type="button" className="admin-button admin-button--small admin-button--danger" onClick={() => setCheckpoints((current) => current.filter((_, stopIndex) => stopIndex !== index))}>Remove stop</button>}
                    </div>
                  ))}
                  <button type="button" className="admin-button admin-button--small" disabled={checkpoints.length >= MAX_ROUTE_STOPS} onClick={() => setCheckpoints((current) => [...current, { ...EMPTY_CHECKPOINT }])}>Add route stop</button>
                  <small>Stops are managed in route order. Coordinates are optional and used only when a public map is available.</small>
                </fieldset>}
                <div className="admin-actions">
                  <button className="admin-button" disabled={saving || (!selectedRouteId && guidedRouteBuilding && (!selectedRoads.length || !checkpoints.some((stop) => stop.streetName.trim())))}>{saving ? 'Saving…' : selectedRouteId ? 'Save route changes' : 'Create route'}</button>
                  {selectedRouteId && <button type="button" className="admin-button admin-button--quiet" onClick={() => selectRoute('')}>New route</button>}
                  {selectedRouteId && (
                    <button
                      type="button"
                      className="admin-button admin-button--danger"
                      disabled={saving}
                      onClick={() => {
                        setRouteDeleteError('')
                        setPendingRouteDelete(routes.find((route) => route.id === selectedRouteId))
                      }}
                    >
                      Delete route
                    </button>
                  )}
                </div>
              </form>
            )}
          </div>
        )}
      </div>
      {managedTruck && (
        <ModalDialog
          titleId="fleet-truck-manage-title"
          onClose={() => setManagedTruckId('')}
          className="app-modal--fleet-management"
        >
          <div className="admin-truck-manage-dialog">
            <div>
              <p className="admin-truck-manage-dialog__eyebrow">Truck management</p>
              <h2 id="fleet-truck-manage-title">{managedTruck.truckId}</h2>
              <p>{managedTruck.plateNumber} · {managedTruck.vehicleType}</p>
            </div>
            <div className="admin-truck-manage__status">
              <label>Truck status
                <select
                  value={statusSelection[managedTruck.id] || managedTruck.status}
                  disabled={saving}
                  onChange={(event) => setStatusSelection((current) => ({ ...current, [managedTruck.id]: event.target.value }))}
                >
                  {['ACTIVE', 'IDLE', 'MAINTENANCE', 'ROUTE_COMPLETED', 'UNLOADING_LANDFILL'].map((status) => (
                    <option key={status} value={status}>{status.replaceAll('_', ' ')}</option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                className="admin-button"
                disabled={saving || (statusSelection[managedTruck.id] || managedTruck.status) === managedTruck.status}
                onClick={() => updateTruckStatus(managedTruck.id, statusSelection[managedTruck.id] || managedTruck.status)}
              >
                {saving ? 'Saving…' : 'Save truck status'}
              </button>
            </div>
            {managedTicket && (
              <div className="admin-truck-manage__position">
                <label>Current position · {managedTicket.route?.name || 'Assigned route'}
                  <select
                    value={managedStopId}
                    onChange={(event) => setPositionSelection((current) => ({ ...current, [managedTicket.id]: event.target.value }))}
                    disabled={!managedStops.length || saving}
                  >
                    {!managedStops.length && <option value="">No stops on this route</option>}
                    {managedStops.map((stop) => <option key={stop.id} value={stop.id}>{stop.sequence}. {stop.streetName}</option>)}
                  </select>
                </label>
                <button type="button" className="admin-button" disabled={!managedStopId || saving} onClick={() => setTripPosition(managedTicket, managedStopId)}>
                  {saving ? 'Saving…' : 'Set truck position'}
                </button>
              </div>
            )}
            {managedTicket && <p className="admin-panel-note">Any admin can set this truck’s current stop. Only the assigned admin can record QR check-ins.</p>}
            {managedTicket && (
              <div className="admin-truck-manage__position">
                <label>Change route
                  <select
                    value={routeChangeSelection[managedTicket.id] || ''}
                    disabled={saving}
                    onChange={(event) => setRouteChangeSelection((current) => ({
                      ...current,
                      [managedTicket.id]: event.target.value,
                    }))}
                  >
                    <option value="">Choose a different active route</option>
                    {routes.filter((route) => route.isActive && route.id !== managedTicket.routeId)
                      .map((route) => <option key={route.id} value={route.id}>{route.name}</option>)}
                  </select>
                </label>
                <button
                  type="button"
                  className="admin-button"
                  disabled={saving || !routeChangeSelection[managedTicket.id]}
                  onClick={() => changeTripRoute(managedTicket, routeChangeSelection[managedTicket.id])}
                >
                  {saving ? 'Saving…' : 'Change route'}
                </button>
                <button
                  type="button"
                  className="admin-button admin-button--danger"
                  disabled={saving}
                  onClick={() => removeTripRoute(managedTicket)}
                >
                  Remove truck from route
                </button>
                <small>Changing routes starts a fresh trip. Removing a truck sets it to Idle; both actions preserve the old trip as cancelled.</small>
              </div>
            )}
          </div>
        </ModalDialog>
      )}
      {pendingDispatch && selectedDispatchTruck && selectedDispatchRoute && (
        <ModalDialog
          titleId="fleet-dispatch-confirm-title"
          onClose={() => !saving && setPendingDispatch(false)}
          className="app-modal--fleet-management"
        >
          <div className="admin-truck-manage-dialog admin-route-confirm-dialog">
            <div>
              <p className="admin-truck-manage-dialog__eyebrow">Admin dispatch confirmation</p>
              <h2 id="fleet-dispatch-confirm-title">Confirm truck and route</h2>
              <dl className="admin-request-summary">
                <div><dt>Truck</dt><dd>{selectedDispatchTruck.truckId} · {selectedDispatchTruck.plateNumber}</dd></div>
                <div><dt>Vehicle</dt><dd>{selectedDispatchTruck.vehicleType}</dd></div>
                <div><dt>Driver and crew</dt><dd>{[selectedDispatchTruck.driverName, selectedDispatchTruck.crew].filter(Boolean).join(' · ') || 'Not recorded'}</dd></div>
                <div><dt>Route</dt><dd>{selectedDispatchRoute.name}{selectedDispatchRoute.description ? ` · ${selectedDispatchRoute.description}` : ''}</dd></div>
                <div><dt>Stops</dt><dd>{selectedDispatchRoute.checkpoints?.length
                  ? selectedDispatchRoute.checkpoints.map((stop) => stop.streetName).join(' → ')
                  : 'No route stops configured'}</dd></div>
                <div><dt>Guide</dt><dd>{selectedDispatchGuide?.fullName || 'Not assigned'}</dd></div>
                <div><dt>Estimated arrival</dt><dd>{tripEstimatedArrival
                  ? new Date(tripEstimatedArrival).toLocaleString()
                  : 'Live GPS tracking when the Guide starts it'}</dd></div>
              </dl>
              {error && <p className="admin-message admin-message--error" role="alert">{error}</p>}
              <p>Confirming starts the trip. The Guide’s phone cannot send locations before this active trip exists.</p>
            </div>
            <div className="admin-actions admin-route-confirm-dialog__actions">
              <button type="button" className="admin-button admin-button--quiet" disabled={saving} onClick={() => setPendingDispatch(false)}>Back to dispatch form</button>
              <button type="button" className="admin-button" disabled={saving} onClick={confirmDispatch}>
                {saving ? 'Starting route…' : 'Confirm and start route'}
              </button>
            </div>
          </div>
        </ModalDialog>
      )}
      {pendingTripAction && (
        <ModalDialog
          titleId="fleet-route-confirm-title"
          onClose={() => !saving && setPendingTripAction(null)}
          className="app-modal--fleet-management"
        >
          <div className="admin-truck-manage-dialog admin-route-confirm-dialog">
            <div>
              <p className="admin-truck-manage-dialog__eyebrow">Confirm fleet change</p>
              <h2 id="fleet-route-confirm-title">
                {pendingTripAction.type === 'change' ? 'Change truck route?' : 'Remove truck from route?'}
              </h2>
              <p>
                {pendingTripAction.type === 'change'
                  ? `Truck ${pendingTripAction.ticket.truck.truckId} will start a new trip on ${routes.find((route) => route.id === pendingTripAction.routeId)?.name || 'the selected route'}. Its current trip will remain in history as cancelled.`
                  : `Truck ${pendingTripAction.ticket.truck.truckId} will be set to Idle. Its current trip will remain in history as cancelled.`}
              </p>
            </div>
            <div className="admin-actions admin-route-confirm-dialog__actions">
              <button type="button" className="admin-button admin-button--quiet" disabled={saving} onClick={() => setPendingTripAction(null)}>Keep current route</button>
              <button type="button" className="admin-button admin-button--danger" disabled={saving} onClick={confirmTripAction}>
                {saving ? 'Applying…' : pendingTripAction.type === 'change' ? 'Confirm route change' : 'Confirm removal'}
              </button>
            </div>
          </div>
        </ModalDialog>
      )}
      {pendingRouteDelete && (
        <ModalDialog
          titleId="fleet-route-delete-title"
          onClose={() => !saving && setPendingRouteDelete(null)}
          className="app-modal--fleet-management"
        >
          <div className="admin-truck-manage-dialog admin-route-confirm-dialog">
            <div>
              <p className="admin-truck-manage-dialog__eyebrow">Confirm route deletion</p>
              <h2 id="fleet-route-delete-title">Delete “{pendingRouteDelete.name}”?</h2>
              <p>
                This permanently deletes the route and its checkpoints. Historical trip records remain, but will no longer be linked to this route. Routes assigned to an active trip cannot be deleted.
              </p>
              {routeDeleteError && <p className="admin-message admin-message--error" role="alert">{routeDeleteError}</p>}
            </div>
            <div className="admin-actions admin-route-confirm-dialog__actions">
              <button type="button" className="admin-button admin-button--quiet" disabled={saving} onClick={() => setPendingRouteDelete(null)}>Cancel</button>
              <button type="button" className="admin-button admin-button--danger" disabled={saving} onClick={confirmRouteDelete}>
                {saving ? 'Deleting…' : 'Delete route'}
              </button>
            </div>
          </div>
        </ModalDialog>
      )}
      {routeHistoryTruck && (
        <ModalDialog
          titleId="fleet-route-history-title"
          onClose={() => setRouteHistoryTruck(null)}
          className="app-modal--fleet-history"
        >
          <div className="admin-truck-manage-dialog admin-route-history-dialog">
            <div>
              <p className="admin-truck-manage-dialog__eyebrow">Fleet history</p>
              <h2 id="fleet-route-history-title">Route changes · {routeHistoryTruck.truckId}</h2>
              <p>{routeHistoryTruck.plateNumber}</p>
            </div>
            {routeHistoryLoading && <p role="status">Loading route-change history…</p>}
            {routeHistoryError && <p className="admin-message admin-message--error" role="alert">{routeHistoryError}</p>}
            {!routeHistoryLoading && !routeHistoryError && !routeHistory.length && (
              <p>No route changes have been recorded for this truck.</p>
            )}
            {routeHistory.length > 0 && (
              <ol className="admin-route-history">
                {routeHistory.map((change) => (
                  <li key={change.id}>
                    <div><strong>{change.previousRoute} → {change.nextRoute}</strong><time dateTime={change.changedAt}>{new Date(change.changedAt).toLocaleString()}</time></div>
                    <small>{change.previousTripNo} → {change.nextTripNo} · Changed by {change.changedBy}</small>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </ModalDialog>
      )}
    </section>
  )
}

export default FleetManagement
