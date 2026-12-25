import * as truckService from '../services/truckService.js'
import { subscribeToTrackingUpdates } from '../services/trackingEvents.js'

export function streamPublicTracking(req, res) {
  res.status(200).set({
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  })
  res.flushHeaders()

  const unsubscribe = subscribeToTrackingUpdates(res)
  const heartbeat = setInterval(() => res.write(': keep-alive\n\n'), 25000)
  const cleanup = () => {
    clearInterval(heartbeat)
    unsubscribe()
  }

  res.once('close', cleanup)
  res.write('event: connected\ndata: {}\n\n')
}

export async function listTrucks(req, res) {
  res.json(await truckService.listTrucks(req))
}

export async function createTruck(req, res) {
  res.status(201).json({ data: await truckService.createTruck(req.body, req) })
}

export async function updateTruck(req, res) {
  res.json({ data: await truckService.updateTruck(req.params.id, req.body, req) })
}

export async function lookupQr(req, res) {
  res.json({ data: await truckService.lookupQr(req.params.code, req) })
}

export async function routes(req, res) {
  res.json({ data: await truckService.listRoutes() })
}

export async function manageRoutes(req, res) {
  res.json({ data: await truckService.listRoutes({ includeInactive: true }) })
}

export async function saveRoute(req, res) {
  res.status(req.params.id ? 200 : 201).json({ data: await truckService.saveRoute(req.body, req, req.params.id) })
}

export async function deleteRoute(req, res) {
  res.json({ data: await truckService.deleteRoute(req.params.id, req) })
}

export async function createTrip(req, res) {
  res.status(201).json({ data: await truckService.createTrip(req.body, req) })
}

export async function getGuideActiveTrip(req, res) {
  res.json({ data: await truckService.getGuideActiveTrip(req) })
}

export async function updateGuideTripPosition(req, res) {
  res.json({ data: await truckService.updateGuideTripPosition(req.params.id, req.body, req) })
}

export async function addCheckpoint(req, res) {
  res.status(201).json({ data: await truckService.addCheckpoint(req.params.id, req.body, req) })
}

export async function setTripPosition(req, res) {
  res.json({ data: await truckService.setTripPosition(req.params.id, req.body, req) })
}

export async function changeTripRoute(req, res) {
  res.json({ data: await truckService.changeTripRoute(req.params.id, req.body, req) })
}

export async function cancelTrip(req, res) {
  res.json({ data: await truckService.cancelTrip(req.params.id, req) })
}

export async function completeTrip(req, res) {
  res.json({ data: await truckService.completeTrip(req.params.id, req) })
}

export async function getTrip(req, res) {
  res.json({ data: await truckService.getTrip(req.params.id) })
}

export async function listTrips(req, res) {
  res.json(await truckService.listTrips(req))
}

export async function listTripRouteChanges(req, res) {
  res.json({ data: await truckService.listTripRouteChanges(req.query.truckId) })
}

export async function listPublicTrips(req, res) {
  res.json({ data: await truckService.listPublicTrips(req) })
}
