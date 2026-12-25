import {
  validateModule3PickupRequest,
  validateRecyclablesRequest,
  validateSearchQuery,
  validateTreeMaintenanceRequest,
  validateWaterwayCleaningRequest,
} from '../utils/validation.js'
import { authenticatedRequest, publicAssetUrl, publicMultipartRequest, publicRequest } from './authApi.js'

const delay = (duration = 180) => new Promise((resolve) => setTimeout(resolve, duration))
let nextDemoReference = 1
const DEMO_REQUESTS_KEY = 'iwaste-demo-request-statuses'

function readDemoRequests() {
  try {
    const saved = JSON.parse(localStorage.getItem(DEMO_REQUESTS_KEY) || '[]')
    return Array.isArray(saved) ? saved.filter((item) => typeof item?.referenceNo === 'string') : []
  } catch {
    return []
  }
}

// Continue from the saved requests so a page reload never reuses a reference number.
function makeReference(prefix) {
  const highest = readDemoRequests().reduce((max, item) => Math.max(max, Number(item.referenceNo.split('-').pop()) || 0), 0)
  const next = Math.max(nextDemoReference, highest + 1)
  nextDemoReference = next + 1
  return `IW-${prefix}-${String(next).padStart(6, '0')}`
}

function saveDemoRequestStatus(request) {
  const createdAt = new Date().toISOString()
  const record = {
    referenceNo: request.reference,
    status: request.status,
    statusHistory: [{ toStatus: request.status, createdAt }],
  }
  try {
    localStorage.setItem(DEMO_REQUESTS_KEY, JSON.stringify([record, ...readDemoRequests()].slice(0, 100)))
  } catch {
    // Requests still show their reference if browser storage is unavailable.
  }
  return request
}

export async function trackServiceRequest(reference) {
  await delay(120)
  const wanted = reference.trim().toLowerCase()
  const request = readDemoRequests().find((item) => item.referenceNo.toLowerCase() === wanted)
  if (request) return request
  throw new Error('No preview request was found for that number. Track requests submitted on this device while backend mode is off.')
}

const directory = [
  { label: 'Route B-12 · Rizal St.', category: 'Route' },
  { label: 'Module 3 · Waste & cooking oil pickup', category: 'Service' },
  { label: 'Module 4 · Tree & waterway requests', category: 'Service' },
  { label: 'Module 5 · Sell recyclables', category: 'Service' },
]

function describeFile(file) {
  return file ? { name: file.name, contentType: file.type, sizeBytes: file.size } : null
}

export async function getDashboardData() {
  const response = await publicRequest('/public/dashboard')
  return response.data
}

export async function getActiveTrips() {
  const response = await publicRequest('/trips/public?status=ACTIVE')
  if (!Array.isArray(response.data)) throw new Error('The server returned an invalid active trips list.')
  return response.data
}

export async function getCommunityContent() {
  const response = await publicRequest('/announcements')
  return response.data.map((item) => ({
    ...item,
    imageUrl: item.image ? publicAssetUrl(`/attachments/${item.image.id}`) : null,
  }))
}

export async function createEnvironmentalReport(input) {
  const body = new FormData()
  body.append('anonymous', String(input.anonymous))
  if (!input.anonymous && input.fullName) body.append('fullName', input.fullName)
  if (!input.anonymous && input.contactNumber) body.append('contactNumber', input.contactNumber)
  if (!input.anonymous && input.email) body.append('email', input.email)
  body.append('type', input.type)
  body.append('location', input.location)
  body.append('description', input.description)
  body.append('photo', input.photo)
  const response = await publicMultipartRequest('/environmental-reports', body)
  return { reference: response.data.referenceNo, status: response.data.status }
}

export async function searchDirectory({ query }) {
  const result = validateSearchQuery(query)
  if (!result.valid) throw new Error(result.error)
  await delay(120)

  const normalizedQuery = result.value.toLocaleLowerCase()
  const localResults = normalizedQuery
    ? directory.filter((item) => item.label.toLocaleLowerCase().includes(normalizedQuery))
    : []
  const events = normalizedQuery
    ? (await getCommunityContent())
      .filter((item) => ['COMMUNITY_EVENT', 'ACTIVITY_SCHEDULE'].includes(item.category))
      .filter((item) => `${item.title} ${item.location || ''}`.toLocaleLowerCase().includes(normalizedQuery))
      .map((item) => ({ label: `${item.title}${item.location ? ` · ${item.location}` : ''}`, category: 'Community event' }))
    : []
  return [...localResults, ...events].map((item) => ({ ...item }))
}

export async function createPickupRequest(input) {
  const result = validateModule3PickupRequest(input)
  if (!result.valid) throw new Error(result.error)
  await delay(240)

  const { photo, ...fields } = result.value
  const payload = { ...fields, photo: describeFile(photo) }
  const truckDispatchGroup = {
    normal: 'Normal Waste',
    special: 'Special Waste',
    oil: 'Cooking Oil Collection',
  }[fields.requestCategory]
  return saveDemoRequestStatus({ reference: makeReference('PU'), status: 'Submitted', truckDispatchGroup, ...payload })
}

export async function createTreeMaintenanceRequest(input) {
  const result = validateTreeMaintenanceRequest(input)
  if (!result.valid) throw new Error(result.error)
  await delay(240)

  const { photo, denrDocument, ...fields } = result.value
  const payload = {
    ...fields,
    photo: describeFile(photo),
    denrDocument: describeFile(denrDocument),
  }
  return saveDemoRequestStatus({ reference: makeReference('TR'), status: 'Submitted', ...payload })
}

export async function createWaterwayCleaningRequest(input) {
  const result = validateWaterwayCleaningRequest(input)
  if (!result.valid) throw new Error(result.error)
  await delay(240)

  const { photo, ...fields } = result.value
  return saveDemoRequestStatus({ reference: makeReference('WW'), status: 'Submitted', ...fields, photo: describeFile(photo) })
}

export function estimateRecyclables({ materials }) {
  if (!Array.isArray(materials) || materials.length === 0) return null
  return {
    estimatedValue: null,
    estimatedVolumeLiters: materials.reduce((total, material) => total + Number(material.volumeLiters || 0), 0),
    sampleValuePerKg: null,
  }
}

export async function createRecyclablesRequest(input) {
  const result = validateRecyclablesRequest(input)
  if (!result.valid) throw new Error(result.error)
  await delay(240)
  const { photos, ...fields } = result.value
  const estimate = estimateRecyclables(fields)
  return saveDemoRequestStatus({
    reference: makeReference('RC'),
    status: 'Submitted',
    ...fields,
    photos: photos.map(describeFile),
    estimate,
  })
}

export async function joinCommunityEvent({ eventId }) {
  if (typeof eventId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(eventId)) {
    throw new Error('Choose a valid community event.')
  }
  const response = await authenticatedRequest(`/announcements/${eventId}/rsvp`, { method: 'POST', body: {} })
  return { eventId, joined: Boolean(response.data?.id) }
}

export async function submitCommunityFeedback({ type, message }) {
  const response = await authenticatedRequest('/community-feedback', {
    method: 'POST',
    body: { type, message },
  })
  return response.data
}
