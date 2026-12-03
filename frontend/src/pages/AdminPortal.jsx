import { useCallback, useEffect, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import FleetManagement from '../components/FleetManagement.jsx'
import RouteMap from '../components/RouteMap.jsx'
import { authenticatedDownload, authenticatedRequest, authenticatedUpload, publicAssetUrl, publicRequest } from '../services/authApi.js'
import { useAuth } from '../hooks/useAuth.js'
import ModalDialog from '../components/ModalDialog.jsx'
import { paginatedData } from '../utils/apiResponse.js'
import '../styles/admin.css'

const requestCollections = [
  ['all', 'Show all service requests'],
  ['pickup-requests', 'Pickup requests'],
  ['tree-requests', 'Tree requests'],
  ['waterway-requests', 'Waterway requests'],
  ['environmental-reports', 'Environmental reports'],
  ['recyclables-requests', 'Recyclables'],
]
const serviceRequestCollections = requestCollections.filter(([value]) => value !== 'all')

const requestStatuses = ['SUBMITTED', 'UNDER_REVIEW', 'SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'REJECTED']
const operationSources = [
  { path: '/tree-requests', key: 'tree', label: 'Tree requests' },
  { path: '/environmental-reports', key: 'report', label: 'Environmental reports' },
  { path: '/waterway-requests', key: 'waterway', label: 'Waterway requests' },
  { path: '/pickup-requests', key: 'pickup', label: 'Pickup requests' },
  { path: '/recyclables-requests', key: 'recyclables', label: 'Recyclables requests' },
]
const adminNavGroups = [
  ['WORK', ['dashboard', 'requests', 'schedule']],
  ['OPERATIONS', ['fleet', 'map']],
  ['COMMUNITY', ['announcements', 'personnel']],
  ['REPORTING', ['reports', 'analytics', 'junkshop']],
  ['ADMINISTRATION', ['users']],
]
const operationalSections = new Set(['dashboard', 'schedule', 'fleet', 'map'])
const currentMonth = () => {
  const date = new Date()
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}

function RequestTable({ requests, collection, onUpdate, canUpdateStatus, investigators, trucks, personnel, error, saving }) {
  const [selectedRequest, setSelectedRequest] = useState(null)

  async function saveRequest(event) {
    const requestCollection = selectedRequest.requestCollection || collection
    const saved = await onUpdate(event, requestCollection, selectedRequest)
    if (saved) setSelectedRequest(null)
  }

  const selectedCollection = selectedRequest?.requestCollection || collection
  const serviceLabel = (requestCollection) =>
    requestCollections.find(([value]) => value === requestCollection)?.[1] || 'Service request'

  return (
    <>
      <div className="admin-table-wrap">
        <table className="admin-table admin-request-table">
          <thead><tr><th>Reference</th><th>Service</th><th>Request</th><th>Submitted</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>
            {requests.map((request) => {
              const requestCollection = request.requestCollection || collection
              return (
                <tr key={`${requestCollection}-${request.id}`}>
                  <td>
                    <button className="admin-request-reference" type="button" onClick={() => setSelectedRequest(request)}>
                      {request.referenceNo}
                    </button>
                    <small>{request.anonymous ? 'Anonymous' : request.fullName || 'Name not provided'}</small>
                  </td>
                  <td>{serviceLabel(requestCollection)}</td>
                  <td>{request.location || request.pickupAddress || request.address || request.materialType || request.category || request.type || 'Service request'}<small>{request.contactNumber || request.email || ''}</small></td>
                  <td>{new Date(request.createdAt).toLocaleString()}</td>
                  <td><span className={`admin-status-badge admin-status-badge--${statusTone(request)}`}>{request.status.replaceAll('_', ' ')}</span></td>
                  <td><button className="admin-button admin-button--small" type="button" onClick={() => setSelectedRequest(request)}>Manage</button></td>
                </tr>
              )
            })}
            {!requests.length && <tr><td colSpan="6">No requests found.</td></tr>}
          </tbody>
        </table>
      </div>
      {selectedRequest && (
        <ModalDialog titleId="admin-request-dialog-title" onClose={() => setSelectedRequest(null)} className="app-modal--admin-request">
          <div className="admin-request-dialog">
            <p className="admin-request-dialog__overline">{serviceLabel(selectedCollection)}</p>
            <h2 id="admin-request-dialog-title">Manage request</h2>
            <p className="admin-request-dialog__reference">{selectedRequest.referenceNo}</p>
            <dl className="admin-request-summary">
              <div><dt>Submitted by</dt><dd>{selectedRequest.anonymous ? 'Anonymous' : selectedRequest.fullName || 'Name not provided'}</dd></div>
              <div><dt>Contact</dt><dd>{selectedRequest.contactNumber || selectedRequest.email || 'Not provided'}</dd></div>
              <div><dt>Location</dt><dd>{selectedRequest.location || selectedRequest.pickupAddress || selectedRequest.address || 'Not provided'}</dd></div>
              <div><dt>Request details</dt><dd>{selectedRequest.hazardDescription || selectedRequest.description || selectedRequest.issueType || selectedRequest.materialType || selectedRequest.category || selectedRequest.type || 'No additional details'}</dd></div>
              <div><dt>Submitted</dt><dd>{new Date(selectedRequest.createdAt).toLocaleString()}</dd></div>
              <div><dt>Current status</dt><dd>{selectedRequest.status.replaceAll('_', ' ')}</dd></div>
            </dl>
            {canUpdateStatus ? (
              <form className="admin-status-form admin-request-update-form" onSubmit={saveRequest}>
                {error && <p className="admin-message admin-message--error" role="alert">{error}</p>}
                <label className="admin-personnel-field">Update status
                  <select name="status" defaultValue={selectedRequest.status}>
                    {requestStatuses.map((status) => <option key={status} value={status}>{status.replaceAll('_', ' ')}</option>)}
                  </select>
                </label>
                {selectedCollection === 'environmental-reports' && (
                  <label className="admin-personnel-field">Assigned investigator
                    <select name="assignedInvestigatorId" defaultValue={selectedRequest.assignedInvestigatorId || ''}>
                      <option value="">Unassigned</option>
                      {investigators.map((investigator) => <option key={investigator.id} value={investigator.id}>{investigator.fullName}</option>)}
                    </select>
                  </label>
                )}
                <label className="admin-personnel-field admin-request-personnel">Assigned personnel
                  <select
                    name="assignedPersonnelIds"
                    multiple
                    size="4"
                    defaultValue={(selectedRequest.assignedPersonnel || []).map(({ id }) => id)}
                    aria-label={`Personnel assigned to ${selectedRequest.referenceNo}`}
                  >
                    {personnel.map((person) => {
                      const alreadyAssigned = selectedRequest.assignedPersonnel?.some(({ id }) => id === person.id)
                      return (
                        <option key={person.id} value={person.id} disabled={!person.isActive && !alreadyAssigned}>
                          {person.fullName}{person.position ? ` · ${person.position}` : ''}{person.isActive ? '' : ' (inactive)'}
                        </option>
                      )
                    })}
                  </select>
                  <small>Use Ctrl or Command to select multiple people.</small>
                </label>
                {['pickup-requests', 'recyclables-requests'].includes(selectedCollection) && (
                  <label className="admin-personnel-field">Assigned truck
                    <select name="assignedTruckId" defaultValue={selectedRequest.assignedTruckId || ''}>
                      <option value="">No truck assigned</option>
                      {trucks.map((truck) => <option key={truck.id} value={truck.id}>{truck.truckId} · {truck.plateNumber}</option>)}
                    </select>
                  </label>
                )}
                {selectedCollection === 'pickup-requests' && selectedRequest.status !== 'COMPLETED' && (
                  <>
                    <input name="measuredWasteKg" type="number" min="0" max="100000" step="0.01" placeholder="Total collected kg" aria-label="Measured total waste kg" />
                    <input name="measuredRecyclablesKg" type="number" min="0" max="100000" step="0.01" placeholder="Recyclables kg (0 if none)" aria-label="Measured recyclables kg" />
                    <input name="measuredCompostKg" type="number" min="0" max="100000" step="0.01" placeholder="Compost kg (0 if none)" aria-label="Measured compost kg" />
                  </>
                )}
                {selectedCollection === 'recyclables-requests' && selectedRequest.status !== 'COMPLETED' && (
                  <input name="actualCollectedKg" type="number" min="0" max="100000" step="0.01" placeholder="Actual collected kg" aria-label="Actual recyclable weight kg" />
                )}
                <input name={selectedCollection === 'environmental-reports' ? 'investigationNotes' : 'adminNotes'} placeholder="Internal note (optional)" maxLength={1500} />
                <label className="admin-personnel-field admin-request-proof">Proof of completion
                  <input name="proofOfCompletion" type="file" accept=".jpg,.jpeg,.png,.webp" />
                </label>
                <div className="admin-request-dialog__actions">
                  <button className="admin-button admin-button--quiet-dark" type="button" onClick={() => setSelectedRequest(null)}>Cancel</button>
                  <button className="admin-button" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save updates'}</button>
                </div>
              </form>
            ) : <p>{selectedRequest.status.replaceAll('_', ' ')}</p>}
          </div>
        </ModalDialog>
      )}
    </>
  )
}

function AdminPortal() {
  const { user, status, logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const superAdmin = user?.role === 'SUPER_ADMIN'
  const isAdministrator = ['ADMIN', 'SUPER_ADMIN'].includes(user?.role)
  const [section, setSection] = useState('dashboard')
  const [collection, setCollection] = useState('all')
  const [page, setPage] = useState(1)
  const [result, setResult] = useState(null)
  const [investigators, setInvestigators] = useState([])
  const [trucks, setTrucks] = useState([])
  const [personnel, setPersonnel] = useState([])
  const [dashboardRequests, setDashboardRequests] = useState([])
  const [profilePhoto, setProfilePhoto] = useState(null)
  const [routeData, setRouteData] = useState(null)
  const [operationsError, setOperationsError] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const visibleSection = section

  useEffect(() => {
    if (!user?.profilePhotoAvailable) return undefined

    let active = true
    let objectUrl = ''
    authenticatedDownload('/auth/profile/photo')
      .then((file) => {
        if (!active) return
        objectUrl = URL.createObjectURL(file)
        setProfilePhoto({ userId: user.id, url: objectUrl })
      })
      .catch(() => {
        if (active) setProfilePhoto(null)
      })
    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [user?.id, user?.profilePhotoAvailable, user?.profilePhotoVersion])

  const refresh = useCallback(async () => {
    if (!user) return
    const endpoints = {
      dashboard: '/dashboard/stats',
      schedule: '/dashboard/stats',
      fleet: '/dashboard/stats',
      map: '/dashboard/stats',
      requests: collection === 'all' ? null : `/${collection}?page=${page}&limit=50`,
      announcements: `/announcements/manage?page=${page}&limit=50`,
      users: `/users/roles?page=${page}&limit=50`,
      personnel: '/personnel',
    }
    if (!endpoints[visibleSection] && !(visibleSection === 'requests' && collection === 'all')) return
    setResult(null)
    setLoading(true)
    setError('')
    try {
      const request = visibleSection === 'requests' && collection === 'all'
        ? Promise.all(serviceRequestCollections.map(([requestCollection]) =>
            authenticatedRequest(`/${requestCollection}?page=1&limit=100`),
          ))
        : authenticatedRequest(endpoints[visibleSection])
      const investigatorRequest = visibleSection === 'requests' && ['environmental-reports', 'all'].includes(collection)
        ? authenticatedRequest('/investigators')
        : Promise.resolve({ data: [] })
      const personnelRequest = ['requests', 'personnel'].includes(visibleSection)
        ? authenticatedRequest('/personnel')
        : Promise.resolve({ data: [] })
      const truckRequest = visibleSection === 'requests' && ['pickup-requests', 'recyclables-requests', 'all'].includes(collection)
        ? authenticatedRequest('/trucks?limit=100')
        : Promise.resolve({ data: [] })
      const operationsRequest = operationalSections.has(visibleSection)
        ? Promise.allSettled([
            publicRequest('/public/dashboard'),
            ...(isAdministrator
              ? operationSources.map(({ path }) => authenticatedRequest(`${path}?page=1&limit=100`))
              : []),
          ])
        : Promise.resolve(null)
      const [data, investigatorData, personnelData, truckData, operationsData] = await Promise.all([
        request,
        investigatorRequest,
        personnelRequest,
        truckRequest,
        operationsRequest,
      ])
      if (visibleSection === 'requests' && collection === 'all') {
        const allRequests = data.flatMap((response, index) => {
          const requestCollection = serviceRequestCollections[index][0]
          return paginatedData(response, requestCollection).data.map((request) => ({ ...request, requestCollection }))
        })
        allRequests.sort((left, right) => new Date(right.createdAt) - new Date(left.createdAt))
        setResult({ data: allRequests, pagination: null })
      } else {
        setResult(['requests', 'announcements', 'users'].includes(visibleSection)
          ? paginatedData(data, visibleSection)
          : data)
      }
      setInvestigators(investigatorData.data || [])
      setPersonnel(personnelData.data || [])
      setTrucks(truckData.data || [])
      if (operationsData) {
        const [mapResult, ...requestResults] = operationsData
        setRouteData(mapResult.status === 'fulfilled' ? mapResult.value.data : null)
        if (isAdministrator) {
          const records = []
          const unavailableSources = []
          requestResults.forEach((sourceResult, index) => {
            if (sourceResult.status === 'fulfilled') {
              const items = sourceResult.value.data || []
              items.forEach((item) => records.push({ ...item, operationKind: operationSources[index].key }))
            } else {
              unavailableSources.push(operationSources[index].label)
            }
          })
          setDashboardRequests(records)
          setOperationsError([
            ...(mapResult.status === 'rejected' ? ['truck map'] : []),
            ...unavailableSources,
          ].length
            ? `Live data unavailable for ${[
                ...(mapResult.status === 'rejected' ? ['truck map'] : []),
                ...unavailableSources,
              ].join(', ')}.`
            : '')
        } else {
          setDashboardRequests([])
          setOperationsError(mapResult.status === 'rejected' ? 'Live truck map is unavailable.' : '')
        }
      }
    } catch (requestError) {
      setError(requestError.message || 'Unable to load administration data.')
    } finally {
      setLoading(false)
    }
  }, [collection, isAdministrator, page, user, visibleSection])

  useEffect(() => {
    let active = true
    Promise.resolve().then(() => active && refresh())
    return () => { active = false }
  }, [refresh])

  useEffect(() => {
    if (visibleSection !== 'dashboard') return undefined
    const timer = window.setInterval(refresh, 30000)
    return () => window.clearInterval(timer)
  }, [refresh, visibleSection])

  if (status === 'loading') return <main className="admin-loading">Checking administrator session…</main>
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />
  if (!['ADMIN', 'SUPER_ADMIN'].includes(user.role)) return <Navigate to="/" replace />
  if (user.role === 'ADMIN' && location.pathname.startsWith('/super-admin')) return <Navigate to="/admin" replace />
  if (superAdmin && location.pathname === '/admin') return <Navigate to="/super-admin" replace />

  async function runAction(action, successMessage) {
    setError('')
    setNotice('')
    try {
      await action()
      setNotice(successMessage)
      await refresh()
      return true
    } catch (requestError) {
      setError(requestError.message || 'The action could not be completed.')
      return false
    }
  }

  async function signOut() {
    try {
      await logout()
    } catch (logoutError) {
      setError(logoutError.message || 'Unable to end your session.')
    }
    navigate('/')
  }

  async function updateRequest(event, requestCollection, request) {
    event.preventDefault()
    const form = event.currentTarget
    const formData = new FormData(form)
    const body = new FormData()
    const nextStatus = formData.get('status')
    body.append('status', nextStatus)
    const noteField = requestCollection === 'environmental-reports' ? 'investigationNotes' : 'adminNotes'
    if (formData.get(noteField)) body.append(noteField, formData.get(noteField))
    for (const field of ['assignedInvestigatorId', 'assignedTruckId']) {
      if (formData.has(field)) body.append(field, formData.get(field) || '')
    }
    const assignedPersonnelIds = new Set(formData.getAll('assignedPersonnelIds').filter(Boolean))
    request.assignedPersonnel?.filter((person) => !person.isActive).forEach((person) => assignedPersonnelIds.add(person.id))
    body.append('assignedPersonnelIds', [...assignedPersonnelIds].join(','))
    if (nextStatus === 'COMPLETED' && requestCollection === 'pickup-requests') {
      for (const field of ['measuredWasteKg', 'measuredRecyclablesKg', 'measuredCompostKg']) {
        const value = formData.get(field)
        if (value !== null && value !== '') body.append(field, value)
      }
    }
    if (nextStatus === 'COMPLETED' && requestCollection === 'recyclables-requests') {
      const value = formData.get('actualCollectedKg')
      if (value !== null && value !== '') body.append('actualCollectedKg', value)
    }
    const proof = formData.get('proofOfCompletion')
    if (proof instanceof File && proof.size) body.append('proofOfCompletion', proof)
    return runAction(
      () => authenticatedUpload(`/${requestCollection}/${request.id}/status`, body),
      `Request ${request.referenceNo} updated.`,
    )
  }

  async function downloadReport(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const query = new URLSearchParams({
      type: form.get('type'),
      format: form.get('format'),
    })
    try {
      const file = await authenticatedDownload(`/reports/export?${query}`)
      const url = URL.createObjectURL(file)
      const link = document.createElement('a')
      link.href = url
      link.download = `i-waste-${form.get('type')}-report.${form.get('format')}`
      link.click()
      URL.revokeObjectURL(url)
      setNotice('Report downloaded.')
    } catch (requestError) {
      setError(requestError.message || 'Unable to export report.')
    }
  }

  const canManageRequests = isAdministrator
  const canManageReports = isAdministrator
  const navigation = [
    ['dashboard', 'Dashboard', true],
    ['requests', 'Service Requests', canManageRequests],
    ['schedule', 'Collection Schedule', canManageRequests],
    ['fleet', 'Fleet Tracking', true],
    ['map', 'Map View', true],
    ['announcements', 'Announcements', isAdministrator],
    ['personnel', 'Personnel', true],
    ['reports', 'Reports', canManageReports],
    ['analytics', 'Analytics', canManageReports],
    ['junkshop', 'Junkshop reporting', canManageReports],
    ['users', 'Users', true],
  ]
  const sectionDescriptions = {
    dashboard: 'Current requests, priorities, and fleet activity.',
    requests: 'Review requests and assign staff to service work.',
    reports: 'Export service and collection data.',
    schedule: 'Review upcoming collection work.',
    fleet: 'Manage trucks, routes, and collections.',
    map: 'View service locations and route information.',
    announcements: 'Publish community updates and events.',
    personnel: 'Manage the dispatch roster.',
    analytics: 'Review service and collection trends.',
    users: 'Manage registered accounts and access.',
    junkshop: 'Record junkshop reports and materials.',
  }
  const urgentAlertCount = dashboardRequests.filter((request) =>
    isUrgentRecord(request) && !['COMPLETED', 'REJECTED'].includes(request.status),
  ).length
  const selectSection = (key) => {
    setSection(key)
    setPage(1)
    setResult(null)
    setError('')
    setNotice('')
  }

  return (
    <div className="admin-portal">
      <header className="admin-header">
        <div><p>i-WASTE ADMINISTRATION</p><h1>{superAdmin ? 'Super admin portal' : 'Admin dashboard'}</h1></div>
        <div className="admin-identity">
          <button
            type="button"
            className="admin-alert-button"
            aria-label={`${urgentAlertCount} urgent alerts. Open service requests.`}
            title="View urgent service requests"
            onClick={() => selectSection('requests')}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" />
            </svg>
            <span className="admin-alert-count">{urgentAlertCount}</span>
          </button>
          <Link className="admin-profile-link" to="/profile" state={{ backgroundLocation: location }} title={`${user.fullName} · Profile`}>
            <span className="admin-profile-avatar" aria-hidden="true">
              {user.profilePhotoAvailable && profilePhoto?.userId === user.id
                ? <img src={profilePhoto.url} alt="" />
                : user.fullName?.trim().charAt(0).toUpperCase() || 'A'}
            </span>
            <span className="admin-profile-name">{user.fullName}</span>
          </Link>
          <button className="admin-button admin-button--quiet" onClick={signOut}>Sign out</button>
        </div>
      </header>
      <div className="admin-shell">
        <nav className="admin-sidebar" aria-label="Administration">
          {adminNavGroups.map(([group, keys]) => (
            <div className="admin-nav-group" key={group}>
              <span className="admin-nav-heading">{group}</span>
              {keys.map((key) => {
                const [sectionKey, label, available] = navigation.find(([navKey]) => navKey === key)
                return (
                  <button
                    type="button"
                    key={sectionKey}
                    className={visibleSection === sectionKey ? 'is-active' : ''}
                    disabled={!available}
                    aria-current={visibleSection === sectionKey ? 'page' : undefined}
                    title={available ? undefined : 'This section is not available for your account.'}
                    onClick={() => selectSection(sectionKey)}
                  >
                    {label}
                  </button>
                )
              })}
            </div>
          ))}
        </nav>
        <main className="admin-content">
          <div className="admin-content-heading">
            <div>
              <p>ADMINISTRATION</p>
              <h2>{navigation.find(([key]) => key === visibleSection)?.[1]}</h2>
              <span className="admin-content-description">{sectionDescriptions[visibleSection]}</span>
            </div>
            {loading && <span role="status">Loading…</span>}
          </div>
          {error && <p className="admin-message admin-message--error" role="alert">{error}</p>}
          {notice && <p className="admin-message" role="status">{notice}</p>}
          {visibleSection === 'dashboard' && (
            <Dashboard
              data={result?.data}
              requests={dashboardRequests}
              operationsError={operationsError}
              onNavigate={selectSection}
            />
          )}
          {visibleSection === 'requests' && (
            <>
              <label className="admin-filter">Request type
                <select value={collection} onChange={(event) => { setCollection(event.target.value); setPage(1) }}>
                  {requestCollections.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
              {collection === 'all' && <p className="admin-panel-note">Showing the latest 100 requests from each service. Choose a specific service to browse its full request history.</p>}
              <RequestTable
                key={collection}
                requests={result?.data || []}
                collection={collection}
                onUpdate={updateRequest}
                canUpdateStatus={isAdministrator}
                investigators={investigators}
                trucks={trucks}
                personnel={personnel}
                error={error}
                saving={loading}
              />
              {collection !== 'all' && <Pagination pagination={result?.pagination} onChange={setPage} />}
            </>
          )}
          {visibleSection === 'reports' && <ReportSection onDownload={downloadReport} />}
          {visibleSection === 'analytics' && <AnalyticsDashboard />}
          {visibleSection === 'junkshop' && <JunkshopReporting />}
          {visibleSection === 'schedule' && <CollectionSchedule requests={dashboardRequests} error={operationsError} />}
          {visibleSection === 'fleet' && <FleetSection data={result?.data} routeData={routeData} requests={dashboardRequests} error={operationsError} />}
          {visibleSection === 'map' && <MapSection routeData={routeData} requests={dashboardRequests} error={operationsError} />}
          {visibleSection === 'announcements' && (
            <>
              <Announcements
                announcements={result?.data || []}
                onCreate={(body) => runAction(() => authenticatedUpload('/announcements', body, 'POST'), 'Announcement saved.')}
                onUpdate={(id, body) => runAction(() => authenticatedRequest(`/announcements/${id}`, { method: 'PATCH', body }), 'Announcement updated.')}
                onDelete={(id) => runAction(() => authenticatedRequest(`/announcements/${id}`, { method: 'DELETE' }), 'Announcement deleted.')}
              />
              <Pagination pagination={result?.pagination} onChange={setPage} />
            </>
          )}
          {visibleSection === 'personnel' && (
            <PersonnelManagement
              personnel={result?.data || personnel}
              onCreate={(body) => runAction(() => authenticatedRequest('/personnel', { method: 'POST', body }), 'Personnel added.')}
              onUpdate={(id, body) => runAction(() => authenticatedRequest(`/personnel/${id}`, { method: 'PATCH', body }), 'Personnel updated.')}
            />
          )}
          {visibleSection === 'users' && (
            <>
              <UserRoleManagement
                users={result?.data || []}
                currentUserId={user.id}
                canManageRoles={superAdmin}
                canSetPasswords={superAdmin}
                canDeleteAccounts={superAdmin}
                onSave={(id, role) => runAction(
                  () => authenticatedRequest(`/users/${id}/role`, { method: 'PATCH', body: { role } }),
                  'User role updated.',
                )}
                onSetPassword={(id, newPassword) => runAction(
                  () => authenticatedRequest(`/users/${id}/password`, { method: 'PATCH', body: { newPassword } }),
                  'Temporary password set. The user must change it when signing in.',
                )}
                onDelete={(id) => runAction(
                  () => authenticatedRequest(`/users/${id}`, { method: 'DELETE' }),
                  'User account deleted.',
                )}
              />
              <Pagination pagination={result?.pagination} onChange={setPage} />
            </>
          )}
        </main>
      </div>
    </div>
  )
}

function isUrgentRecord(record) {
  const priority = `${record.priority || ''} ${record.severity || ''}`
  const description = `${record.description || ''} ${record.hazardDescription || ''}`
  return /\burgent\b|\bemergency\b/i.test(priority) || /\burgent\b|\bemergency\b/i.test(description)
}

function activityTitle(record) {
  if (record.operationKind === 'tree') return record.requestType === 'PRUNING' ? 'Tree pruning' : 'Tree cutting'
  if (record.operationKind === 'report') {
    return {
      ILLEGAL_DUMPING: 'Illegal dumping',
      MISSED_COLLECTION: 'Missed collection',
      OTHER: 'Environmental report',
    }[record.type] || 'Environmental report'
  }
  if (record.operationKind === 'waterway') {
    return /clog|drain/i.test(record.issueType || '') ? 'Clogged waterways' : 'Waterway cleaning'
  }
  return 'Service request'
}

function statusGroup(record) {
  if (record.status === 'COMPLETED') return 'Completed'
  if (record.status === 'IN_PROGRESS') return 'In Progress'
  if (record.status === 'SCHEDULED' || record.assignedTruckId || record.assignedInvestigatorId || record.assignedPersonnel?.length) return 'Assigned'
  if (['SUBMITTED', 'UNDER_REVIEW'].includes(record.status)) return 'Pending'
  return null
}

function statusTone(record) {
  if (record.status === 'COMPLETED') return 'completed'
  if (isUrgentRecord(record)) return 'urgent'
  if (record.status === 'SCHEDULED' || record.assignedTruckId || record.assignedInvestigatorId || record.assignedPersonnel?.length) return 'assigned'
  if (record.status === 'IN_PROGRESS') return 'in-progress'
  if (['SUBMITTED', 'UNDER_REVIEW'].includes(record.status)) return 'pending'
  return 'neutral'
}

function formatActivityTime(value) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'Time unavailable' : date.toLocaleString()
}

function requestLocation(record) {
  return record.location || record.pickupAddress || record.address || 'Location not provided'
}

function Dashboard({ data, requests, operationsError, onNavigate }) {
  if (!data) return <p>Administration metrics will appear here.</p>
  const priorityRequests = requests
    .filter((request) => !['COMPLETED', 'REJECTED'].includes(request.status))
    .sort((a, b) => {
      const priority = (request) => isUrgentRecord(request) ? 2 : ['SUBMITTED', 'UNDER_REVIEW'].includes(request.status) ? 1 : 0
      return priority(b) - priority(a) || new Date(b.createdAt) - new Date(a.createdAt)
    })
    .slice(0, 6)
  const groups = requests.reduce((counts, request) => {
    const group = statusGroup(request)
    if (group) counts[group] += 1
    return counts
  }, { Pending: 0, Assigned: 0, 'In Progress': 0, Completed: 0 })
  const urgentCount = requests.filter((request) =>
    !['COMPLETED', 'REJECTED'].includes(request.status) && isUrgentRecord(request),
  ).length

  return (
    <div className="admin-dashboard">
      <div className="admin-dashboard-intro">
        <div>
          <p className="admin-live-label"><span aria-hidden="true">●</span> OPERATIONS OVERVIEW</p>
          <p>Prioritize urgent work, incoming requests, and collection activity.</p>
        </div>
        <span className="admin-dashboard-alert"><strong>{urgentCount}</strong> urgent items</span>
      </div>
      <section className="admin-kpi-grid" aria-label="Operational key performance indicators">
        <article className="admin-kpi-card admin-kpi-card--pending">
          <span>Pending requests</span><strong>{data.requests?.pending ?? 0}</strong>
          <small>Submitted or under review</small>
        </article>
        <article className="admin-kpi-card admin-kpi-card--urgent">
          <span>Urgent requests</span><strong>{urgentCount}</strong>
          <small>Explicit urgent/emergency flags</small>
        </article>
        <article className="admin-kpi-card">
          <span>Active requests</span><strong>{data.requests?.active ?? 0}</strong>
          <small>Awaiting completion</small>
        </article>
        <article className="admin-kpi-card">
          <span>Active collection trucks</span><strong>{data.trucks?.active ?? 0}<small> / {data.trucks?.total ?? 0}</small></strong>
          <small>Current fleet availability</small>
        </article>
      </section>
      <nav className="admin-quick-actions" aria-label="Common admin tasks">
        <span>QUICK ACTIONS</span>
        <button type="button" onClick={() => onNavigate('requests')}>Review service requests <b aria-hidden="true">→</b></button>
        <button type="button" onClick={() => onNavigate('schedule')}>View collection schedule <b aria-hidden="true">→</b></button>
        <button type="button" onClick={() => onNavigate('announcements')}>Publish community event <b aria-hidden="true">→</b></button>
      </nav>
      <div className="admin-dashboard-grid">
        <section className="admin-dashboard-panel admin-priority-panel" aria-labelledby="admin-priority-title">
          <div className="admin-panel-heading">
            <div>
              <h3 id="admin-priority-title">Needs attention</h3>
              <small>Urgent and newly submitted requests first</small>
            </div>
            <button type="button" className="admin-link-button" onClick={() => onNavigate('requests')}>All requests →</button>
          </div>
          <div className="admin-priority-list">
            {priorityRequests.map((request) => (
              <article className="admin-priority-item" key={`${request.operationKind}-${request.id}`}>
                <div className="admin-priority-item__main">
                  <strong>{activityTitle(request)}</strong>
                  <span>{request.referenceNo} · {requestLocation(request)}</span>
                  <small>{formatActivityTime(request.createdAt)}</small>
                </div>
                <div className="admin-priority-item__status">
                  <StatusBadge record={request} />
                  {isUrgentRecord(request) && <span className="admin-urgent-tag">Urgent</span>}
                </div>
              </article>
            ))}
            {!priorityRequests.length && <p className="admin-panel-empty">No open service requests. You’re all caught up.</p>}
          </div>
        </section>

        <section className="admin-dashboard-panel" aria-labelledby="admin-status-overview-title">
          <div className="admin-panel-heading">
            <h3 id="admin-status-overview-title">Request status</h3>
            <span className="admin-panel-count">All services</span>
          </div>
          <div className="admin-status-overview">
            {[
              ['Pending', 'Submitted or in review'],
              ['Assigned', 'Scheduled'],
              ['In Progress', 'Currently being handled'],
              ['Completed', 'Finished requests'],
            ].map(([label, hint]) => (
              <div className="admin-status-row" key={label}>
                <span className={`admin-status-dot admin-status-dot--${label.toLowerCase().replaceAll(' ', '-')}`} aria-hidden="true" />
                <span>{label}<small>{hint}</small></span>
                <strong>{groups[label]}</strong>
              </div>
            ))}
          </div>
        </section>

        <TruckMonitoring data={data} />
      </div>
      {operationsError && <p className="admin-message admin-message--error" role="alert">{operationsError}</p>}
    </div>
  )
}

function StatusBadge({ record }) {
  const tone = statusTone(record)
  const label = tone === 'urgent' ? 'Urgent' : (record.status || 'Unknown').replaceAll('_', ' ')
  return <span className={`admin-status-badge admin-status-badge--${tone}`}>{label}</span>
}

function OperationsMap({ routeData, requests }) {
  const activeRoute = routeData?.activeRoute
  const routeStops = (activeRoute?.checkpoints || []).map((stop, index) => ({
    ...stop,
    id: `${activeRoute.tripNo}-${index}`,
    routeName: activeRoute.truckId,
  }))
  const currentStop = routeStops.find((stop) =>
    stop.name?.toLocaleLowerCase() === activeRoute?.currentStreet?.toLocaleLowerCase(),
  ) || routeStops.find((stop) => stop.state === 'current')
  const routeTrucks = activeRoute && currentStop?.position
    ? [{
        position: currentStop.position,
        title: `Truck ${activeRoute.truckId}`,
        subtitle: activeRoute.currentStreet || 'Active route',
      }]
    : []
  const activeReports = requests.filter((request) =>
    ['report', 'tree', 'waterway'].includes(request.operationKind) &&
    !['COMPLETED', 'REJECTED'].includes(request.status),
  )
  const reportMarkers = activeReports.flatMap((report) => {
    const position = recordPosition(report)
    return position ? [{
      id: report.id,
      referenceNo: report.referenceNo,
      title: activityTitle(report),
      status: statusTone(report),
      position,
    }] : []
  })

  return (
    <section className="admin-dashboard-panel admin-map-panel" aria-labelledby="admin-map-title">
      <div className="admin-panel-heading">
        <h3 id="admin-map-title">Operations map</h3>
        <span className="admin-panel-count">{activeReports.length} active reports · {routeTrucks.length} mapped trucks</span>
      </div>
      <div className="admin-map-frame">
        <RouteMap
          routes={routeStops.length ? [{ id: activeRoute.tripNo, routeName: activeRoute.truckId, stops: routeStops }] : []}
          trucks={routeTrucks}
          reports={reportMarkers}
        />
      </div>
      <div className="admin-map-legend" aria-label="Map legend">
        <span><i className="admin-map-legend-dot admin-map-legend-dot--truck" />Collection truck</span>
        <span><i className="admin-map-legend-dot admin-map-legend-dot--urgent" />Urgent</span>
        <span><i className="admin-map-legend-dot admin-map-legend-dot--pending" />Pending report</span>
        <span><i className="admin-map-legend-dot admin-map-legend-dot--assigned" />Assigned report</span>
        <span><i className="admin-map-legend-dot admin-map-legend-dot--route" />Collection route</span>
      </div>
      {activeReports.length > 0 && !reportMarkers.length && (
        <p className="admin-panel-note">Request locations are stored as addresses, so they cannot be pinned until coordinates are available.</p>
      )}
      {!activeReports.length && <p className="admin-panel-note">No open tree, environmental, or waterway reports to map.</p>}
      {activeRoute && !routeTrucks.length && <p className="admin-panel-note">The active truck has no route checkpoint coordinates to map yet.</p>}
    </section>
  )
}

function recordPosition(record) {
  const position = Array.isArray(record.position)
    ? record.position
    : [record.latitude ?? record.lat, record.longitude ?? record.lng]
  if (position.length < 2 || position[0] == null || position[1] == null) return null
  const latitude = Number(position[0])
  const longitude = Number(position[1])
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) ||
    latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) return null
  return [latitude, longitude]
}

function TruckMonitoring({ data }) {
  const monitoring = data?.trucks?.monitoring || []
  return (
    <section className="admin-dashboard-panel admin-truck-monitoring" aria-labelledby="admin-truck-monitoring-title">
      <div className="admin-panel-heading">
        <h3 id="admin-truck-monitoring-title">Collection fleet</h3>
        <span className="admin-panel-count">{monitoring.length} active</span>
      </div>
      {monitoring.map((truck) => (
        <article key={truck.id}>
          <div>
            <h4>{truck.truckId} · {truck.plateNumber}</h4>
            <small>{truck.currentStreet ? `Last recorded at ${truck.currentStreet}` : 'No route checkpoint recorded yet'}</small>
          </div>
          <span className="admin-status-badge admin-status-badge--completed">Active</span>
        </article>
      ))}
      {!monitoring.length && <p className="admin-panel-empty">No trucks are currently active.</p>}
    </section>
  )
}

function CollectionSchedule({ requests, error }) {
  const scheduled = requests
    .filter((request) => request.status === 'SCHEDULED')
    .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt))
  return (
    <section className="admin-dashboard-panel admin-schedule-panel" aria-labelledby="admin-schedule-title">
      <div className="admin-panel-heading">
        <h3 id="admin-schedule-title">Scheduled service requests</h3>
        <span className="admin-panel-count">{scheduled.length} scheduled</span>
      </div>
      {error && <p className="admin-message admin-message--error" role="alert">{error}</p>}
      {scheduled.length ? scheduled.map((request) => (
        <article className="admin-schedule-item" key={`${request.operationKind}-${request.id}`}>
          <div><strong>{activityTitle(request)}</strong><small>{request.referenceNo} · {requestLocation(request)}</small></div>
          <StatusBadge record={request} />
        </article>
      )) : <p className="admin-panel-empty">No scheduled requests are available in the current activity window.</p>}
    </section>
  )
}

function FleetSection({ data, routeData, requests, error }) {
  return (
    <div className="admin-stack">
      {error && <p className="admin-message admin-message--error" role="alert">{error}</p>}
      <OperationsMap routeData={routeData} requests={requests} />
      <TruckMonitoring data={data} />
      <FleetManagement />
    </div>
  )
}

function MapSection({ routeData, requests, error }) {
  return (
    <div className="admin-stack">
      {error && <p className="admin-message admin-message--error" role="alert">{error}</p>}
      <OperationsMap routeData={routeData} requests={requests} />
    </div>
  )
}

function Pagination({ pagination, onChange }) {
  if (!pagination || pagination.pages <= 1) return null
  return (
    <div className="admin-pagination">
      <button className="admin-button admin-button--small" disabled={pagination.page <= 1} onClick={() => onChange(pagination.page - 1)}>Previous</button>
      <span>Page {pagination.page} of {pagination.pages} · {pagination.total} records</span>
      <button className="admin-button admin-button--small" disabled={pagination.page >= pagination.pages} onClick={() => onChange(pagination.page + 1)}>Next</button>
    </div>
  )
}

function ReportSection({ onDownload }) {
  return (
    <div className="admin-report-layout">
      <MonthlyVolumeReports />
      <form className="admin-form admin-report-form admin-report-export" onSubmit={onDownload}>
        <h3>Request and activity exports</h3>
        <label>Report type<select name="type"><option value="pickup">Pickup requests</option><option value="land">Tree requests</option><option value="water">Waterway requests</option><option value="environmental">Environmental reports</option><option value="trips">Trip tickets</option></select></label>
        <label>Format<select name="format"><option value="csv">CSV</option><option value="xlsx">Excel</option><option value="pdf">PDF</option></select></label>
        <button className="admin-button">Download report</button>
      </form>
    </div>
  )
}

const analyticsPeriods = [
  ['weekly', 'Weekly'],
  ['monthly', 'Monthly'],
  ['annually', 'Annually'],
]

function AnalyticsDashboard() {
  const [period, setPeriod] = useState('weekly')
  const [analytics, setAnalytics] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    authenticatedRequest(`/reports/analytics?period=${period}`)
      .then((response) => {
        if (active) setAnalytics(response.data)
      })
      .catch((requestError) => {
        if (active) setError(requestError.message || 'Analytics could not be loaded.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [period])

  function changePeriod(nextPeriod) {
    if (nextPeriod === period) return
    setPeriod(nextPeriod)
    setAnalytics(null)
    setLoading(true)
    setError('')
  }

  const points = analytics ? analyticsGraphPoints(analytics, period) : []
  const maxCount = Math.max(1, ...points.map(({ requests }) => requests))
  const rangeLabel = analytics ? analyticsDateRange(analytics.from, analytics.to) : ''

  return (
    <section className="admin-analytics" aria-labelledby="admin-analytics-title">
      <div className="admin-analytics-heading">
        <div>
          <h3 id="admin-analytics-title">Service requests</h3>
          {rangeLabel && <p>{rangeLabel}</p>}
        </div>
        <div className="admin-period-tabs" role="group" aria-label="Analytics date range">
          {analyticsPeriods.map(([value, label]) => (
            <button
              type="button"
              key={value}
              aria-pressed={period === value}
              className={period === value ? 'is-selected' : ''}
              onClick={() => changePeriod(value)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {error && <p className="admin-message admin-message--error" role="alert">{error}</p>}
      {loading
        ? <p className="admin-panel-note" role="status">Loading request activity…</p>
        : error
          ? null
          : (
          <div
            className="admin-analytics-chart"
            style={{ gridTemplateColumns: `repeat(${points.length}, minmax(0, 1fr))` }}
            role="img"
            aria-label={`${analyticsPeriods.find(([value]) => value === period)?.[1]} service request counts: ${points.map(({ label, requests }) => `${label}: ${requests}`).join(', ')}`}
          >
            {points.map(({ key, label, requests }) => (
              <div className="admin-analytics-point" key={key} title={`${label}: ${requests} requests`}>
                <span>{requests}</span>
                <div className="admin-analytics-bar-track">
                  <i style={{ height: `${requests ? Math.max(4, requests / maxCount * 100) : 0}%` }} />
                </div>
                <small>{label}</small>
              </div>
            ))}
          </div>
        )}
      {!loading && !error && !points.some(({ requests }) => requests > 0) && (
        <p className="admin-panel-note">No service requests were recorded in this period.</p>
      )}
    </section>
  )
}

function analyticsGraphPoints(analytics, period) {
  const start = new Date(analytics.from)
  const count = { weekly: 7, monthly: 12, annually: 5 }[period]
  const keyFor = (date) => {
    const year = date.getUTCFullYear()
    const month = String(date.getUTCMonth() + 1).padStart(2, '0')
    const day = String(date.getUTCDate()).padStart(2, '0')
    if (period === 'weekly') return `${year}-${month}-${day}`
    if (period === 'monthly') return `${year}-${month}`
    return String(year)
  }
  const requestsByDate = new Map(analytics.buckets.map((bucket) => [
    keyFor(new Date(bucket.date)),
    Number(bucket.requests),
  ]))

  return Array.from({ length: count }, (_, index) => {
    const date = period === 'weekly'
      ? new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate() + index))
      : period === 'monthly'
        ? new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + index, 1))
        : new Date(Date.UTC(start.getUTCFullYear() + index, 0, 1))
    const label = period === 'weekly'
      ? date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' })
      : period === 'monthly'
        ? date.toLocaleDateString(undefined, { month: 'short', timeZone: 'UTC' })
        : String(date.getUTCFullYear())
    const key = keyFor(date)
    return { key, label, requests: requestsByDate.get(key) || 0 }
  })
}

function analyticsDateRange(from, to) {
  const first = new Date(from)
  const last = new Date(to)
  last.setUTCDate(last.getUTCDate() - 1)
  const format = (date) => date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  })
  return `${format(first)} – ${format(last)}`
}

function MonthlyVolumeReports() {
  const [month, setMonth] = useState(currentMonth)
  const [household, setHousehold] = useState('')
  const [truckId, setTruckId] = useState('')
  const [trucks, setTrucks] = useState([])
  const [report, setReport] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [format, setFormat] = useState('csv')

  useEffect(() => {
    let active = true
    authenticatedRequest('/trucks?limit=100')
      .then((response) => active && setTrucks(response.data || []))
      .catch((requestError) => active && setError(requestError.message || 'Truck list is unavailable.'))
    return () => { active = false }
  }, [])

  async function loadReport(event) {
    event.preventDefault()
    setLoading(true)
    setError('')
    const query = new URLSearchParams({ month })
    if (truckId) query.set('truckId', truckId)
    if (household.trim()) query.set('household', household.trim())
    try {
      const response = await authenticatedRequest(`/reports/volumes?${query}`)
      setReport(response.data)
    } catch (requestError) {
      setError(requestError.message || 'Monthly volume report could not be loaded.')
    } finally {
      setLoading(false)
    }
  }

  async function exportReport() {
    setError('')
    const query = new URLSearchParams({ type: 'volumes', format, month })
    if (truckId) query.set('truckId', truckId)
    if (household.trim()) query.set('household', household.trim())
    try {
      const file = await authenticatedDownload(`/reports/export?${query}`)
      const url = URL.createObjectURL(file)
      const link = document.createElement('a')
      link.href = url
      link.download = `i-waste-monthly-volumes-${month}.${format}`
      link.click()
      URL.revokeObjectURL(url)
    } catch (requestError) {
      setError(requestError.message || 'Unable to export monthly volumes.')
    }
  }

  const kg = (value) => `${Number(value || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })} kg`
  return (
    <section className="admin-stack" aria-labelledby="volume-report-title">
      <form className="admin-form admin-form--wide admin-volume-filters" onSubmit={loadReport}>
        <h3 id="volume-report-title">Monthly waste and recycling volumes</h3>
        <label>Month<input type="month" value={month} onChange={(event) => setMonth(event.target.value)} required /></label>
        <label>Truck
          <select value={truckId} onChange={(event) => setTruckId(event.target.value)}>
            <option value="">All trucks</option>
            {trucks.map((truck) => <option key={truck.id} value={truck.id}>{truck.truckId} · {truck.plateNumber}</option>)}
          </select>
        </label>
        <label>HOA / household address<input value={household} onChange={(event) => setHousehold(event.target.value)} maxLength={300} placeholder="Filter by pickup address" /></label>
        <button className="admin-button" disabled={loading}>{loading ? 'Loading…' : 'Apply filters'}</button>
      </form>
      {error && <p className="admin-message admin-message--error" role="alert">{error}</p>}
      {report && (
        <>
          {report.summary.reconciliationExcessKg > 0 && (
            <p className="admin-message admin-message--error" role="alert">
              Recyclable weight exceeds recorded collection weight by {kg(report.summary.reconciliationExcessKg)}. Review the truck and junkshop entries before finalizing landfill totals.
            </p>
          )}
          <div className="admin-metrics">
            <article><span>Total recorded collection weight</span><strong>{kg(report.summary.totalWasteKg)}</strong></article>
            <article><span>Junkshop recyclables</span><strong>{kg(report.summary.junkshopRecyclablesKg)}</strong><small>{Number(report.summary.junkshopRecyclablesM3 || 0).toLocaleString(undefined, { maximumFractionDigits: 3 })} m³</small></article>
            <article><span>Total recyclable diversion</span><strong>{kg(report.summary.recyclablesKg)}</strong></article>
            <article><span>Composting</span><strong>{kg(report.summary.compostingKg)}</strong></article>
            <article><span>Net landfill disposal</span><strong>{kg(report.summary.landfillKg)}</strong></article>
          </div>
          <JunkshopMaterialsTable rows={report.junkshopMaterials || []} kg={kg} />
          <div className="admin-stack">
            <VolumeTable title="Per-household collection" rows={report.households} labelKey="address" kg={kg} />
            <VolumeTable title="Per-truck collection" rows={report.trucks} labelKey="truckId" kg={kg} />
          </div>
          <div className="admin-actions">
            <label className="admin-filter">Export format
              <select value={format} onChange={(event) => setFormat(event.target.value)}>
                <option value="csv">CSV</option><option value="xlsx">Excel</option><option value="pdf">PDF</option>
              </select>
            </label>
            <button type="button" className="admin-button" onClick={exportReport}>Export filtered report</button>
          </div>
        </>
      )}
    </section>
  )
}

function JunkshopMaterialsTable({ rows, kg }) {
  return (
    <section>
      <h3>Junkshop monthly recyclable breakdown</h3>
      <div className="admin-table-wrap"><table className="admin-table">
        <thead><tr><th>Junkshop</th><th>Material</th><th>Quantity</th><th>Weight</th><th>Volume</th></tr></thead>
        <tbody>
          {rows.map((row) => (
            <tr key={`${row.accreditationNumber}-${row.category}-${row.materialName}-${row.unit}`}>
              <td>{row.junkshopName}<small>{row.accreditationNumber}</small></td>
              <td>{row.materialName}<small>{row.category.replaceAll('_', ' ')}</small></td>
              <td>{Number(row.quantity).toLocaleString()} {(row.unit === 'OTHER' ? row.otherUnit || 'other' : row.unit).toLowerCase()}</td>
              <td>{kg(row.weightKg)}</td>
              <td>{Number(row.volumeM3).toLocaleString(undefined, { maximumFractionDigits: 3 })} m³</td>
            </tr>
          ))}
          {!rows.length && <tr><td colSpan="5">No junkshop recyclable records match these filters.</td></tr>}
        </tbody>
      </table></div>
    </section>
  )
}

const EMPTY_MATERIAL_ENTRY = {
  category: 'PLASTIC',
  otherMaterial: '',
  quantity: '',
  unit: 'KG',
  otherUnit: '',
  weightKg: '',
  volumeM3: '',
}

function JunkshopReporting() {
  const [month, setMonth] = useState(currentMonth)
  const [junkshops, setJunkshops] = useState([])
  const [trucks, setTrucks] = useState([])
  const [reports, setReports] = useState([])
  const [junkshopId, setJunkshopId] = useState('')
  const [truckId, setTruckId] = useState('')
  const [materials, setMaterials] = useState([{ ...EMPTY_MATERIAL_ENTRY }])
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const refresh = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [shopData, truckData, reportData] = await Promise.all([
        authenticatedRequest('/junkshops'),
        authenticatedRequest('/trucks?limit=100'),
        authenticatedRequest('/junkshop-reports?limit=10'),
      ])
      setJunkshops(shopData.data || [])
      setTrucks(truckData.data || [])
      setReports(reportData.data || [])
      setJunkshopId((current) => current || shopData.data?.[0]?.id || '')
    } catch (requestError) {
      setError(requestError.message || 'Junkshop reporting data could not be loaded.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    Promise.resolve().then(() => active && refresh())
    return () => { active = false }
  }, [refresh])

  async function createJunkshop(event) {
    event.preventDefault()
    setError('')
    setNotice('')
    const formElement = event.currentTarget
    const form = new FormData(formElement)
    const body = Object.fromEntries(['name', 'accreditationNumber', 'address', 'contactPerson', 'contactNumber']
      .filter((name) => form.get(name))
      .map((name) => [name, form.get(name)]))
    try {
      const response = await authenticatedRequest('/junkshops', { method: 'POST', body })
      setJunkshopId(response.data.id)
      setNotice('Accredited junkshop saved.')
      formElement.reset()
      await refresh()
    } catch (requestError) {
      setError(requestError.message || 'The junkshop could not be saved.')
    }
  }

  function updateMaterial(index, field, value) {
    setMaterials((current) => current.map((entry, entryIndex) => entryIndex === index
      ? { ...entry, [field]: value }
      : entry))
  }

  function addMaterial() {
    setMaterials((current) => current.length < 20 ? [...current, { ...EMPTY_MATERIAL_ENTRY }] : current)
  }

  function removeMaterial(index) {
    setMaterials((current) => current.length > 1 ? current.filter((_, entryIndex) => entryIndex !== index) : current)
  }

  async function submitReport(event) {
    event.preventDefault()
    setSaving(true)
    setError('')
    setNotice('')
    const form = event.currentTarget
    const data = new FormData(form)
    const documents = data.getAll('supportingDocuments').filter((file) => file instanceof File && file.size > 0)
    if (!documents.length) {
      setSaving(false)
      setError('Attach at least one receipt or supporting document.')
      return
    }
    const body = new FormData()
    body.append('junkshopId', junkshopId)
    body.append('month', month)
    if (truckId) body.append('truckId', truckId)
    if (data.get('householdAddress')) body.append('householdAddress', data.get('householdAddress'))
    if (data.get('notes')) body.append('notes', data.get('notes'))
    body.append('materials', JSON.stringify(materials.map((entry) => ({
      category: entry.category,
      ...(entry.category === 'OTHER' ? { otherMaterial: entry.otherMaterial } : {}),
      quantity: entry.quantity,
      unit: entry.unit,
      ...(entry.unit === 'OTHER' ? { otherUnit: entry.otherUnit } : {}),
      weightKg: entry.weightKg,
      volumeM3: entry.volumeM3,
    }))))
    documents.forEach((file) => body.append('supportingDocuments', file))
    try {
      await authenticatedUpload('/junkshop-reports', body, 'POST')
      setNotice('Junkshop monthly report recorded and added to Admin Reports.')
      setMaterials([{ ...EMPTY_MATERIAL_ENTRY }])
      setTruckId('')
      form.reset()
      await refresh()
    } catch (requestError) {
      setError(requestError.message || 'The junkshop report could not be saved.')
    } finally {
      setSaving(false)
    }
  }

  async function downloadDocument(attachment) {
    setError('')
    try {
      const file = await authenticatedDownload(`/attachments/${attachment.id}`)
      const url = URL.createObjectURL(file)
      const link = document.createElement('a')
      link.href = url
      link.download = attachment.originalName
      link.click()
      URL.revokeObjectURL(url)
    } catch (requestError) {
      setError(requestError.message || 'The supporting document could not be downloaded.')
    }
  }

  const selectedJunkshop = junkshops.find((shop) => shop.id === junkshopId)

  return (
    <div className="admin-stack">
      {error && <p className="admin-message admin-message--error" role="alert">{error}</p>}
      {notice && <p className="admin-message" role="status">{notice}</p>}
      <form className="admin-form admin-form--wide" onSubmit={createJunkshop}>
        <h3>Accredited junkshop details</h3>
        <div className="admin-junkshop-grid">
          <label>Junkshop name<input name="name" required maxLength="160" /></label>
          <label>Accreditation number<input name="accreditationNumber" required maxLength="80" /></label>
          <label>Business address<input name="address" required maxLength="300" /></label>
          <label>Contact person<input name="contactPerson" maxLength="120" /></label>
          <label>Contact number<input name="contactNumber" type="tel" maxLength="24" /></label>
        </div>
        <button className="admin-button">Save junkshop details</button>
      </form>

      <form className="admin-form admin-form--wide" onSubmit={submitReport}>
        <h3>Junkshop monthly recyclables recording</h3>
        <div className="admin-junkshop-grid">
          <label>Accredited junkshop
            <select value={junkshopId} onChange={(event) => setJunkshopId(event.target.value)} required>
              <option value="">Select a junkshop</option>
              {junkshops.map((shop) => <option key={shop.id} value={shop.id}>{shop.name} · {shop.accreditationNumber}</option>)}
            </select>
            <small>{selectedJunkshop ? `${selectedJunkshop.address}${selectedJunkshop.contactNumber ? ` · ${selectedJunkshop.contactNumber}` : ''}` : 'Register or select an active accredited junkshop.'}</small>
          </label>
          <label>Reporting month<input type="month" value={month} onChange={(event) => setMonth(event.target.value)} required /></label>
          <label>Collection truck (optional)
            <select value={truckId} onChange={(event) => setTruckId(event.target.value)}>
              <option value="">Not linked to a truck</option>
              {trucks.map((truck) => <option key={truck.id} value={truck.id}>{truck.truckId} · {truck.plateNumber}</option>)}
            </select>
          </label>
          <label>HOA / household (optional)<input name="householdAddress" maxLength="300" /></label>
        </div>
        {!junkshops.length && <p className="admin-message">Save an accredited junkshop above before submitting its monthly record.</p>}
        <div className="admin-material-entries">
          {materials.map((entry, index) => (
            <fieldset className="admin-material-row" key={index}>
              <legend>Material category {index + 1}</legend>
              <div className="admin-junkshop-grid">
                <label>Material
                  <select value={entry.category} onChange={(event) => updateMaterial(index, 'category', event.target.value)}>
                    {['PLASTIC', 'PAPER', 'METAL', 'GLASS', 'ELECTRONICS', 'BATTERY', 'TEXTILE', 'OTHER'].map((category) => <option key={category} value={category}>{category.replaceAll('_', ' ')}</option>)}
                  </select>
                </label>
                {entry.category === 'OTHER' && <label>Material description<input value={entry.otherMaterial} onChange={(event) => updateMaterial(index, 'otherMaterial', event.target.value)} required maxLength="80" /></label>}
                <label>Quantity<input type="number" min="0.01" step="0.01" value={entry.quantity} onChange={(event) => updateMaterial(index, 'quantity', event.target.value)} required /></label>
                <label>Quantity unit
                  <select value={entry.unit} onChange={(event) => updateMaterial(index, 'unit', event.target.value)}>
                    {['PIECE', 'KG', 'BAG', 'CRATE', 'OTHER'].map((unit) => <option key={unit} value={unit}>{unit.toLowerCase()}</option>)}
                  </select>
                </label>
                {entry.unit === 'OTHER' && <label>Other unit<input value={entry.otherUnit} onChange={(event) => updateMaterial(index, 'otherUnit', event.target.value)} required maxLength="20" /></label>}
                <label>Weight (kg)<input type="number" min="0.01" step="0.01" value={entry.weightKg} onChange={(event) => updateMaterial(index, 'weightKg', event.target.value)} required /></label>
                <label>Volume (m³)<input type="number" min="0" step="0.001" value={entry.volumeM3} onChange={(event) => updateMaterial(index, 'volumeM3', event.target.value)} required /></label>
              </div>
              {materials.length > 1 && <button type="button" className="admin-button admin-button--small admin-button--danger" onClick={() => removeMaterial(index)}>Remove category</button>}
            </fieldset>
          ))}
        </div>
        <div className="admin-actions">
          <button type="button" className="admin-button admin-button--small" onClick={addMaterial} disabled={materials.length >= 20}>Add material category</button>
        </div>
        <label>Notes (optional)<textarea name="notes" maxLength="1000" rows="3" /></label>
        <label>Receipts / supporting documents
          <input name="supportingDocuments" type="file" accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf" multiple required />
          <small>Attach 1–5 JPG, PNG, WebP, or PDF files. Maximum 8 MB each.</small>
        </label>
        <button className="admin-button" disabled={saving || !junkshops.length}>{saving ? 'Saving report…' : 'Save monthly report'}</button>
      </form>

      <section className="admin-stack" aria-labelledby="recent-junkshop-reports">
        <div className="admin-content-heading"><h3 id="recent-junkshop-reports">Recent junkshop reports</h3>{loading && <span role="status">Loading…</span>}</div>
        <div className="admin-record-list">
          {reports.map((report) => (
            <article key={report.id}>
              <div>
                <h3>{report.junkshop.name} · {report.referenceNo}</h3>
                <p>{new Date(report.reportMonth).toLocaleDateString(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' })} · {report.materials.length} material categories · {Number(report.materials.reduce((sum, item) => sum + Number(item.weightKg), 0)).toLocaleString()} kg</p>
                {report.truck && <small>{report.truck.truckId} · {report.truck.plateNumber}</small>}
                <div className="admin-document-links">
                  {report.attachments.map((attachment) => <button key={attachment.id} type="button" className="admin-link-button" onClick={() => downloadDocument(attachment)}>{attachment.originalName}</button>)}
                </div>
              </div>
            </article>
          ))}
          {!reports.length && !loading && <p>No junkshop reports have been recorded.</p>}
        </div>
      </section>
    </div>
  )
}

function VolumeTable({ title, rows, labelKey, kg }) {
  return (
    <section>
      <h3>{title}</h3>
      <div className="admin-table-wrap"><table className="admin-table">
        <thead><tr><th>{labelKey === 'address' ? 'Household address' : 'Truck'}</th><th>Total kg</th><th>Recyclables kg</th><th>Compost kg</th><th>Landfill kg</th><th>Reconciliation overage</th></tr></thead>
        <tbody>
          {rows.map((row) => <tr key={row.id || row.address || row.truckId}>
            <td>{row[labelKey]}{row.plateNumber && <small>{row.plateNumber}</small>}</td>
            <td>{kg(row.totalWasteKg)}</td><td>{kg(row.recyclablesKg)}</td><td>{kg(row.compostingKg)}</td><td>{kg(row.landfillKg)}</td>
            <td>{row.reconciliationExcessKg ? kg(row.reconciliationExcessKg) : '—'}</td>
          </tr>)}
          {!rows.length && <tr><td colSpan="6">No measured records match these filters.</td></tr>}
        </tbody>
      </table></div>
    </section>
  )
}

function Announcements({ announcements, onCreate, onUpdate, onDelete }) {
  async function submit(event) {
    event.preventDefault()
    const formElement = event.currentTarget
    const form = new FormData(formElement)
    const body = new FormData()
    for (const field of ['title', 'body', 'category']) body.append(field, form.get(field))
    if (form.get('publish')) body.append('publishedAt', new Date().toISOString())
    if (form.get('startsAt')) body.append('startsAt', new Date(form.get('startsAt')).toISOString())
    if (form.get('location')) body.append('location', form.get('location'))
    const image = form.get('image')
    if (image instanceof File && image.size) body.append('image', image)
    const saved = await onCreate(body)
    if (saved) formElement.reset()
  }

  return (
    <div className="admin-stack">
      <form className="admin-form admin-form--wide admin-announcement-form" onSubmit={submit}>
        <label>Title<input name="title" required maxLength="160" /></label>
        <label>Content type
          <select name="category" defaultValue="ANNOUNCEMENT">
            <option value="COMMUNITY_EVENT">Community event</option>
            <option value="ACTIVITY_SCHEDULE">Activity schedule</option>
            <option value="GREETING">Greeting</option>
            <option value="ANNOUNCEMENT">Announcement</option>
            <option value="MEMO">Memo</option>
            <option value="CITY_ORDINANCE">City ordinance</option>
            <option value="BARANGAY_ORDINANCE">Barangay ordinance</option>
            <option value="RA_9003">RA 9003</option>
          </select>
        </label>
        <label>Content<textarea name="body" required maxLength="4000" rows="4" /></label>
        <label>Activity date and time<input name="startsAt" type="datetime-local" /></label>
        <label>Location<input name="location" maxLength="300" /></label>
        <label>Event image<input name="image" type="file" accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp" /></label>
        <label className="admin-checkbox"><input type="checkbox" name="publish" /> Publish immediately</label>
        <button className="admin-button">Create announcement</button>
      </form>
      <div className="admin-record-list">
        {announcements.map((item) => (
          <article key={item.id}>
            <div>
              <h3>{item.title}</h3><p>{item.category?.replaceAll('_', ' ')}</p><p>{item.body}</p>
              {item.image && item.publishedAt && <img className="admin-announcement-image" src={publicAssetUrl(`/attachments/${item.image.id}`)} alt="" loading="lazy" />}
              {item.image && !item.publishedAt && <small>Image will appear in the Community feed when published.</small>}
              <small>{item.publishedAt ? `Published ${new Date(item.publishedAt).toLocaleString()}` : 'Draft'}{item.startsAt ? ` · ${new Date(item.startsAt).toLocaleString()}` : ''}{item.location ? ` · ${item.location}` : ''}</small>
            </div>
            <div className="admin-actions">
              <button className="admin-button admin-button--small" onClick={() => onUpdate(item.id, { publishedAt: item.publishedAt ? null : new Date().toISOString() })}>{item.publishedAt ? 'Unpublish' : 'Publish'}</button>
              <button className="admin-button admin-button--small admin-button--danger" onClick={() => onDelete(item.id)}>Delete</button>
            </div>
          </article>
        ))}
        {!announcements.length && <p>No announcements yet.</p>}
      </div>
    </div>
  )
}

function PersonnelManagement({ personnel, onCreate, onUpdate }) {
  async function create(event) {
    event.preventDefault()
    const formElement = event.currentTarget
    const form = new FormData(formElement)
    const saved = await onCreate({
      fullName: form.get('fullName'),
      position: form.get('position') || null,
    })
    if (saved) formElement.reset()
  }

  return (
    <div className="admin-stack">
      <form className="admin-form admin-form--wide" onSubmit={create}>
        <h3>Add employee/personnel</h3>
        <label>Full name<input name="fullName" required minLength="2" maxLength="120" /></label>
        <label>Position or team<input name="position" maxLength="120" /></label>
        <button className="admin-button">Add personnel</button>
      </form>
      <div className="admin-record-list">
        {personnel.map((person) => (
          <PersonnelEditor key={person.id} person={person} onUpdate={onUpdate} />
        ))}
        {!personnel.length && <p>No personnel records yet.</p>}
      </div>
    </div>
  )
}

function PersonnelEditor({ person, onUpdate }) {
  async function submit(event) {
    event.preventDefault()
    const formElement = event.currentTarget
    const form = new FormData(formElement)
    await onUpdate(person.id, {
      fullName: form.get('fullName'),
      position: form.get('position') || null,
      isActive: form.get('isActive') === 'on',
    })
  }

  return (
    <form className="admin-personnel-editor" onSubmit={submit}>
      <label>Name<input name="fullName" defaultValue={person.fullName} required minLength="2" maxLength="120" /></label>
      <label>Position or team<input name="position" defaultValue={person.position || ''} maxLength="120" /></label>
      <label className="admin-checkbox"><input type="checkbox" name="isActive" defaultChecked={person.isActive} /> Active for dispatch</label>
      <button className="admin-button admin-button--small">Save</button>
    </form>
  )
}

function UserRoleManagement({
  users,
  currentUserId,
  canManageRoles,
  canSetPasswords,
  canDeleteAccounts,
  onSave,
  onSetPassword,
  onDelete,
}) {
  return (
    <div className="admin-stack">
      <p className="admin-message">
        {canManageRoles
          ? 'Manage registered accounts. Super-admin accounts and your own account are protected; account deletion may be blocked when operational records must be retained.'
          : 'User accounts are read-only here. Only Super Admins can delete accounts, change passwords, or change user roles.'}
      </p>
      <div className="admin-table-wrap"><table className="admin-table">
        <thead><tr><th>User account</th><th>Status</th><th>Assigned role</th>{canSetPasswords && <th>Password</th>}{canDeleteAccounts && <th>Account</th>}<th>Created</th></tr></thead>
        <tbody>{users.map((account) => (
          <tr key={account.id}>
            <td>{account.fullName}<small>{account.email}</small></td>
            <td>{account.status}</td>
            <td>
              {!canManageRoles || account.role === 'SUPER_ADMIN' || account.id === currentUserId
                ? account.role.replaceAll('_', ' ')
                : <RoleEditor user={account} onSave={onSave} />}
            </td>
            {canSetPasswords && (
              <td>
                {account.role === 'SUPER_ADMIN' || account.id === currentUserId
                  ? 'Protected'
                  : <PasswordResetEditor user={account} onSave={onSetPassword} />}
              </td>
            )}
            {canDeleteAccounts && (
              <td>
                {account.role === 'SUPER_ADMIN' || account.id === currentUserId
                  ? 'Protected'
                  : <button
                      type="button"
                      className="admin-button admin-button--small admin-button--danger"
                      onClick={() => {
                        if (window.confirm(`Permanently delete the account for ${account.fullName}? This cannot be undone.`)) {
                          onDelete(account.id)
                        }
                      }}
                    >
                      Delete account
                    </button>}
              </td>
            )}
            <td>{account.createdAt ? new Date(account.createdAt).toLocaleDateString() : '—'}</td>
          </tr>
        ))}</tbody>
      </table></div>
      {!users.length && <p>No user accounts found.</p>}
    </div>
  )
}

function PasswordResetEditor({ user, onSave }) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function submit(event) {
    event.preventDefault()
    const formElement = event.currentTarget
    const form = new FormData(formElement)
    const newPassword = form.get('newPassword')
    if (newPassword !== form.get('confirmPassword')) {
      setError('The temporary passwords do not match.')
      setNotice('')
      return
    }
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const saved = await onSave(user.id, newPassword)
      if (saved) {
        formElement.reset()
        setNotice('Temporary password set; change required at sign-in.')
      }
    } catch (requestError) {
      setError(requestError.message || 'Password could not be changed.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="admin-password-reset" onSubmit={submit}>
      <input name="newPassword" type="password" minLength="12" maxLength="128" autoComplete="new-password" placeholder="Temporary password" required aria-label={`Temporary password for ${user.fullName}`} />
      <input name="confirmPassword" type="password" minLength="12" maxLength="128" autoComplete="new-password" placeholder="Confirm password" required aria-label={`Confirm temporary password for ${user.fullName}`} />
      <button className="admin-button admin-button--small" disabled={saving}>{saving ? 'Saving…' : 'Set password'}</button>
      {error && <small className="admin-message--error" role="alert">{error}</small>}
      {notice && <small role="status">{notice}</small>}
    </form>
  )
}

function RoleEditor({ user, onSave }) {
  const [role, setRole] = useState(user.role)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function submit(event) {
    event.preventDefault()
    if (role === user.role) return
    setSaving(true)
    setError('')
    try {
      const saved = await onSave(user.id, role)
      if (!saved) setRole(user.role)
    } catch (saveError) {
      setError(saveError.message || 'Role could not be updated.')
      setRole(user.role)
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="admin-role-form" onSubmit={submit}>
      <select value={role} onChange={(event) => setRole(event.target.value)} aria-label={`Role for ${user.fullName}`}>
        <option value="RESIDENT">Resident</option>
        <option value="ADMIN">Admin</option>
      </select>
      <button className="admin-button admin-button--small" disabled={saving || role === user.role}>{saving ? 'Saving…' : 'Save role'}</button>
      {error && <small role="alert">{error}</small>}
    </form>
  )
}
export default AdminPortal
