import { useCallback, useEffect, useState } from 'react'
import { authenticatedRequest } from '../services/authApi.js'
import ModalDialog from './ModalDialog.jsx'
import { listData } from '../utils/apiResponse.js'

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
  const [routeHistoryTruck, setRouteHistoryTruck] = useState(null)
  const [routeHistory, setRouteHistory] = useState([])
  const [routeHistoryLoading, setRouteHistoryLoading] = useState(false)
  const [routeHistoryError, setRouteHistoryError] = useState('')
  const [sortField, setSortField] = useState('truckId')
  const [sortDirection, setSortDirection] = useState('asc')
  const [truckPage, setTruckPage] = useState(1)
  const [trucksPerPage, setTrucksPerPage] = useState(10)
  const [selectedTruckId, setSelectedTruckId] = useState('')
  const [selectedRouteId, setSelectedRouteId] = useState('')
  const [truckForm, setTruckForm] = useState(EMPTY_TRUCK)
  const [routeForm, setRouteForm] = useState({ name: '', description: '', isActive: true })
  const [checkpoints, setCheckpoints] = useState([{ ...EMPTY_CHECKPOINT }])
  const [tripTruckId, setTripTruckId] = useState('')
  const [tripRouteId, setTripRouteId] = useState('')
  const [tripGuideId, setTripGuideId] = useState('')
  const [tripEstimatedArrival, setTripEstimatedArrival] = useState('')
  const [pendingDispatch, setPendingDispatch] = useState(false)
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
    setSelectedRouteId(id)
    const selected = routeFormFrom(routes.find((route) => route.id === id))
    setRouteForm(selected.form)
    setCheckpoints(selected.checkpoints)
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
  const sortedTrucks = [...visibleTrucks].sort((left, right) => {
    const ticketFor = (truck) => visibleTickets.find((ticket) => ticket.truckId === truck.id)
    const valueFor = (truck) => {
      if (sortField === 'status') return truck.status
      if (sortField === 'route') return ticketFor(truck)?.route?.name || ''
      if (sortField === 'position') return truck.currentStreet || ''
      return truck.truckId
    }
    return String(valueFor(left)).localeCompare(String(valueFor(right)), undefined, { numeric: true, sensitivity: 'base' }) *
      (sortDirection === 'asc' ? 1 : -1)
  })
  const pageCount = Math.max(1, Math.ceil(sortedTrucks.length / trucksPerPage))
  const currentPage = Math.min(truckPage, pageCount)
  const pageTrucks = sortedTrucks.slice((currentPage - 1) * trucksPerPage, currentPage * trucksPerPage)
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

  function sortTrucksBy(field) {
    setSortDirection((current) => sortField === field && current === 'asc' ? 'desc' : 'asc')
    setSortField(field)
    setTruckPage(1)
  }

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
            <form className="admin-form admin-form--wide" onSubmit={startTrip}>
              <h4>Assign an active route to an available truck</h4>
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

            <section className="admin-form admin-form--wide" aria-labelledby="active-routes-title">
              <div className="admin-panel-heading admin-fleet-table-heading">
                <div><h4 id="active-routes-title">Active routes and manual stop updates</h4><small>All trucks are listed; sort by column or open Manage to update status or position.</small></div>
                <label>Rows per page
                  <select value={trucksPerPage} onChange={(event) => {
                    setTrucksPerPage(Number(event.target.value))
                    setTruckPage(1)
                  }}>
                    {[5, 10, 20].map((size) => <option key={size} value={size}>{size}</option>)}
                  </select>
                </label>
              </div>
              <div className="admin-table-wrap">
                <table className="admin-table admin-fleet-table">
                  <thead>
                    <tr>
                      {[
                        ['truckId', 'Truck'],
                        ['status', 'Status'],
                        ['route', 'Assigned route'],
                        ['position', 'Current stop'],
                      ].map(([field, label]) => (
                        <th key={field} aria-sort={sortField === field ? (sortDirection === 'asc' ? 'ascending' : 'descending') : 'none'}>
                          <button type="button" onClick={() => sortTrucksBy(field)}>
                            {label}{sortField === field ? (sortDirection === 'asc' ? ' ↑' : ' ↓') : ''}
                          </button>
                        </th>
                      ))}
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pageTrucks.map((truck) => {
                      const activeTicket = activeTickets.find((ticket) => ticket.truckId === truck.id)
                      const latestTicket = visibleTickets.find((ticket) => ticket.truckId === truck.id)
                      const route = activeTicket?.route || (latestTicket?.status === 'CANCELLED' ? null : latestTicket?.route)
                      return (
                        <tr key={truck.id}>
                          <td>{truck.truckId}<small>{truck.plateNumber}</small></td>
                          <td>{truck.status.replaceAll('_', ' ')}</td>
                          <td>{route?.name || '—'}{activeTicket && <small>{activeTicket.tripNo}{activeTicket.guide?.fullName ? ` · Guide: ${activeTicket.guide.fullName}` : ''}</small>}</td>
                          <td>{activeTicket?.locationUpdatedAt
                            ? `GPS · ${new Date(activeTicket.locationUpdatedAt).toLocaleTimeString()}`
                            : truck.currentStreet || '—'}</td>
                          <td>
                            <div className="admin-actions admin-fleet-row-actions">
                              <button
                                type="button"
                                className="admin-button admin-button--small"
                                onClick={() => {
                                  setManagedTruckId(truck.id)
                                  setStatusSelection((current) => ({ ...current, [truck.id]: truck.status }))
                                }}
                              >
                                Manage
                              </button>
                              <button
                                type="button"
                                className="admin-button admin-button--small"
                                onClick={() => openRouteHistory(truck)}
                              >
                                Route history
                              </button>
                              {activeTicket && (
                                <button
                                  type="button"
                                  className="admin-button admin-button--small admin-button--danger"
                                  disabled={saving}
                                  onClick={() => removeTripRoute(activeTicket)}
                                >
                                  Remove from route
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                    {!pageTrucks.length && <tr><td colSpan={5}>No trucks have been registered.</td></tr>}
                  </tbody>
                </table>
              </div>
              <div className="admin-pagination" aria-label="Fleet pages">
                <button type="button" className="admin-button admin-button--small" disabled={currentPage <= 1} onClick={() => setTruckPage(currentPage - 1)}>Previous</button>
                <span>Page {currentPage} of {pageCount} · {sortedTrucks.length} trucks</span>
                <button type="button" className="admin-button admin-button--small" disabled={currentPage >= pageCount} onClick={() => setTruckPage(currentPage + 1)}>Next</button>
              </div>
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
                <fieldset className="admin-fleet-checkpoints">
                  <legend>Stops in route order</legend>
                  {checkpoints.map((stop, index) => (
                    <div className="admin-fleet-checkpoint" key={index}>
                      <label>Stop {index + 1}<input value={stop.streetName} onChange={(event) => updateCheckpoint(index, 'streetName', event.target.value)} maxLength="160" placeholder="Street or landmark" /></label>
                      <label>Latitude<input type="number" min="-90" max="90" step="0.000001" value={stop.latitude} onChange={(event) => updateCheckpoint(index, 'latitude', event.target.value)} /></label>
                      <label>Longitude<input type="number" min="-180" max="180" step="0.000001" value={stop.longitude} onChange={(event) => updateCheckpoint(index, 'longitude', event.target.value)} /></label>
                      {checkpoints.length > 1 && <button type="button" className="admin-button admin-button--small admin-button--danger" onClick={() => setCheckpoints((current) => current.filter((_, stopIndex) => stopIndex !== index))}>Remove stop</button>}
                    </div>
                  ))}
                  <button type="button" className="admin-button admin-button--small" disabled={checkpoints.length >= 200} onClick={() => setCheckpoints((current) => [...current, { ...EMPTY_CHECKPOINT }])}>Add route stop</button>
                  <small>Stops are managed in route order. Coordinates are optional and used only when a public map is available.</small>
                </fieldset>
                <div className="admin-actions">
                  <button className="admin-button" disabled={saving}>{saving ? 'Saving…' : selectedRouteId ? 'Save route changes' : 'Create route'}</button>
                  {selectedRouteId && <button type="button" className="admin-button admin-button--quiet" onClick={() => selectRoute('')}>New route</button>}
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
