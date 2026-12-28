function checkpointIndex(checkpoint, route, fallbackIndex) {
  const byId = checkpoint.routeCheckpointId
    ? route.streets.findIndex((street) => street.id === checkpoint.routeCheckpointId)
    : -1
  if (byId >= 0) return byId
  const byName = route.streets.findIndex((street) => street.name.toLocaleLowerCase() === checkpoint.streetName.toLocaleLowerCase())
  return byName >= 0 ? byName : fallbackIndex
}

function validPosition(position) {
  return Array.isArray(position) &&
    position.length >= 2 &&
    Number.isFinite(position[0]) &&
    Number.isFinite(position[1]) &&
    Math.abs(position[0]) <= 90 &&
    Math.abs(position[1]) <= 180
}

export const ROUTE_STREET_MATCH_RADIUS_METERS = 50

export function normalizeStreetName(name) {
  return String(name || '')
    .normalize('NFKC')
    .toLocaleLowerCase()
    .replace(/\b(street|avenue|road|boulevard|highway)\b/g, (_, suffix) => ({
      street: 'st',
      avenue: 'ave',
      road: 'rd',
      boulevard: 'blvd',
      highway: 'hwy',
    })[suffix])
    .replace(/[.,]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function mergeRouteStreets(streets = []) {
  const groups = new Map()
  streets.forEach((street, checkpointIndex) => {
    const key = normalizeStreetName(street.name)
    if (!key) return
    const existing = groups.get(key)
    if (existing) existing.checkpointIndexes.push(checkpointIndex)
    else groups.set(key, { ...street, checkpointIndexes: [checkpointIndex] })
  })
  return [...groups.values()]
}

export function uniqueRouteStreets(streets = []) {
  return mergeRouteStreets(streets).map((street) => Object.fromEntries(
    Object.entries(street).filter(([key]) => key !== 'checkpointIndexes'),
  ))
}

export function nearestRouteCheckpointIndex(streets = [], position, maxDistance = ROUTE_STREET_MATCH_RADIUS_METERS) {
  if (!validPosition(position)) return -1
  const radians = (degrees) => degrees * Math.PI / 180
  let nearestIndex = -1
  let nearestDistance = maxDistance

  streets.forEach((street, index) => {
    if (!validPosition(street.position)) return
    const [latitude, longitude] = street.position
    const latitudeDelta = radians(latitude - position[0])
    const longitudeDelta = radians(longitude - position[1])
    const haversine = Math.min(1, Math.sin(latitudeDelta / 2) ** 2 +
      Math.cos(radians(position[0])) * Math.cos(radians(latitude)) *
      Math.sin(longitudeDelta / 2) ** 2)
    const distance = 6371000 * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine))
    if (distance <= nearestDistance) {
      nearestDistance = distance
      nearestIndex = index
    }
  })

  return nearestIndex
}

export function guideLocationsNearAssignedRoute(locations = [], routeId, streets = []) {
  if (typeof routeId !== 'string' || !routeId) return []
  return locations.filter((location) =>
    location?.route_id === routeId &&
    nearestRouteCheckpointIndex(streets, [location.lat, location.lng]) >= 0,
  )
}

export function nearestRouteId(routes, location) {
  if (!validPosition(location)) return null

  const [latitude, longitude] = location
  const radians = (degrees) => degrees * Math.PI / 180
  let nearestRouteId = null
  let nearestDistance = Infinity

  for (const route of routes) {
    for (const street of route.streets || []) {
      if (!validPosition(street.position)) continue
      const [stopLatitude, stopLongitude] = street.position
      const latitudeDelta = radians(stopLatitude - latitude)
      const longitudeDelta = radians(stopLongitude - longitude)
      const haversine = Math.min(1, Math.sin(latitudeDelta / 2) ** 2 +
        Math.cos(radians(latitude)) * Math.cos(radians(stopLatitude)) *
        Math.sin(longitudeDelta / 2) ** 2)
      const distance = 6371000 * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine))

      if (distance < nearestDistance) {
        nearestDistance = distance
        nearestRouteId = route.id
      }
    }
  }

  return nearestRouteId
}

export function liveTrackingSnapshot(trips, updatedAt = new Date().toISOString()) {
  const activeTrips = trips.filter((trip) => trip.status === 'ACTIVE')
  const trip = activeTrips.find((item) => item.route)
  if (!trip) {
    return { activeTrucks: activeTrips.length, activeRoute: null, routeProgress: 0, streetsCompleted: 0, streetsTotal: 0, lastUpdated: updatedAt }
  }

  const routeStops = [...(trip.route.checkpoints || [])].sort((a, b) => a.sequence - b.sequence)
  const recordedStops = [...(trip.checkpoints || [])].sort((a, b) => new Date(a.arrivedAt) - new Date(b.arrivedAt))
  const completedStopKeys = new Set(recordedStops
    .filter((checkpoint) => checkpoint.completed)
    .map((checkpoint) => checkpoint.routeCheckpointId || checkpoint.streetName.toLocaleLowerCase()))
  const currentStreet = trip.truck.currentStreet ||
    [...recordedStops].reverse().find((checkpoint) => !checkpoint.completed)?.streetName || null
  const checkpoints = routeStops.map((stop) => {
    const done = completedStopKeys.has(stop.id) || completedStopKeys.has(stop.streetName.toLocaleLowerCase())
    const current = !done && currentStreet?.toLocaleLowerCase() === stop.streetName.toLocaleLowerCase()
    const latitude = stop.latitude === null ? null : Number(stop.latitude)
    const longitude = stop.longitude === null ? null : Number(stop.longitude)
    return {
      name: stop.streetName,
      state: done ? 'done' : current ? 'current' : 'pending',
      position: Number.isFinite(latitude) && Number.isFinite(longitude) ? [latitude, longitude] : null,
    }
  })
  const streetsCompleted = checkpoints.filter((stop) => stop.state === 'done').length
  const streetsTotal = checkpoints.length || recordedStops.length
  const latitude = trip.latitude === null ? null : Number(trip.latitude)
  const longitude = trip.longitude === null ? null : Number(trip.longitude)
  const truckPosition = validPosition([latitude, longitude])
    ? [latitude, longitude]
    : null

  return {
    activeTrucks: activeTrips.length,
    routeProgress: streetsTotal ? Math.round((streetsCompleted / streetsTotal) * 100) : 0,
    streetsCompleted,
    streetsTotal,
    lastUpdated: updatedAt,
    activeRoute: {
      routeId: trip.routeId,
      tripNo: trip.tripNo,
      truckId: trip.truck.truckId,
      plateNumber: trip.truck.plateNumber,
      guideAssigned: Boolean(trip.guideAssigned ?? trip.guideId ?? trip.guide),
      currentStreet,
      lastCheckpointAt: recordedStops.at(-1)?.arrivedAt || null,
      nextStreet: checkpoints.find((stop) => stop.state === 'pending')?.name || null,
      finalStop: routeStops.at(-1)?.streetName || null,
      truckPosition,
      checkpoints: checkpoints.filter((stop) => stop.position),
    },
  }
}

export function estimateArrivals(ticket, route, tickets) {
  const samples = route.streets.map(() => [])
  for (const pastTicket of tickets) {
    if (pastTicket.routeId !== route.id || !pastTicket.checkpoints.length) continue
    let previousAt = new Date(pastTicket.routeStart).getTime()
    pastTicket.checkpoints.forEach((checkpoint, index) => {
      const streetIndex = checkpointIndex(checkpoint, route, index)
      const arrivedAt = new Date(checkpoint.arrivedAt).getTime()
      if (streetIndex >= 0 && streetIndex < samples.length && arrivedAt > previousAt) {
        samples[streetIndex].push((arrivedAt - previousAt) / 60000)
      }
      if (arrivedAt > previousAt) previousAt = arrivedAt
    })
  }
  const averages = samples.map((durations) => durations.length
    ? durations.reduce((total, duration) => total + duration, 0) / durations.length
    : null)
  const allSamples = samples.flat()
  const averageStopMinutes = allSamples.length
    ? allSamples.reduce((total, duration) => total + duration, 0) / allSamples.length
    : null
  const actualTimes = new Map()
  ticket.checkpoints.forEach((checkpoint, index) => {
    const streetIndex = checkpointIndex(checkpoint, route, index)
    if (streetIndex >= 0 && streetIndex < route.streets.length) {
      actualTimes.set(streetIndex, checkpoint.arrivedAt)
    }
  })

  const currentIndex = actualTimes.size ? Math.max(...actualTimes.keys()) : -1
  let predictedAt = new Date(actualTimes.get(currentIndex) || ticket.routeStart).getTime()
  const estimates = new Map()
  for (let index = currentIndex + 1; index < route.streets.length; index += 1) {
    const minutes = averages[index] ?? averageStopMinutes
    if (minutes === null || !Number.isFinite(predictedAt)) break
    predictedAt += minutes * 60000
    estimates.set(index, new Date(predictedAt).toISOString())
  }

  return { actualTimes, estimates, sampleCount: allSamples.length }
}
