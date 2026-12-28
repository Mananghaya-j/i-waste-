import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import FleetManagement from '../components/FleetManagement.jsx'
import AdminDataTable from '../components/AdminDataTable.jsx'
import AdminCommunityFeedback from '../components/AdminCommunityFeedback.jsx'
import { authenticatedDownload, authenticatedEventStream, authenticatedRequest, authenticatedUpload, publicAssetUrl } from '../services/authApi.js'
import { useAuth } from '../hooks/useAuth.js'
import { enterResidentView } from '../utils/adminResidentView.js'
import ModalDialog from '../components/ModalDialog.jsx'
import AppStartupLoader from '../components/AppStartupLoader.jsx'
import { paginatedData } from '../utils/apiResponse.js'
import brandLogo from '../assets/i-WASTE-logo.svg'
import '../styles/admin.css'
import '../styles/auth.css'

const requestCollections = [
  ['all', 'Show all service requests'],
  ['pickup-requests', 'Pickup requests'],
  ['tree-requests', 'Tree requests'],
  ['waterway-requests', 'Waterway requests'],
  ['environmental-reports', 'Environmental reports'],
  ['recyclables-requests', 'Recyclables'],
]
const serviceRequestCollections = requestCollections.filter(([value]) => value !== 'all')
const notificationCollections = {
  PickupRequest: 'pickup-requests',
  TreeRequest: 'tree-requests',
  WaterwayRequest: 'waterway-requests',
  EnvironmentalReport: 'environmental-reports',
  RecyclablesRequest: 'recyclables-requests',
}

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
  ['OPERATIONS', ['fleet']],
  ['COMMUNITY', ['announcements']],
  ['REPORTING', ['reports', 'analytics', 'junkshop']],
  ['ADMINISTRATION', ['users']],
]

function ConfirmationDialog({ title, message, confirmLabel, onCancel, onConfirm, danger = false }) {
  const titleId = useId()
  const messageId = `${titleId}-message`
  return (
    <ModalDialog titleId={titleId} descriptionId={messageId} onClose={onCancel} className="app-modal--admin-confirm">
      <div className="admin-announcement-dialog admin-confirm-dialog">
        <p className="admin-request-dialog__overline">Confirm action</p>
        <h2 id={titleId}>{title}</h2>
        <p id={messageId} className="admin-confirm-dialog__message">{message}</p>
        <div className="admin-actions admin-confirm-dialog__actions">
          <button type="button" className="admin-button admin-button--quiet-dark" onClick={onCancel}>Cancel</button>
          <button type="button" className={`admin-button${danger ? ' admin-button--danger' : ''}`} onClick={onConfirm}>{confirmLabel}</button>
        </div>
      </div>
    </ModalDialog>
  )
}
const operationalSections = new Set(['dashboard', 'schedule', 'fleet'])
const currentMonth = () => {
  const date = new Date()
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}

const adminNavIcons = {
  dashboard: <><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></>,
  requests: <><path d="M5 4h14v16H5z" /><path d="M8 8h8M8 12h8M8 16h5" /></>,
  schedule: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  fleet: <><path d="M3 7h12v11H3zM15 11h4l2 3v4h-6z" /><circle cx="7" cy="19" r="1.5" /><circle cx="18" cy="19" r="1.5" /></>,
  announcements: <><path d="M4 11v2l13 5V6zM4 11H2v2h2M8 15l2 5h3l-2-4" /><path d="M20 9v6" /></>,
  personnel: <><circle cx="9" cy="8" r="3" /><path d="M3 20v-2a6 6 0 0 1 12 0v2M16 5a3 3 0 0 1 0 6M18 14a5 5 0 0 1 4 5v1" /></>,
  reports: <><path d="M4 4h16v16H4zM8 8h8M8 12h8M8 16h5" /></>,
  analytics: <><path d="M4 20V11h4v9M10 20V4h4v16M16 20v-7h4v7" /></>,
  junkshop: <><path d="M3 7h18v14H3zM3 7l2-4h14l2 4M8 11h8M8 15h8" /></>,
  users: <><circle cx="9" cy="8" r="3" /><path d="M3 20v-2a6 6 0 0 1 12 0v2M16 8h5M18.5 5.5v5" /></>,
}

function AdminNavIcon({ section }) {
  return <svg className="admin-nav-icon" viewBox="0 0 24 24" aria-hidden="true">{adminNavIcons[section]}</svg>
}

function summarizeRecyclableMaterials(materials) {
  if (!Array.isArray(materials)) return ''
  return materials.map((material) => {
    const name = material.materialType === 'Other' ? material.otherMaterialType : material.materialType
    return `${name || 'Other'} (${Number(material.volumeLiters).toLocaleString()} L)`
  }).join(', ')
}

function RequestTable({ requests, collection, onUpdate, canUpdateStatus, investigators, trucks, personnel, error, saving, serverPagination }) {
  const [selectedRequest, setSelectedRequest] = useState(null)

  async function saveRequest(event) {
    const requestCollection = selectedRequest.requestCollection || collection
    const saved = await onUpdate(event, requestCollection, selectedRequest)
    if (saved) setSelectedRequest(null)
  }

  const selectedCollection = selectedRequest?.requestCollection || collection
  const serviceLabel = (requestCollection) =>
    requestCollections.find(([value]) => value === requestCollection)?.[1] || 'Service request'
  const requestDetails = (request) => summarizeRecyclableMaterials(request.materials) ||
    request.hazardDescription || request.description || request.issueType || request.materialType || request.category || request.type || 'Service request'
  const columns = [
    {
      id: 'reference', name: 'Reference', sortable: true, minWidth: '150px',
      selector: (request) => request.referenceNo,
      cell: (request) => <><button className="admin-request-reference" type="button" onClick={() => setSelectedRequest(request)}>{request.referenceNo}</button><small>{request.anonymous ? 'Anonymous' : request.fullName || 'Name not provided'}</small></>,
    },
    { id: 'service', name: 'Service', sortable: true, minWidth: '145px', selector: (request) => serviceLabel(request.requestCollection || collection) },
    {
      id: 'request', name: 'Request', grow: 2, minWidth: '200px', sortable: true,
      selector: (request) => request.location || request.pickupAddress || request.address || requestDetails(request),
      cell: (request) => <>{request.location || request.pickupAddress || request.address || requestDetails(request)}{request.materials?.length > 0 && <small>{summarizeRecyclableMaterials(request.materials)}</small>}<small>{request.contactNumber || request.email || ''}</small></>,
    },
    { id: 'submitted', name: 'Submitted', sortable: true, minWidth: '150px', selector: (request) => new Date(request.createdAt).getTime(), cell: (request) => new Date(request.createdAt).toLocaleString() },
    { id: 'status', name: 'Status', sortable: true, minWidth: '130px', selector: (request) => request.status, cell: (request) => <span className={`admin-status-badge admin-status-badge--${statusTone(request)}`}>{request.status.replaceAll('_', ' ')}</span> },
    { id: 'actions', name: 'Action', width: '115px', cell: (request) => <button className="admin-button admin-button--small" type="button" onClick={() => setSelectedRequest(request)}>Manage</button>, ignoreRowClick: true },
  ]

  return (
    <>
      <AdminDataTable
        columns={columns}
        data={requests.map((request) => ({ ...request, tableRowKey: `${request.requestCollection || collection}-${request.id}` }))}
        keyField="tableRowKey"
        emptyTitle="No requests found"
        emptyDetail="Requests matching your filters will appear here."
        defaultSortFieldId="submitted"
        defaultSortAsc={false}
        serverPagination={serverPagination}
      />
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
              <div><dt>Request details</dt><dd>{requestDetails(selectedRequest)}</dd></div>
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
                {selectedCollection === 'recyclables-requests' && (
                  <label className="admin-personnel-field">Total sale amount (PHP, optional)
                    <input
                      name="salePricePhp"
                      type="number"
                      min="0"
                      max="99999999.99"
                      step="0.01"
                      defaultValue={selectedRequest.salePricePhp ?? ''}
                      placeholder="Leave blank if no price is set"
                    />
                    <small>This is the total amount for the recyclable request, not a per-kilogram rate.</small>
                  </label>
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
  const location = useLocation()
  const navigate = useNavigate()
  const superAdmin = user?.role === 'SUPER_ADMIN'
  const isAdministrator = ['ADMIN', 'SUPER_ADMIN'].includes(user?.role)
  const [section, setSection] = useState('dashboard')
  const [navOpen, setNavOpen] = useState(false)
  const [collection, setCollection] = useState('all')
  const [requestStatusFilter, setRequestStatusFilter] = useState('all')
  const [requestDateFilter, setRequestDateFilter] = useState('')
  const [requestFiltersOpen, setRequestFiltersOpen] = useState(true)
  const [page, setPage] = useState(1)
  const [tableRowsPerPage, setTableRowsPerPage] = useState(50)
  const [personnelOpen, setPersonnelOpen] = useState(false)
  const [profileMenuOpen, setProfileMenuOpen] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const [result, setResult] = useState(null)
  const [investigators, setInvestigators] = useState([])
  const [trucks, setTrucks] = useState([])
  const [personnel, setPersonnel] = useState([])
  const [dashboardRequests, setDashboardRequests] = useState([])
  const [notifications, setNotifications] = useState([])
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [communityFeedbackModalOpen, setCommunityFeedbackModalOpen] = useState(false)
  const [communityFeedbackRefreshKey, setCommunityFeedbackRefreshKey] = useState(0)
  const [markingAllNotificationsRead, setMarkingAllNotificationsRead] = useState(false)
  const [notificationError, setNotificationError] = useState('')
  const [notificationConnection, setNotificationConnection] = useState('connecting')
  const [notificationDataUserId, setNotificationDataUserId] = useState(null)
  const [incomingNotification, setIncomingNotification] = useState(null)
  const [profilePhoto, setProfilePhoto] = useState(null)
  const [operationsError, setOperationsError] = useState('')
  const [loading, setLoading] = useState(false)
  const [startupLoading, setStartupLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [liveNow, setLiveNow] = useState(() => new Date())
  const visibleSection = section
  const sectionRef = useRef('dashboard')
  const seenNotificationIds = useRef(new Set())
  const profileMenuRef = useRef(null)

  useEffect(() => {
    if (!profileMenuOpen) return undefined
    const closeOnOutsideClick = (event) => {
      if (!profileMenuRef.current?.contains(event.target)) setProfileMenuOpen(false)
    }
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') setProfileMenuOpen(false)
    }
    document.addEventListener('pointerdown', closeOnOutsideClick)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [profileMenuOpen])

  useEffect(() => {
    const clockInterval = window.setInterval(() => setLiveNow(new Date()), 15_000)
    return () => window.clearInterval(clockInterval)
  }, [])

  const receiveNotification = useCallback((notification) => {
    if (!notification || typeof notification.id !== 'string') {
      throw new Error('The live notification payload is invalid.')
    }

    const isNew = !seenNotificationIds.current.has(notification.id)
    seenNotificationIds.current.add(notification.id)
    setNotifications((current) => {
      const byId = new Map(current.map((item) => [item.id, item]))
      byId.set(notification.id, notification)
      return [...byId.values()]
        .sort((left, right) => new Date(right.createdAt) - new Date(left.createdAt))
        .slice(0, 20)
    })
    if (isNew && notification.type === 'ADMIN_ALERT') {
      setIncomingNotification(notification)
      if (notification.entityType === 'CommunityFeedback') {
        setCommunityFeedbackRefreshKey((current) => current + 1)
      }
    }
  }, [])

  useEffect(() => {
    seenNotificationIds.current = new Set()
    if (!isAdministrator || !user?.id) return undefined

    let active = true
    authenticatedRequest('/notifications?page=1&limit=20')
      .then((value) => {
        if (!active) return
        const records = paginatedData(value, 'notifications').data
        records.forEach((item) => seenNotificationIds.current.add(item.id))
        setNotifications(records)
        setIncomingNotification(null)
        setNotificationError('')
        setNotificationDataUserId(user.id)
      })
      .catch((requestError) => {
        if (active) {
          setNotifications([])
          setIncomingNotification(null)
          setNotificationError(requestError.message || 'Notifications are unavailable.')
          setNotificationDataUserId(user.id)
        }
      })
    return () => { active = false }
  }, [isAdministrator, user?.id])

  useEffect(() => {
    if (!isAdministrator || !user?.id || notificationDataUserId !== user.id) return undefined

    let active = true
    let retryTimer
    let retryDelay = 1000
    let connectionController

    const connect = async () => {
      connectionController = new AbortController()
      try {
        const stream = await authenticatedEventStream('/notifications/stream', {
          signal: connectionController.signal,
        })
        if (!active) return
        setNotificationConnection('live')
        retryDelay = 1000
        const reader = stream.getReader()
        const decoder = new TextDecoder()
        let buffer = ''

        while (active) {
          const { value, done } = await reader.read()
          if (done) throw new Error('The live notification connection closed.')
          buffer += decoder.decode(value, { stream: true })
          if (buffer.length > 65536) throw new Error('The live notification event exceeded its size limit.')
          let boundary
          while ((boundary = buffer.indexOf('\n\n')) !== -1) {
            const frame = buffer.slice(0, boundary)
            buffer = buffer.slice(boundary + 2)
            let eventType = 'message'
            const data = []
            for (const line of frame.split(/\r?\n/)) {
              if (line.startsWith('event:')) eventType = line.slice(6).trim()
              else if (line.startsWith('data:')) data.push(line.slice(5).trimStart())
            }
            if (eventType === 'notification' && data.length) {
              receiveNotification(JSON.parse(data.join('\n')))
            } else if (eventType === 'stream-error') {
              throw new Error('Live notifications are temporarily unavailable.')
            }
          }
        }
      } catch (streamError) {
        if (!active || streamError?.name === 'AbortError') return
        setNotificationConnection('reconnecting')
      } finally {
        connectionController.abort()
        if (active) {
          retryTimer = window.setTimeout(connect, retryDelay)
          retryDelay = Math.min(retryDelay * 2, 30000)
        }
      }
    }

    connect()
    return () => {
      active = false
      window.clearTimeout(retryTimer)
      connectionController?.abort()
    }
  }, [isAdministrator, notificationDataUserId, receiveNotification, user?.id])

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
    const requestQuery = new URLSearchParams({ page: String(page), limit: String(tableRowsPerPage) })
    const allRequestsQuery = new URLSearchParams({ page: '1', limit: '100' })
    if (requestStatusFilter !== 'all') {
      requestQuery.set('status', requestStatusFilter)
      allRequestsQuery.set('status', requestStatusFilter)
    }
    if (requestDateFilter) {
      requestQuery.set('date', requestDateFilter)
      allRequestsQuery.set('date', requestDateFilter)
    }
    const endpoints = {
      dashboard: '/dashboard/stats',
      schedule: '/dashboard/stats',
      fleet: '/dashboard/stats',
      requests: collection === 'all' ? null : `/${collection}?${requestQuery}`,
      announcements: `/announcements/manage?page=${page}&limit=${tableRowsPerPage}`,
      users: `/users/roles?page=${page}&limit=${tableRowsPerPage}`,
    }
    if (!endpoints[visibleSection] && !(visibleSection === 'requests' && collection === 'all')) return
    setLoading(true)
    setError('')
    try {
      const request = visibleSection === 'requests' && collection === 'all'
        ? Promise.all(serviceRequestCollections.map(([requestCollection]) =>
            authenticatedRequest(`/${requestCollection}?${allRequestsQuery}`),
          ))
        : authenticatedRequest(endpoints[visibleSection])
      const investigatorRequest = visibleSection === 'requests' && ['environmental-reports', 'all'].includes(collection)
        ? authenticatedRequest('/investigators')
        : Promise.resolve({ data: [] })
      const personnelRequest = ['requests', 'users'].includes(visibleSection)
        ? authenticatedRequest('/personnel')
        : Promise.resolve({ data: [] })
      const truckRequest = visibleSection === 'requests' && ['pickup-requests', 'recyclables-requests', 'all'].includes(collection)
        ? authenticatedRequest('/trucks?limit=100')
        : Promise.resolve({ data: [] })
      const operationsRequest = operationalSections.has(visibleSection)
        ? Promise.allSettled(operationSources.map(({ path }) => authenticatedRequest(`${path}?page=1&limit=100`)))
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
        const requestResults = operationsData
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
          setOperationsError(unavailableSources.length
            ? `Live data unavailable for ${unavailableSources.join(', ')}.`
            : '')
        } else {
          setDashboardRequests([])
          setOperationsError('')
        }
      }
    } catch (requestError) {
      setError(requestError.message || 'Unable to load administration data.')
    } finally {
      setLoading(false)
      setStartupLoading(false)
    }
  }, [collection, isAdministrator, page, requestDateFilter, requestStatusFilter, tableRowsPerPage, user, visibleSection])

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
  if (user.role === 'GUIDE') return <Navigate to="/guide" replace />
  if (!['ADMIN', 'SUPER_ADMIN'].includes(user.role)) return <Navigate to="/" replace />
  if (user.role === 'ADMIN' && location.pathname.startsWith('/super-admin')) return <Navigate to="/admin" replace />
  if (superAdmin && location.pathname === '/admin') return <Navigate to="/super-admin" replace />
  if (startupLoading) return <AppStartupLoader message="Loading administration data…" />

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

  async function signOutFromAdmin() {
    setSigningOut(true)
    let logoutError = ''
    try {
      await logout()
    } catch (requestError) {
      logoutError = requestError instanceof Error ? requestError.message : 'Unable to end your session.'
    }
    setProfileMenuOpen(false)
    navigate('/', { replace: true, state: logoutError ? { logoutError } : null })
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
    if (requestCollection === 'recyclables-requests') body.append('salePricePhp', formData.get('salePricePhp') || '')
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
    for (const field of ['from', 'to']) {
      const value = form.get(field)
      if (value) query.set(field, value)
    }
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
    ['announcements', 'Announcements', isAdministrator],
    ['reports', 'Reports', canManageReports],
    ['analytics', 'Analytics', canManageReports],
    ['junkshop', 'Junkshop reporting', canManageReports],
    ['users', 'Users', true],
  ]
  const hasCurrentNotificationData = Boolean(user?.id && notificationDataUserId === user.id)
  const visibleNotifications = hasCurrentNotificationData ? notifications : []
  const visibleIncomingNotification = hasCurrentNotificationData ? incomingNotification : null
  const unreadNotificationCount = visibleNotifications.filter((item) => !item.readAt).length
  const notificationConnectionLabel = (hasCurrentNotificationData ? {
    connecting: 'Connecting to live updates…',
    live: 'Live updates on',
    reconnecting: 'Reconnecting to live updates…',
    unavailable: 'Live updates unavailable',
  } : { connecting: 'Connecting to live updates…' })[notificationConnection]
  const selectSection = (key) => {
    if (sectionRef.current === key) return
    sectionRef.current = key
    setSection(key)
    if (key !== 'dashboard') setCommunityFeedbackModalOpen(false)
    setNavOpen(false)
    setRequestFiltersOpen(false)
    setPage(1)
    setResult(null)
    setError('')
    setNotice('')
  }

  async function openNotification(notification) {
    let markReadError = ''
    if (!notification.readAt) {
      try {
        await authenticatedRequest(`/notifications/${notification.id}/read`, { method: 'PATCH' })
        const readAt = new Date().toISOString()
        setNotifications((current) => current.map((item) => item.id === notification.id ? { ...item, readAt } : item))
      } catch (requestError) {
        markReadError = requestError.message || 'The notification could not be marked as read.'
      }
    }
    setIncomingNotification(null)
    setNotificationsOpen(false)
    const requestCollection = notificationCollections[notification.entityType]
    if (requestCollection) {
      setCollection(requestCollection)
      setPage(1)
      selectSection('requests')
    } else if (notification.entityType === 'CommunityFeedback') {
      selectSection('dashboard')
      setCommunityFeedbackModalOpen(true)
    } else {
      selectSection(notification.entityType === 'Truck' ? 'fleet' : 'dashboard')
    }
    if (markReadError) setError(markReadError)
  }

  async function markAllNotificationsRead() {
    if (!unreadNotificationCount || markingAllNotificationsRead) return
    setMarkingAllNotificationsRead(true)
    setNotificationError('')
    try {
      await authenticatedRequest('/notifications/read-all', { method: 'PATCH' })
      const readAt = new Date().toISOString()
      setNotifications((current) => current.map((item) => item.readAt ? item : { ...item, readAt }))
      setIncomingNotification((current) => current ? { ...current, readAt } : null)
    } catch (requestError) {
      setNotificationError(requestError.message || 'Notifications could not be marked as read.')
    } finally {
      setMarkingAllNotificationsRead(false)
    }
  }

  return (
    <div className="admin-portal">
      <header className="admin-header">
        <div className="admin-header-brand">
          <img className="admin-header-logo" src={brandLogo} alt="i-WASTE" />
          <div className="admin-header-title"><h1>Dashboard</h1></div>
        </div>
        <div className="admin-identity">
          <div className="admin-notification-control">
            <button
              type="button"
              className="admin-alert-button"
              aria-label={`${unreadNotificationCount} unread notifications`}
              aria-expanded={notificationsOpen}
              aria-controls="admin-notification-panel"
              title="Open notifications"
              onClick={() => setNotificationsOpen((open) => !open)}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" />
              </svg>
              {unreadNotificationCount > 0 && <span className="admin-alert-count">{unreadNotificationCount > 99 ? '99+' : unreadNotificationCount}</span>}
            </button>
            {notificationsOpen && (
              <section className="admin-notification-panel" id="admin-notification-panel" aria-label="Recent notifications">
                <div className="admin-notification-panel__heading">
                  <strong>Notifications</strong><span>{unreadNotificationCount} unread</span>
                </div>
                {unreadNotificationCount > 0 && (
                  <button
                    type="button"
                    className="admin-notification-mark-all"
                    onClick={markAllNotificationsRead}
                    disabled={markingAllNotificationsRead}
                  >
                    {markingAllNotificationsRead ? 'Marking as read…' : 'Mark all as read'}
                  </button>
                )}
                <p className={`admin-notification-connection is-${notificationConnection}`} role="status" aria-live="polite">
                  {notificationConnectionLabel}
                </p>
                {hasCurrentNotificationData && notificationError && <p className="admin-notification-error" role="alert">{notificationError}</p>}
                {visibleNotifications.length ? visibleNotifications.map((item) => (
                  <button
                    className={`admin-notification-item${item.readAt ? '' : ' is-unread'}`}
                    type="button"
                    key={item.id}
                    onClick={() => openNotification(item)}
                  >
                    <span className="admin-notification-item__title">{item.title}</span>
                    <span>{item.message}</span>
                    <time dateTime={item.createdAt}>{formatActivityTime(item.createdAt)}</time>
                  </button>
                )) : <p className="admin-notification-empty">No service requests or alerts yet.</p>}
              </section>
            )}
          </div>
          <Link
            className="admin-home-button"
            to="/"
            aria-label="Go to resident home"
            title="Resident home"
            onClick={enterResidentView}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 10 9-7 9 7M5.5 9v11h13V9M9 20v-6h6v6" /></svg>
          </Link>
          <div className="admin-profile-menu-wrap" ref={profileMenuRef}>
            <button type="button" className="admin-profile-trigger" aria-haspopup="menu" aria-expanded={profileMenuOpen} aria-controls="admin-profile-menu" aria-label={`Account menu for ${user.fullName}`} onClick={() => setProfileMenuOpen((open) => !open)}>
              <span className="admin-profile-avatar" aria-hidden="true">
                {user.profilePhotoAvailable && profilePhoto?.userId === user.id
                  ? <img src={profilePhoto.url} alt="" />
                  : user.fullName?.trim().charAt(0).toUpperCase() || "A"}
              </span>
              <span className="admin-profile-name">{user.fullName}</span>
              <svg className="admin-profile-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
            </button>
            {profileMenuOpen && <div className="admin-profile-menu" id="admin-profile-menu" role="menu">
              <div className="admin-profile-menu__identity"><strong>{user.fullName}</strong><span>{user.email}</span></div>
              <Link className="admin-profile-menu__item" role="menuitem" to="/profile" state={{ backgroundLocation: location }} onClick={() => setProfileMenuOpen(false)}>Profile</Link>
              <button className="admin-profile-menu__item admin-profile-menu__item--logout" role="menuitem" type="button" onClick={signOutFromAdmin} disabled={signingOut}>{signingOut ? "Logging out…" : "Log out"}</button>
            </div>}
          </div>
        </div>
      </header>
      {visibleIncomingNotification && (
        <div className="admin-notification-toast" role="status" aria-live="polite">
          <div><strong>{visibleIncomingNotification.title}</strong><span>{visibleIncomingNotification.message}</span></div>
          <button type="button" onClick={() => openNotification(visibleIncomingNotification)}>Review</button>
          <button type="button" className="admin-notification-toast__close" aria-label="Dismiss notification" onClick={() => setIncomingNotification(null)}>×</button>
        </div>
      )}
      <div className="admin-shell">
        <button
          className="admin-mobile-menu-toggle"
          type="button"
          aria-expanded={navOpen}
          aria-controls="admin-sidebar"
          onClick={() => setNavOpen((open) => !open)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            {navOpen
              ? <path d="m6 6 12 12M18 6 6 18" />
              : <path d="M4 6h16M4 12h16M4 18h16" />}
          </svg>
          <span>Menu</span>
          <strong>{navigation.find(([key]) => key === visibleSection)?.[1]}</strong>
          <span className="admin-mobile-menu-chevron" aria-hidden="true">{navOpen ? '−' : '+'}</span>
        </button>
        <nav id="admin-sidebar" className={`admin-sidebar${navOpen ? ' is-open' : ''}`} aria-label="Administration">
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
                    <AdminNavIcon section={sectionKey} />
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
              <time className="admin-content-description" dateTime={liveNow.toISOString()}>
                {new Intl.DateTimeFormat(undefined, {
                  weekday: 'short', month: 'short', day: 'numeric', year: 'numeric',
                  hour: 'numeric', minute: '2-digit',
                }).format(liveNow).toUpperCase()}
              </time>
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
              communityFeedbackOpen={communityFeedbackModalOpen}
              onOpenCommunityFeedback={() => setCommunityFeedbackModalOpen(true)}
              onCloseCommunityFeedback={() => setCommunityFeedbackModalOpen(false)}
              communityFeedbackRefreshKey={communityFeedbackRefreshKey}
            />
          )}
          {visibleSection === 'requests' && (
            <>
              <div className={`admin-request-filter-bar${requestFiltersOpen ? '' : ' is-collapsed'}`} role="group" aria-label="Filter service requests">
                <button
                  type="button"
                  className="admin-request-filter-toggle"
                  aria-label={requestFiltersOpen ? 'Hide filters' : 'Show filters'}
                  title={requestFiltersOpen ? 'Hide filters' : 'Show filters'}
                  aria-expanded={requestFiltersOpen}
                  aria-controls="admin-request-filter-controls"
                  onClick={() => setRequestFiltersOpen((open) => !open)}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16l-6.25 7.1v5.8l-3.5 1.9v-7.7z" /></svg>
                  {requestFiltersOpen && <><span>Filters</span><svg className="admin-request-filter-toggle__chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg></>}
                </button>
                <div className="admin-request-filter-controls" id="admin-request-filter-controls" hidden={!requestFiltersOpen}>
                  <label><span>Request type:</span><select value={collection} onChange={(event) => { setCollection(event.target.value); setPage(1) }}>
                    {requestCollections.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select></label>
                  <label><span>Status:</span><select value={requestStatusFilter} onChange={(event) => { setRequestStatusFilter(event.target.value); setPage(1) }}>
                    <option value="all">All</option>
                    {requestStatuses.map((statusValue) => <option key={statusValue} value={statusValue}>{statusValue.replaceAll('_', ' ')}</option>)}
                  </select></label>
                  <label><span>Date:</span><input type="date" value={requestDateFilter} onChange={(event) => { setRequestDateFilter(event.target.value); setPage(1) }} /></label>
                </div>
              </div>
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
                serverPagination={collection !== 'all' && result?.pagination ? {
                  page: result.pagination.page,
                  totalRows: result.pagination.total,
                  perPage: tableRowsPerPage,
                  onPageChange: setPage,
                  onRowsPerPageChange: (nextPageSize) => { setTableRowsPerPage(nextPageSize); setPage(1) },
                } : undefined}
              />
            </>
          )}
          {visibleSection === 'reports' && <ReportSection onDownload={downloadReport} />}
          {visibleSection === 'analytics' && <AnalyticsDashboard />}
          {visibleSection === 'junkshop' && <JunkshopReporting />}
          {visibleSection === 'schedule' && <CollectionSchedule requests={dashboardRequests} error={operationsError} />}
          {visibleSection === 'fleet' && <FleetSection data={result?.data} error={operationsError} />}
          {visibleSection === 'announcements' && (
            <>
              <Announcements
                announcements={result?.data || []}
                serverPagination={result?.pagination ? {
                  page: result.pagination.page,
                  totalRows: result.pagination.total,
                  perPage: tableRowsPerPage,
                  onPageChange: setPage,
                  onRowsPerPageChange: (nextPageSize) => { setTableRowsPerPage(nextPageSize); setPage(1) },
                } : undefined}
                onCreate={(body) => runAction(() => authenticatedUpload('/announcements', body, 'POST'), 'Announcement saved.')}
                onUpdate={(id, body) => runAction(() => authenticatedRequest(`/announcements/${id}`, { method: 'PATCH', body }), 'Announcement updated.')}
                onDelete={(id) => runAction(() => authenticatedRequest(`/announcements/${id}`, { method: 'DELETE' }), 'Announcement deleted.')}
                onLoadAttendees={(id, attendeePage) => authenticatedRequest(`/announcements/${id}/rsvps?page=${attendeePage}&limit=20`)}
              />
            </>
          )}
          {visibleSection === 'users' && (
            <div className="admin-stack">
              <div className="admin-users-toolbar">
                <p className="admin-panel-note">Manage user accounts and the personnel roster.</p>
                <button type="button" className="admin-button admin-add-personnel-button" aria-haspopup="dialog" aria-expanded={personnelOpen} onClick={() => setPersonnelOpen(true)}>
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
                  Add personnel
                </button>
              </div>
              <UserRoleManagement
                users={result?.data || []}
                personnel={personnel}
                onUpdatePersonnel={(id, body) => runAction(() => authenticatedRequest(`/personnel/${id}`, { method: 'PATCH', body }), 'Personnel updated.')}
                onDeletePersonnel={(id) => runAction(() => authenticatedRequest(`/personnel/${id}`, { method: 'DELETE' }), 'Personnel record deleted.')}
                serverPagination={result?.pagination ? {
                  page: result.pagination.page,
                  totalRows: result.pagination.total,
                  perPage: tableRowsPerPage,
                  onPageChange: setPage,
                  onRowsPerPageChange: (nextPageSize) => { setTableRowsPerPage(nextPageSize); setPage(1) },
                } : undefined}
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
              {personnelOpen && <ModalDialog titleId="admin-personnel-title" onClose={() => setPersonnelOpen(false)} className="app-modal--admin-personnel">
                <PersonnelManagement
                  onCreate={(body) => runAction(() => authenticatedRequest('/personnel', { method: 'POST', body }), 'Personnel added.')}
                />
              </ModalDialog>}
            </div>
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

function formatRequestAge(value) {
  const createdAt = new Date(value).getTime()
  if (Number.isNaN(createdAt)) return 'Date unavailable'
  const days = Math.max(0, Math.floor((Date.now() - createdAt) / 86400000))
  return `${days} day${days === 1 ? '' : 's'}`
}

function requestLocation(record) {
  return record.location || record.pickupAddress || record.address || 'Location not provided'
}

function Dashboard({
  data,
  requests,
  operationsError,
  onNavigate,
  communityFeedbackOpen,
  onOpenCommunityFeedback,
  onCloseCommunityFeedback,
  communityFeedbackRefreshKey,
}) {
  const [attentionFilter, setAttentionFilter] = useState('all')
  if (!data) return <p>Administration metrics will appear here.</p>
  const matchesAttentionFilter = (request) => {
    if (attentionFilter === 'urgent') return !['COMPLETED', 'REJECTED'].includes(request.status) && isUrgentRecord(request)
    if (attentionFilter === 'completed') return request.status === 'COMPLETED'
    if (attentionFilter === 'pending') return statusGroup(request) === 'Pending'
    if (attentionFilter === 'assigned') return statusGroup(request) === 'Assigned'
    if (attentionFilter === 'in-progress') return statusGroup(request) === 'In Progress'
    return !['COMPLETED', 'REJECTED'].includes(request.status)
  }
  const attentionRequests = requests
    .filter(matchesAttentionFilter)
    .sort((a, b) => {
      const priority = (request) => isUrgentRecord(request) ? 2 : ['SUBMITTED', 'UNDER_REVIEW'].includes(request.status) ? 1 : 0
      return priority(b) - priority(a) || new Date(a.createdAt) - new Date(b.createdAt)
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
  const filterLabels = {
    all: 'Urgent first, then longest waiting',
    urgent: 'Showing urgent requests',
    pending: 'Showing pending requests',
    assigned: 'Showing assigned requests',
    'in-progress': 'Showing requests being handled',
    completed: 'Showing completed requests',
  }
  const toggleAttentionFilter = (filter) => {
    setAttentionFilter((current) => current === filter ? 'all' : filter)
  }

  return (
    <div className="admin-dashboard">
      {operationsError && <p className="admin-message admin-message--error" role="alert">{operationsError}</p>}
      <section className="admin-kpi-grid" aria-label="Operational key performance indicators">
        <button type="button" className="admin-kpi-card admin-kpi-card--urgent" aria-pressed={attentionFilter === 'urgent'} onClick={() => toggleAttentionFilter('urgent')}>
          <span className="admin-kpi-card__icon"><AdminNavIcon section="schedule" /></span>
          <div className="admin-kpi-card__content"><strong>{urgentCount}</strong><span>Urgent</span><small>Emergency flags</small></div>
        </button>
        <button type="button" className="admin-kpi-card admin-kpi-card--pending" aria-pressed={attentionFilter === 'pending'} onClick={() => toggleAttentionFilter('pending')}>
          <span className="admin-kpi-card__icon"><AdminNavIcon section="requests" /></span>
          <div className="admin-kpi-card__content"><strong>{data.requests?.pending ?? groups.Pending}</strong><span>Pending</span><small>Not yet assigned</small></div>
        </button>
        <button type="button" className="admin-kpi-card admin-kpi-card--assigned" aria-pressed={attentionFilter === 'assigned'} onClick={() => toggleAttentionFilter('assigned')}>
          <span className="admin-kpi-card__icon"><AdminNavIcon section="personnel" /></span>
          <div className="admin-kpi-card__content"><strong>{groups.Assigned}</strong><span>Assigned</span><small>Scheduled or staffed</small></div>
        </button>
        <button type="button" className="admin-kpi-card admin-kpi-card--in-progress" aria-pressed={attentionFilter === 'in-progress'} onClick={() => toggleAttentionFilter('in-progress')}>
          <span className="admin-kpi-card__icon"><AdminNavIcon section="fleet" /></span>
          <div className="admin-kpi-card__content"><strong>{groups['In Progress']}</strong><span>In progress</span><small>Being handled</small></div>
        </button>
        <button type="button" className="admin-kpi-card admin-kpi-card--completed" aria-pressed={attentionFilter === 'completed'} onClick={() => toggleAttentionFilter('completed')}>
          <span className="admin-kpi-card__icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m5 12 4 4L19 6" /></svg></span>
          <div className="admin-kpi-card__content"><strong>{groups.Completed}</strong><span>Completed</span><small>Finished</small></div>
        </button>
      </section>
      <div className="admin-dashboard-grid">
        <section className="admin-dashboard-panel admin-priority-panel" aria-labelledby="admin-priority-title">
          <div className="admin-panel-heading">
            <div>
              <h3 id="admin-priority-title">Needs attention</h3>
              <small>{filterLabels[attentionFilter]}</small>
            </div>
            <div className="admin-dashboard-filter-actions">
              {attentionFilter !== 'all' && <button type="button" className="admin-link-button" onClick={() => setAttentionFilter('all')}>Clear filter</button>}
              <button type="button" className="admin-link-button" onClick={() => onNavigate('requests')}>All requests →</button>
            </div>
          </div>
          <div className="admin-priority-list">
            {attentionRequests.map((request) => (
              <article className="admin-priority-item" key={`${request.operationKind}-${request.id}`}>
                <span className="admin-priority-item__age">{formatRequestAge(request.createdAt)}</span>
                <div className="admin-priority-item__main">
                  <strong>{activityTitle(request)}: {requestLocation(request)}</strong>
                  <span>{request.referenceNo || 'Reference unavailable'}</span>
                </div>
                <div className="admin-priority-item__status">
                  <StatusBadge record={request} />
                  {isUrgentRecord(request) && <span className="admin-urgent-tag">Urgent</span>}
                </div>
                <button type="button" className="admin-priority-item__open" aria-label={`Open service requests for ${request.referenceNo || 'this request'}`} onClick={() => onNavigate('requests')}>›</button>
              </article>
            ))}
            {!attentionRequests.length && (
              <p className="admin-panel-empty">
                {attentionFilter === 'all' ? 'No open service requests. You’re all caught up.' : `No ${attentionFilter === 'in-progress' ? 'in-progress' : attentionFilter} requests found.`}
              </p>
            )}
          </div>
        </section>

        <div className="admin-dashboard-side-panels">
          <DashboardTruckPreview data={data} onOpenFleet={() => onNavigate('fleet')} />
          <AdminCommunityFeedback
            open={communityFeedbackOpen}
            onOpen={onOpenCommunityFeedback}
            onClose={onCloseCommunityFeedback}
            refreshKey={communityFeedbackRefreshKey}
          />
        </div>
      </div>
    </div>
  )
}

function DashboardTruckPreview({ data, onOpenFleet }) {
  const monitoring = data?.trucks?.monitoring || []
  const trips = monitoring.filter((truck) => truck.tripNo || truck.routeName)
  return (
    <section className="admin-dashboard-panel admin-dashboard-trucks" aria-labelledby="admin-dashboard-trucks-title">
      <div className="admin-panel-heading">
        <h3 id="admin-dashboard-trucks-title"><AdminNavIcon section="fleet" /> Collection trucks</h3>
        <button type="button" className="admin-link-button" onClick={onOpenFleet}>Open fleet tracking</button>
      </div>
      <p className="admin-dashboard-trucks__count">{trips.length} of {data?.trucks?.total ?? 0} on an active trip</p>
      <div className="admin-dashboard-truck-list">
        {monitoring.map((truck) => (
          <article className="admin-dashboard-truck-card" key={truck.id}>
            <div className="admin-dashboard-truck-card__top">
              <strong>{truck.truckId}</strong>
              <span>{truck.plateNumber}</span>
              <span className="admin-live-indicator"><i aria-hidden="true" />{truck.tripNo || truck.routeName ? 'ON TRIP' : 'ACTIVE'}</span>
            </div>
            <dl>
              <div><dt>Route</dt><dd>{truck.routeName || 'No route assigned'}</dd></div>
              <div><dt>Trip</dt><dd>{truck.tripNo || '—'}</dd></div>
              <div className="admin-dashboard-truck-card__checkin">
                <dt>Last QR check-in</dt>
                <dd>{truck.currentStreet || 'No check-in recorded'}</dd>
                {truck.lastCheckpointAt && <small>{formatActivityTime(truck.lastCheckpointAt)}</small>}
              </div>
            </dl>
          </article>
        ))}
        {!monitoring.length && <p className="admin-panel-empty">No trucks are currently active.</p>}
      </div>
    </section>
  )
}

function StatusBadge({ record }) {
  const tone = statusTone(record)
  const label = tone === 'urgent' ? 'Urgent' : (record.status || 'Unknown').replaceAll('_', ' ')
  return <span className={`admin-status-badge admin-status-badge--${tone}`}>{label}</span>
}

function TruckMonitoring({ data }) {
  const monitoring = data?.trucks?.monitoring || []
  return (
    <section className="admin-dashboard-panel admin-truck-monitoring" aria-labelledby="admin-truck-monitoring-title">
      <div className="admin-panel-heading">
        <div><h3 id="admin-truck-monitoring-title">QR checkpoint tracking</h3><small>Truck locations update at each unique QR scan.</small></div>
        <span className="admin-panel-count">{monitoring.length} active</span>
      </div>
      {monitoring.map((truck) => (
        <article key={truck.id}>
          <div>
            <h4>{truck.truckId} · {truck.plateNumber}</h4>
            <small>{truck.currentStreet
              ? `Last QR check-in: ${truck.currentStreet}${truck.lastCheckpointAt ? ` · ${formatActivityTime(truck.lastCheckpointAt)}` : ''}`
              : 'Awaiting first QR check-in at a route stop'}</small>
            {(truck.tripNo || truck.routeName) && <small>{truck.tripNo || 'Active trip'}{truck.routeName ? ` · ${truck.routeName}` : ''}</small>}
          </div>
          <span className="admin-status-badge admin-status-badge--in-progress">Active trip</span>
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
  const columns = [
    { id: 'service', name: 'Service', grow: 1, minWidth: '160px', sortable: true, selector: (request) => activityTitle(request) },
    { id: 'reference', name: 'Reference', minWidth: '150px', sortable: true, selector: (request) => request.referenceNo },
    { id: 'location', name: 'Location', grow: 1.5, minWidth: '200px', sortable: true, selector: (request) => requestLocation(request) },
    { id: 'scheduled', name: 'Scheduled', minWidth: '170px', sortable: true, selector: (request) => new Date(request.scheduledAt || request.createdAt).getTime(), cell: (request) => new Date(request.scheduledAt || request.createdAt).toLocaleString() },
    { id: 'status', name: 'Status', width: '140px', sortable: true, selector: (request) => request.status, cell: (request) => <StatusBadge record={request} /> },
  ]
  return (
    <section className="admin-dashboard-panel admin-schedule-panel" aria-label="Collection schedule">
      {error && <p className="admin-message admin-message--error" role="alert">{error}</p>}
      <AdminDataTable columns={columns} data={scheduled.map((request) => ({ ...request, tableRowKey: `${request.operationKind}-${request.id}` }))} keyField="tableRowKey" emptyTitle="No scheduled requests" emptyDetail="Scheduled service requests will appear here when available." defaultSortFieldId="scheduled" />
    </section>
  )
}

function FleetSection({ data, error }) {
  return (
    <div className="admin-stack">
      {error && <p className="admin-message admin-message--error" role="alert">{error}</p>}
      <TruckMonitoring data={data} />
      <FleetManagement />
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
        <label>Report type<select name="type"><option value="city-hall">City Hall comprehensive (aggregated)</option><option value="pickup">Pickup requests</option><option value="land">Tree requests</option><option value="water">Waterway requests</option><option value="environmental">Environmental reports</option><option value="trips">Trip tickets</option></select></label>
        <p className="admin-panel-note">The City Hall export includes request, collection, recycling, fleet, and environmental summaries. Resident names, contact details, and household addresses are excluded.</p>
        <label>From date<input type="date" name="from" /></label>
        <label>To date<input type="date" name="to" /></label>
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
  const reportRequestId = useRef(0)
  const initialReportRequested = useRef(false)
  const initialReportFilters = useRef({ month, truckId, household })

  useEffect(() => {
    let active = true
    authenticatedRequest('/trucks?limit=100')
      .then((response) => active && setTrucks(response.data || []))
      .catch((requestError) => active && setError(requestError.message || 'Truck list is unavailable.'))
    return () => { active = false }
  }, [])

  const fetchReport = useCallback(async (filters) => {
    const requestId = ++reportRequestId.current
    setLoading(true)
    setError('')
    const query = new URLSearchParams({ month: filters.month })
    if (filters.truckId) query.set('truckId', filters.truckId)
    if (filters.household.trim()) query.set('household', filters.household.trim())
    try {
      const response = await authenticatedRequest(`/reports/volumes?${query}`)
      if (requestId === reportRequestId.current) setReport(response.data)
    } catch (requestError) {
      if (requestId === reportRequestId.current) {
        setError(requestError.message || 'Monthly volume report could not be loaded.')
      }
    } finally {
      if (requestId === reportRequestId.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (initialReportRequested.current) return
    initialReportRequested.current = true
    fetchReport(initialReportFilters.current)
  }, [fetchReport])

  function loadReport(event) {
    event.preventDefault()
    if (loading) return
    fetchReport({ month, truckId, household })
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
          <div className="admin-metrics admin-report-metrics">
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
  const columns = [
    { id: 'junkshop', name: 'Junkshop', grow: 1.3, sortable: true, selector: (row) => row.junkshopName, cell: (row) => <>{row.junkshopName}<small>{row.accreditationNumber}</small></> },
    { id: 'material', name: 'Material', sortable: true, selector: (row) => row.materialName, cell: (row) => <>{row.materialName}<small>{row.category.replaceAll('_', ' ')}</small></> },
    { id: 'quantity', name: 'Quantity', sortable: true, selector: (row) => Number(row.quantity), cell: (row) => <>{Number(row.quantity).toLocaleString()} {(row.unit === 'OTHER' ? row.otherUnit || 'other' : row.unit).toLowerCase()}</> },
    { id: 'weight', name: 'Weight', sortable: true, selector: (row) => Number(row.weightKg), cell: (row) => kg(row.weightKg) },
    { id: 'volume', name: 'Volume', sortable: true, selector: (row) => Number(row.volumeM3), cell: (row) => `${Number(row.volumeM3).toLocaleString(undefined, { maximumFractionDigits: 3 })} m³` },
  ]
  return (
    <section>
      <h3>Junkshop monthly recyclable breakdown</h3>
      <AdminDataTable columns={columns} data={rows.map((row) => ({ ...row, tableRowKey: `${row.accreditationNumber}-${row.category}-${row.materialName}-${row.unit}` }))} keyField="tableRowKey" emptyTitle="No recyclable records found" emptyDetail="Records matching your filters will appear here." />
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
  const [junkshopDialogOpen, setJunkshopDialogOpen] = useState(false)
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
      setJunkshopDialogOpen(false)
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
      <div className="admin-announcements-heading">
        <h3>Accredited junkshops</h3>
        <button type="button" className="admin-button admin-create-announcement" aria-haspopup="dialog" onClick={() => { setError(''); setJunkshopDialogOpen(true) }}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
          Add new junkshop
        </button>
      </div>
      {junkshopDialogOpen && <ModalDialog titleId="admin-junkshop-create-title" onClose={() => setJunkshopDialogOpen(false)} className="app-modal--admin-announcement">
        <form className="admin-form admin-form--wide" onSubmit={createJunkshop}>
          <h1 id="admin-junkshop-create-title">Accredited junkshop details</h1>
          <div className="admin-junkshop-grid">
            <label>Junkshop name<input name="name" required maxLength="160" /></label>
            <label>Accreditation number<input name="accreditationNumber" required maxLength="80" /></label>
            <label>Business address<input name="address" required maxLength="300" /></label>
            <label>Contact person<input name="contactPerson" maxLength="120" /></label>
            <label>Contact number<input name="contactNumber" type="tel" maxLength="24" /></label>
          </div>
          <button className="admin-button">Save junkshop details</button>
        </form>
      </ModalDialog>}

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
  const columns = [
    { id: 'subject', name: labelKey === 'address' ? 'Household address' : 'Truck', grow: 1.4, sortable: true, selector: (row) => row[labelKey], cell: (row) => <>{row[labelKey]}{row.plateNumber && <small>{row.plateNumber}</small>}</> },
    { id: 'total', name: 'Total kg', sortable: true, selector: (row) => Number(row.totalWasteKg), cell: (row) => kg(row.totalWasteKg) },
    { id: 'recyclables', name: 'Recyclables kg', sortable: true, selector: (row) => Number(row.recyclablesKg), cell: (row) => kg(row.recyclablesKg) },
    { id: 'compost', name: 'Compost kg', sortable: true, selector: (row) => Number(row.compostingKg), cell: (row) => kg(row.compostingKg) },
    { id: 'landfill', name: 'Landfill kg', sortable: true, selector: (row) => Number(row.landfillKg), cell: (row) => kg(row.landfillKg) },
    { id: 'overage', name: 'Reconciliation overage', sortable: true, selector: (row) => Number(row.reconciliationExcessKg || 0), cell: (row) => row.reconciliationExcessKg ? kg(row.reconciliationExcessKg) : '—' },
  ]
  return (
    <section>
      <h3>{title}</h3>
      <AdminDataTable columns={columns} data={rows} emptyTitle="No measured records found" emptyDetail="Records matching your filters will appear here." />
    </section>
  )
}

function localDateTimeValue(value) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}

function Announcements({ announcements, serverPagination, onCreate, onUpdate, onDelete, onLoadAttendees }) {
  const [creatingItem, setCreatingItem] = useState(false)
  const [editingItem, setEditingItem] = useState(null)
  const [deletingItem, setDeletingItem] = useState(null)
  const [selectedEvent, setSelectedEvent] = useState(null)
  const [attendees, setAttendees] = useState([])
  const [attendeePagination, setAttendeePagination] = useState(null)
  const [attendeePage, setAttendeePage] = useState(1)
  const [attendeeLoading, setAttendeeLoading] = useState(false)
  const [attendeeError, setAttendeeError] = useState('')
  const [savingEdit, setSavingEdit] = useState(false)
  const [editError, setEditError] = useState('')
  const columns = [
    {
      id: 'title', name: 'Announcement', grow: 1.1, minWidth: '180px', sortable: true,
      selector: (item) => item.title,
      cell: (item) => <div className="admin-announcement-table-title"><strong>{item.title}</strong><small>{item.category?.replaceAll('_', ' ')}</small></div>,
    },
    {
      id: 'details', name: 'Details', grow: 2, minWidth: '220px', sortable: true,
      selector: (item) => item.body,
      cell: (item) => <div className="admin-announcement-table-details"><span>{item.body}</span>{item.image && <img className="admin-announcement-table-image" src={publicAssetUrl(`/attachments/${item.image.id}`)} alt="" loading="lazy" />}{item.location && <small>{item.location}</small>}{item.startsAt && <small>{new Date(item.startsAt).toLocaleString()}</small>}</div>,
    },
    { id: 'status', name: 'Status', width: '120px', sortable: true, selector: (item) => item.publishedAt ? 'Published' : 'Draft', cell: (item) => <span className={`admin-announcement-status${item.publishedAt ? ' is-published' : ''}`}>{item.publishedAt ? 'Published' : 'Draft'}</span> },
    { id: 'updated', name: 'Updated', width: '155px', sortable: true, selector: (item) => new Date(item.updatedAt || item.publishedAt || item.createdAt || 0).getTime(), cell: (item) => item.publishedAt ? new Date(item.publishedAt).toLocaleDateString() : '—' },
    {
      id: 'actions', name: 'Actions', minWidth: '245px',
      cell: (item) => <div className="admin-actions admin-announcement-actions">
        {['COMMUNITY_EVENT', 'ACTIVITY_SCHEDULE'].includes(item.category) && <button type="button" className="admin-button admin-button--small admin-button--quiet-dark" onClick={() => showAttendees(item)}>Attendees ({item._count?.rsvps || 0})</button>}
        <button type="button" className="admin-button admin-button--small" onClick={() => { setEditError(''); setEditingItem(item) }}>Edit</button>
        <button type="button" className="admin-button admin-button--small admin-button--quiet-dark" onClick={() => onUpdate(item.id, { publishedAt: item.publishedAt ? null : new Date().toISOString() })}>{item.publishedAt ? 'Unpublish' : 'Publish'}</button>
        <button type="button" className="admin-button admin-button--small admin-button--danger" onClick={() => setDeletingItem(item)}>Delete</button>
      </div>,
    },
  ]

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
    if (saved) {
      formElement.reset()
      setCreatingItem(false)
    }
  }

  async function submitEdit(event) {
    event.preventDefault()
    setEditError('')
    const form = new FormData(event.currentTarget)
    const startsAt = form.get('startsAt')
    try {
      const saved = await onUpdate(editingItem.id, {
        title: form.get('title'),
        category: form.get('category'),
        body: form.get('body'),
        startsAt: startsAt ? new Date(startsAt).toISOString() : null,
        location: form.get('location') || null,
      })
      if (saved) setEditingItem(null)
      else setEditError('The post was not updated. Review the page error message and try again.')
    } catch (requestError) {
      setEditError(requestError.message || 'The post could not be updated.')
    }
  }

  async function showAttendees(item, page = 1) {
    setSelectedEvent(item)
    setAttendeePage(page)
    setAttendeeLoading(true)
    setAttendeeError('')
    try {
      const result = paginatedData(await onLoadAttendees(item.id, page), 'event attendees')
      setAttendees(result.data)
      setAttendeePagination(result.pagination)
    } catch (requestError) {
      setAttendees([])
      setAttendeePagination(null)
      setAttendeeError(requestError.message || 'Event attendees could not be loaded.')
    } finally {
      setAttendeeLoading(false)
    }
  }

  return (
    <div className="admin-stack">
      <div className="admin-announcements-heading">
        <h3>Previous announcements</h3>
        <button type="button" className="admin-button admin-create-announcement" aria-haspopup="dialog" onClick={() => setCreatingItem(true)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
          Create announcement
        </button>
      </div>
      <AdminDataTable columns={columns} data={announcements} emptyTitle="No announcements yet" emptyDetail="New and previous announcements will appear here." defaultSortFieldId="updated" defaultSortAsc={false} serverPagination={serverPagination} />
      {deletingItem && <ConfirmationDialog
        title="Delete announcement?"
        message={`Delete "${deletingItem.title}"? This action cannot be undone.`}
        confirmLabel="Delete announcement"
        danger
        onCancel={() => setDeletingItem(null)}
        onConfirm={() => {
          const item = deletingItem
          setDeletingItem(null)
          onDelete(item.id)
        }}
      />}
      {creatingItem && <ModalDialog titleId="admin-announcement-create-title" onClose={() => setCreatingItem(false)} className="app-modal--admin-announcement">
        <div className="admin-announcement-dialog">
          <p className="admin-request-dialog__overline">Community content</p>
          <h2 id="admin-announcement-create-title">Create announcement</h2>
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
        </div>
      </ModalDialog>}
      {editingItem && (
        <ModalDialog titleId="admin-announcement-edit-title" onClose={() => setEditingItem(null)} className="app-modal--admin-announcement">
          <div className="admin-announcement-dialog">
            <p className="admin-request-dialog__overline">Community content</p>
            <h2 id="admin-announcement-edit-title">Edit post</h2>
            {editingItem.image && <p className="admin-panel-note">The current post image is preserved when saving these changes.</p>}
            {editError && <p className="admin-message admin-message--error" role="alert">{editError}</p>}
            <form
              className="admin-form admin-form--wide"
              onSubmit={async (event) => {
                setSavingEdit(true)
                try {
                  await submitEdit(event)
                } finally {
                  setSavingEdit(false)
                }
              }}
            >
              <label>Title<input name="title" defaultValue={editingItem.title} required maxLength="160" /></label>
              <label>Content type
                <select name="category" defaultValue={editingItem.category}>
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
              <label>Content<textarea name="body" defaultValue={editingItem.body} required maxLength="4000" rows="5" /></label>
              <label>Activity date and time<input name="startsAt" type="datetime-local" defaultValue={localDateTimeValue(editingItem.startsAt)} /></label>
              <label>Location<input name="location" defaultValue={editingItem.location || ''} maxLength="300" /></label>
              <div className="admin-actions">
                <button type="button" className="admin-button admin-button--quiet" onClick={() => setEditingItem(null)}>Cancel</button>
                <button className="admin-button" disabled={savingEdit}>{savingEdit ? 'Saving…' : 'Save changes'}</button>
              </div>
            </form>
          </div>
        </ModalDialog>
      )}
      {selectedEvent && (
        <ModalDialog titleId="admin-event-attendees-title" onClose={() => setSelectedEvent(null)} className="app-modal--admin-attendees">
          <div className="admin-announcement-dialog">
            <p className="admin-request-dialog__overline">Event attendance</p>
            <h2 id="admin-event-attendees-title">{selectedEvent.title}</h2>
            <p className="admin-panel-note">{selectedEvent._count?.rsvps || 0} resident{selectedEvent._count?.rsvps === 1 ? '' : 's'} joined.</p>
            {attendeeError && <p className="admin-message admin-message--error" role="alert">{attendeeError}</p>}
            {attendeeLoading
              ? <p role="status">Loading attendees…</p>
              : attendees.length
                ? <ul className="admin-attendee-list">{attendees.map((attendee, index) => (
                    <li key={`${attendee.fullName}-${index}`}>
                      <strong>{attendee.fullName}</strong>
                      <time dateTime={attendee.joinedAt}>{new Date(attendee.joinedAt).toLocaleString()}</time>
                    </li>
                  ))}</ul>
                : !attendeeError && <p>No residents have joined this event yet.</p>}
            {attendeePagination?.pages > 1 && (
              <div className="admin-pagination" aria-label="Attendee pages">
                <button type="button" className="admin-button admin-button--small" disabled={attendeePage <= 1 || attendeeLoading} onClick={() => showAttendees(selectedEvent, attendeePage - 1)}>Previous</button>
                <span>Page {attendeePage} of {attendeePagination.pages}</span>
                <button type="button" className="admin-button admin-button--small" disabled={attendeePage >= attendeePagination.pages || attendeeLoading} onClick={() => showAttendees(selectedEvent, attendeePage + 1)}>Next</button>
              </div>
            )}
          </div>
        </ModalDialog>
      )}
    </div>
  )
}

function PersonnelManagement({ onCreate }) {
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
    <section className="auth-card password-change-card admin-personnel-card">
      <div className="auth-main">
        <p className="auth-eyebrow">TEAM MANAGEMENT</p>
        <h1 id="admin-personnel-title">Add personnel</h1>
        <p className="auth-description">Create a personnel record and manage the people available for service assignments.</p>
        <form className="auth-form" onSubmit={create}>
          <label className="auth-field"><span>Full name</span><input name="fullName" required minLength="2" maxLength="120" /></label>
          <label className="auth-field"><span>Position or team</span><input name="position" maxLength="120" /></label>
          <button className="auth-submit">Add personnel</button>
        </form>
      </div>
    </section>
  )
}

function PersonnelEditor({ person, onUpdate, onDelete }) {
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
      <div className="admin-personnel-editor__actions">
        <button className="admin-button admin-button--small">Save</button>
        {onDelete && <button type="button" className="admin-button admin-button--small admin-button--danger" onClick={() => onDelete(person)}>Delete personnel</button>}
      </div>
    </form>
  )
}

function UserRoleManagement({
  users,
  personnel,
  onUpdatePersonnel,
  onDeletePersonnel,
  serverPagination,
  currentUserId,
  canManageRoles,
  canSetPasswords,
  canDeleteAccounts,
  onSave,
  onSetPassword,
  onDelete,
}) {
  const [deletingAccount, setDeletingAccount] = useState(null)
  const [deletingPersonnel, setDeletingPersonnel] = useState(null)
  const personnelByCreator = new Map()
  personnel.forEach((person) => {
    if (!person.createdById) return
    const createdBy = personnelByCreator.get(person.createdById) || []
    createdBy.push(person)
    personnelByCreator.set(person.createdById, createdBy)
  })
  const usersWithPersonnel = users.map((account) => ({
    ...account,
    personnelRecords: personnelByCreator.get(account.id) || [],
  }))
  const personnelWithoutRecordedCreator = personnel.filter((person) => !person.createdById)
  const UnassignedPersonnelFooter = () => personnelWithoutRecordedCreator.length ? (
    <section className="admin-user-personnel-unassigned" aria-label="Personnel with no recorded creator">
      <div className="admin-user-personnel-group__heading"><strong>Personnel with no recorded creator</strong><span>{personnelWithoutRecordedCreator.length} records</span></div>
      <div className="admin-user-personnel-group__list">
        {personnelWithoutRecordedCreator.map((person) => (
          <PersonnelEditor
            key={person.id}
            person={person}
            onUpdate={onUpdatePersonnel}
            onDelete={setDeletingPersonnel}
          />
        ))}
      </div>
    </section>
  ) : null
  const columns = [
    { id: 'user', name: 'User account', width: '220px', minWidth: '220px', sortable: true, selector: (account) => account.fullName, cell: (account) => <>{account.fullName}<small>{account.email}</small></> },
    { id: 'personnel', name: 'Personnel', width: '110px', minWidth: '110px', sortable: true, selector: (account) => account.personnelRecords.length, cell: (account) => account.personnelRecords.length ? `${account.personnelRecords.length} ${account.personnelRecords.length === 1 ? 'person' : 'people'}` : '—' },
    { id: 'status', name: 'Status', width: '105px', minWidth: '105px', sortable: true, selector: (account) => account.status },
    { id: 'role', name: 'Assigned role', width: '160px', minWidth: '160px', sortable: true, selector: (account) => account.role, cell: (account) => !canManageRoles || account.role === 'SUPER_ADMIN' || account.id === currentUserId ? account.role.replaceAll('_', ' ') : <RoleEditor user={account} onSave={onSave} /> },
    ...(canSetPasswords ? [{ id: 'password', name: 'Password', width: '210px', minWidth: '210px', cell: (account) => account.role === 'SUPER_ADMIN' || account.id === currentUserId ? 'Protected' : <PasswordResetEditor user={account} onSave={onSetPassword} /> }] : []),
    ...(canDeleteAccounts ? [{ id: 'account', name: 'Account', width: '145px', minWidth: '145px', cell: (account) => account.role === 'SUPER_ADMIN' || account.id === currentUserId ? 'Protected' : <button type="button" className="admin-button admin-button--small admin-button--danger" onClick={() => setDeletingAccount(account)}>Delete account</button> }] : []),
    { id: 'created', name: 'Created', width: '120px', minWidth: '120px', sortable: true, selector: (account) => account.createdAt ? new Date(account.createdAt).getTime() : 0, cell: (account) => account.createdAt ? new Date(account.createdAt).toLocaleDateString() : '—' },
  ]
  return (
    <div className="admin-stack">
      <p className="admin-message">
        {canManageRoles
          ? 'Manage registered accounts. Super-admin accounts and your own account are protected; account deletion may be blocked when operational records must be retained.'
          : 'User accounts are read-only here. Only Super Admins can delete accounts, change passwords, or change user roles.'}
      </p>
      <AdminDataTable
        className={`admin-data-table--users${canSetPasswords ? ' admin-data-table--users-superadmin' : ''}`}
        columns={columns}
        data={usersWithPersonnel}
        emptyTitle="No user accounts found"
        emptyDetail="Registered accounts will appear here."
        defaultSortFieldId="created"
        defaultSortAsc={false}
        serverPagination={serverPagination}
        expandableRows
        expandableRowsComponent={UserPersonnelGroup}
        expandableRowsComponentProps={{ onUpdate: onUpdatePersonnel, onDelete: setDeletingPersonnel }}
        expandableRowDisabled={(account) => !account.personnelRecords.length}
        footerComponent={personnelWithoutRecordedCreator.length ? UnassignedPersonnelFooter : undefined}
      />
      {deletingAccount && <ConfirmationDialog
        title="Delete user account?"
        message={`Permanently delete the account for ${deletingAccount.fullName}? This cannot be undone.`}
        confirmLabel="Delete account"
        danger
        onCancel={() => setDeletingAccount(null)}
        onConfirm={() => {
          const account = deletingAccount
          setDeletingAccount(null)
          onDelete(account.id)
        }}
      />}
      {deletingPersonnel && <ConfirmationDialog
        title="Delete personnel record?"
        message={`Permanently delete the personnel record for ${deletingPersonnel.fullName}? Records assigned to requests must be deactivated instead.`}
        confirmLabel="Delete personnel"
        danger
        onCancel={() => setDeletingPersonnel(null)}
        onConfirm={() => {
          const person = deletingPersonnel
          setDeletingPersonnel(null)
          onDeletePersonnel(person.id)
        }}
      />}
    </div>
  )
}

function UserPersonnelGroup({ data, onUpdate, onDelete }) {
  return (
    <section className="admin-user-personnel-group" aria-label={`Personnel created by ${data.fullName}`}>
      <div className="admin-user-personnel-group__heading">
        <strong>Personnel created by {data.fullName}</strong>
        <span>{data.personnelRecords.length} records</span>
      </div>
      <div className="admin-user-personnel-group__list">
        {data.personnelRecords.map((person) => (
          <PersonnelEditor key={person.id} person={person} onUpdate={onUpdate} onDelete={onDelete} />
        ))}
      </div>
    </section>
  )
}

function PasswordResetEditor({ user, onSave }) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [confirming, setConfirming] = useState(false)
  const pendingFormRef = useRef(null)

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
    pendingFormRef.current = formElement
    setConfirming(true)
  }

  async function confirmSave() {
    const formElement = pendingFormRef.current
    if (!formElement) return
    const newPassword = new FormData(formElement).get('newPassword')
    pendingFormRef.current = null
    setConfirming(false)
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
      {confirming && <ConfirmationDialog
        title="Set temporary password?"
        message={`${user.fullName} will need to change this password at their next sign-in.`}
        confirmLabel="Set password"
        onCancel={() => {
          pendingFormRef.current = null
          setConfirming(false)
        }}
        onConfirm={confirmSave}
      />}
    </form>
  )
}

function RoleEditor({ user, onSave }) {
  const [role, setRole] = useState(user.role)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [pendingRole, setPendingRole] = useState('')

  async function submit(event) {
    event.preventDefault()
    if (role === user.role) return
    setError('')
    setPendingRole(role)
  }

  async function confirmRoleChange() {
    const nextRole = pendingRole
    if (!nextRole) return
    setPendingRole('')
    setSaving(true)
    try {
      const saved = await onSave(user.id, nextRole)
      if (!saved) setRole(user.role)
    } catch (saveError) {
      setError(saveError.message || 'Role could not be updated.')
      setRole(user.role)
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <form className="admin-role-form" onSubmit={submit}>
        <select value={role} onChange={(event) => setRole(event.target.value)} aria-label={`Role for ${user.fullName}`}>
          <option value="RESIDENT">Resident</option>
          <option value="ADMIN">Admin</option>
          <option value="GUIDE">Guide</option>
        </select>
        <button className="admin-button admin-button--small" disabled={saving || role === user.role}>{saving ? 'Saving…' : 'Save role'}</button>
        {error && <small role="alert">{error}</small>}
      </form>
      {pendingRole && <ConfirmationDialog
        title="Confirm role change"
        message={`Change ${user.fullName}'s role from ${user.role.replaceAll('_', ' ')} to ${pendingRole.replaceAll('_', ' ')}?`}
        confirmLabel="Change role"
        onCancel={() => {
          setPendingRole('')
          setRole(user.role)
        }}
        onConfirm={confirmRoleChange}
      />}
    </>
  )
}
export default AdminPortal
