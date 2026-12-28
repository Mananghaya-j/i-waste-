import {
  validateModule3PickupRequest,
  validateRecyclablesRequest,
  validateSearchQuery,
  validateTreeMaintenanceRequest,
  validateWaterwayCleaningRequest,
} from '../utils/validation.js'
import { authenticatedRequest, publicAssetUrl, publicMultipartRequest, publicRequest } from './authApi.js'

const delay = (duration = 180) => new Promise((resolve) => setTimeout(resolve, duration))

export async function trackServiceRequest(reference) {
  if (typeof reference !== 'string' || !reference.trim()) throw new Error('Enter a request reference to track.')
  const response = await publicRequest(`/requests/track/${encodeURIComponent(reference.trim())}`)
  return response.data
}

const directory = [
  { label: 'Route B-12 · Rizal St.', category: 'Route' },
  { label: 'Module 3 · Waste & cooking oil pickup', category: 'Service' },
  { label: 'Module 4 · Tree & waterway requests', category: 'Service' },
  { label: 'Module 5 · Sell recyclables', category: 'Service' },
]

function appendRequestField(formData, name, value) {
  if (value !== undefined && value !== null && value !== '') formData.append(name, String(value))
}

function submittedRequest(response) {
  const record = response?.data
  if (!record || typeof record.referenceNo !== 'string' || typeof record.status !== 'string') {
    throw new Error('The server returned an invalid request confirmation.')
  }
  return { reference: record.referenceNo, status: record.status }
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

  const { photo, requestCategory, specialWasteType, ...fields } = result.value
  const body = new FormData()
  appendRequestField(body, 'fullName', fields.fullName)
  appendRequestField(body, 'contactNumber', fields.contactNumber)
  appendRequestField(body, 'address', fields.address)
  appendRequestField(body, 'category', { normal: 'NORMAL', special: 'SPECIAL', oil: 'COOKING_OIL' }[requestCategory])
  if (requestCategory === 'special') {
    appendRequestField(body, 'specialWasteType', specialWasteType[0])
    const additionalTypes = specialWasteType.slice(1)
    if (additionalTypes.length) {
      appendRequestField(body, 'description', [
        fields.description,
        `Additional selected waste types: ${additionalTypes.join(', ')}`,
      ].filter(Boolean).join('\n\n'))
    }
    appendRequestField(body, 'otherWaste', fields.otherWaste)
  } else {
    appendRequestField(body, 'description', fields.description)
  }
  appendRequestField(body, 'oilQuantityLiters', fields.oilQuantityLiters)
  body.append('photo', photo)
  const response = await publicMultipartRequest('/pickup-requests', body)
  const truckDispatchGroup = {
    normal: 'Normal Waste',
    special: 'Special Waste',
    oil: 'Cooking Oil Collection',
  }[requestCategory]
  return { ...submittedRequest(response), truckDispatchGroup }
}

export async function createTreeMaintenanceRequest(input) {
  const result = validateTreeMaintenanceRequest(input)
  if (!result.valid) throw new Error(result.error)

  const { photo, denrDocument, ...fields } = result.value
  const body = new FormData()
  for (const [name, value] of Object.entries({
    fullName: fields.fullName,
    contactNumber: fields.contactNumber,
    location: fields.location,
    landClassification: fields.landClassification.toUpperCase(),
    requestType: fields.requestType.toUpperCase(),
    treeType: fields.treeType,
    hazardDescription: fields.hazardDescription,
    denrDocumentReference: fields.denrDocumentReference,
    instructionsAccepted: String(fields.instructionsAccepted),
  })) appendRequestField(body, name, value)
  if (denrDocument) body.append('denrDocument', denrDocument)
  body.append('photo', photo)
  const response = await publicMultipartRequest('/tree-requests', body)
  return submittedRequest(response)
}

export async function createWaterwayCleaningRequest(input) {
  const result = validateWaterwayCleaningRequest(input)
  if (!result.valid) throw new Error(result.error)

  const { photo, issueType, ...fields } = result.value
  const body = new FormData()
  appendRequestField(body, 'fullName', fields.fullName)
  appendRequestField(body, 'contactNumber', fields.contactNumber)
  appendRequestField(body, 'location', fields.location)
  appendRequestField(body, 'issueType', issueType[0])
  appendRequestField(body, 'description', [
    fields.description,
    issueType.length > 1 ? `Additional selected waterway services: ${issueType.slice(1).join(', ')}` : '',
  ].filter(Boolean).join('\n\n'))
  body.append('photo', photo)
  const response = await publicMultipartRequest('/waterway-requests', body)
  return submittedRequest(response)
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
  const { photos, ...fields } = result.value
  const body = new FormData()
  appendRequestField(body, 'fullName', fields.fullName)
  appendRequestField(body, 'contactNumber', fields.contactNumber)
  appendRequestField(body, 'materialType', fields.materials[0].materialType)
  appendRequestField(body, 'materials', JSON.stringify(fields.materials.map(({ materialType, otherMaterialType, volumeLiters }) => ({
    materialType,
    otherMaterialType,
    volumeLiters,
  }))))
  appendRequestField(body, 'pickupAddress', fields.pickupAddress)
  appendRequestField(body, 'fulfillment', fields.fulfillment)
  appendRequestField(body, 'preferredDate', fields.preferredDate)
  if (fields.fulfillment === 'Pickup') photos.forEach((photo) => body.append('photos', photo))
  const response = await publicMultipartRequest('/recyclables-requests', body)
  return { ...submittedRequest(response), materials: fields.materials }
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
