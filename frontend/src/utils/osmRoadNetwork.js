const OVERPASS_ENDPOINT = 'https://overpass-api.de/api/interpreter'
const NOMINATIM_ENDPOINT = 'https://nominatim.openstreetmap.org/search'
const MAX_BOUNDS_SPAN = 0.05
const MAX_AUTO_ROUTE_BOUNDS_SPAN = 0.2
const MAX_WAYS = 2500
export const MAX_ROUTE_STOPS = 200
export const MAX_ROUTE_ROADS = MAX_ROUTE_STOPS - 1
const TRUCK_HIGHWAYS = new Set([
  'primary',
  'primary_link',
  'secondary',
  'secondary_link',
  'tertiary',
  'tertiary_link',
  'unclassified',
  'residential',
  'living_street',
  'service',
])
const ALLOWED_ACCESS = new Set(['yes', 'permissive', 'designated', 'unrestricted'])
const ACCESS_TAGS = ['access', 'vehicle', 'motor_vehicle', 'motorcar', 'hgv']
const SIZE_RESTRICTION_TAGS = ['maxweight', 'maxheight', 'maxwidth', 'maxlength']

function validCoordinate(point) {
  return Number.isFinite(point?.lat) &&
    Number.isFinite(point?.lon) &&
    Math.abs(point.lat) <= 90 &&
    Math.abs(point.lon) <= 180
}

function deniedByAccess(tags) {
  const accessRestricted = ACCESS_TAGS.some((key) => {
    const value = tags[key]?.toLowerCase()
    return value && !ALLOWED_ACCESS.has(value)
  })
  return accessRestricted ||
    SIZE_RESTRICTION_TAGS.some((key) => Boolean(tags[key])) ||
    Object.keys(tags).some((key) => key.endsWith(':conditional') && (
      ACCESS_TAGS.some((accessKey) => key.startsWith(`${accessKey}:`)) ||
      SIZE_RESTRICTION_TAGS.some((restrictionKey) => key.startsWith(`${restrictionKey}:`)) ||
      key === 'oneway:conditional'
    )) ||
    ['reversible', 'alternating'].includes(tags.oneway?.toLowerCase())
}

function oneWayDirection(tags) {
  const value = tags.oneway?.toLowerCase()
  if (value === '-1') return -1
  if (['yes', 'true', '1'].includes(value) || tags.junction === 'roundabout') return 1
  return 0
}

function distanceSquared(left, right) {
  const latitudeScale = Math.cos((left[0] + right[0]) * Math.PI / 360)
  const latitudeDelta = left[0] - right[0]
  const longitudeDelta = (left[1] - right[1]) * latitudeScale
  return latitudeDelta ** 2 + longitudeDelta ** 2
}

function distanceMeters(left, right) {
  const radians = Math.PI / 180
  const latitudeDelta = (right[0] - left[0]) * radians
  const longitudeDelta = (right[1] - left[1]) * radians
  const arc = Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(left[0] * radians) * Math.cos(right[0] * radians) *
    Math.sin(longitudeDelta / 2) ** 2
  return 6_371_000 * 2 * Math.atan2(Math.sqrt(arc), Math.sqrt(1 - arc))
}

class MinHeap {
  items = []

  push(item) {
    this.items.push(item)
    let index = this.items.length - 1
    while (index > 0) {
      const parent = Math.floor((index - 1) / 2)
      if (this.items[parent].cost <= item.cost) break
      this.items[index] = this.items[parent]
      index = parent
    }
    this.items[index] = item
  }

  pop() {
    if (!this.items.length) return null
    const first = this.items[0]
    const last = this.items.pop()
    if (this.items.length) {
      let index = 0
      while (true) {
        const left = index * 2 + 1
        const right = left + 1
        if (left >= this.items.length) break
        const child = right < this.items.length && this.items[right].cost < this.items[left].cost
          ? right
          : left
        if (this.items[child].cost >= last.cost) break
        this.items[index] = this.items[child]
        index = child
      }
      this.items[index] = last
    }
    return first
  }
}

function makeRoadSegments(elements) {
  const ways = elements.filter((element) =>
    element.type === 'way' &&
    Number.isSafeInteger(element.id) &&
    Array.isArray(element.nodes) &&
    Array.isArray(element.geometry) &&
    element.nodes.length === element.geometry.length &&
    element.nodes.length > 1 &&
    element.geometry.every(validCoordinate),
  )

  const waysByNode = new Map()
  for (const way of ways) {
    for (const nodeId of new Set(way.nodes)) {
      if (!waysByNode.has(nodeId)) waysByNode.set(nodeId, new Set())
      waysByNode.get(nodeId).add(way.id)
    }
  }

  const intersections = new Set(
    [...waysByNode].filter(([, wayIds]) => wayIds.size > 1).map(([nodeId]) => nodeId),
  )

  return ways.flatMap((way) => {
    const tags = way.tags || {}
    const name = (tags.name || tags.ref || '').trim()
    const highway = tags.highway || ''
    const accessRestricted = deniedByAccess(tags)
    const truckSuitable = TRUCK_HIGHWAYS.has(highway) && !accessRestricted
    const restricted = !TRUCK_HIGHWAYS.has(highway) || accessRestricted
    const cuts = [0]
    for (let index = 1; index < way.nodes.length - 1; index += 1) {
      if (intersections.has(way.nodes[index])) cuts.push(index)
    }
    cuts.push(way.nodes.length - 1)

    return cuts.slice(1).map((endIndex, partIndex) => {
      const startIndex = cuts[partIndex]
      const coordinates = way.geometry
        .slice(startIndex, endIndex + 1)
        .map(({ lat, lon }) => [lat, lon])
      return {
        id: `${way.id}:${partIndex}`,
        name,
        wayId: String(way.id),
        waySegmentIndex: partIndex,
        nodeIds: way.nodes.slice(startIndex, endIndex + 1).map(String),
        coordinates,
        restricted,
        displayable: Boolean(name) || accessRestricted || truckSuitable,
        selectable: Boolean(name) && !restricted,
        routeSelectable: Boolean(name) || truckSuitable,
        direction: oneWayDirection(tags),
      }
    }).filter((segment) => segment.coordinates.length > 1)
  })
}

function orientFromNode(road, nodeId) {
  const firstNode = road.nodeIds[0]
  const lastNode = road.nodeIds[road.nodeIds.length - 1]
  if (nodeId === firstNode && road.direction >= 0) {
    return { ...road, startNodeId: firstNode, endNodeId: lastNode }
  }
  if (nodeId === lastNode && road.direction <= 0) {
    return {
      ...road,
      nodeIds: [...road.nodeIds].reverse(),
      coordinates: [...road.coordinates].reverse(),
      startNodeId: lastNode,
      endNodeId: firstNode,
    }
  }
  return null
}

function canSelectRouteRoad(road) {
  return Boolean(road?.selectable || road?.routeSelectable)
}

export function orientStartingRoad(road, clickedPosition) {
  if (!canSelectRouteRoad(road)) return null
  if (road.direction !== 0) {
    return orientFromNode(road, road.direction === 1
      ? road.nodeIds[0]
      : road.nodeIds[road.nodeIds.length - 1])
  }

  const first = road.coordinates[0]
  const last = road.coordinates[road.coordinates.length - 1]
  const clicked = clickedPosition && [clickedPosition.lat, clickedPosition.lng]
  const startsAtFirst = !clicked || distanceSquared(clicked, first) <= distanceSquared(clicked, last)
  return orientFromNode(road, startsAtFirst
    ? road.nodeIds[0]
    : road.nodeIds[road.nodeIds.length - 1])
}

export function connectedRoadOptions(roads, selectedRoads) {
  if (!selectedRoads.length) return []
  const endpoint = selectedRoads[selectedRoads.length - 1].endNodeId
  return roads
    .filter(canSelectRouteRoad)
    .map((road) => orientFromNode(road, endpoint))
    .filter(Boolean)
    .sort((left, right) => left.name.localeCompare(right.name))
}

export function connectedRoadSegmentsByName(roads, selectedRoad) {
  const streetName = normalizeStreetName(selectedRoad?.name || '')
  if (!streetName || !Array.isArray(roads)) return []

  const matchingRoads = roads.filter((road) =>
    normalizeStreetName(road.name || '') === streetName &&
    Array.isArray(road.nodeIds) &&
    road.nodeIds.length > 1)
  const selectedId = selectedRoad.sourceId || selectedRoad.id
  const start = matchingRoads.find((road) => road.id === selectedId)
  if (!start) return []

  const roadsByNode = new Map()
  for (const road of matchingRoads) {
    for (const nodeId of road.nodeIds) {
      if (!roadsByNode.has(nodeId)) roadsByNode.set(nodeId, [])
      roadsByNode.get(nodeId).push(road)
    }
  }

  const connectedIds = new Set([start.id])
  const pending = [start]
  while (pending.length) {
    const current = pending.pop()
    for (const nodeId of current.nodeIds) {
      for (const adjacent of roadsByNode.get(nodeId) || []) {
        if (connectedIds.has(adjacent.id)) continue
        connectedIds.add(adjacent.id)
        pending.push(adjacent)
      }
    }
  }
  return matchingRoads.filter((road) => connectedIds.has(road.id))
}

export function closestRoadStart(roads, position, maxDistance = 150, allowRestricted = false) {
  if (
    !Array.isArray(position) ||
    position.length < 2 ||
    !position.every(Number.isFinite) ||
    Math.abs(position[0]) > 90 ||
    Math.abs(position[1]) > 180 ||
    !Number.isFinite(maxDistance) ||
    maxDistance <= 0
  ) {
    return null
  }

  let closest = null
  for (const road of roads) {
    if (!road.selectable && !(allowRestricted && road.routeSelectable)) continue
    const lastIndex = road.nodeIds.length - 1
    for (let index = 0; index <= lastIndex; index += 1) {
      const distance = distanceMeters(position, road.coordinates[index])
      if (distance > maxDistance || (closest && distance >= closest.distanceMeters)) continue

      const canTravelForward = road.direction >= 0 && index < lastIndex
      const canTravelBackward = road.direction <= 0 && index > 0
      if (!canTravelForward && !canTravelBackward) continue
      const travelForward = canTravelForward && (
        !canTravelBackward ||
        distanceSquared(road.coordinates[index], road.coordinates[lastIndex]) <=
          distanceSquared(road.coordinates[index], road.coordinates[0])
      )
      const nodeIds = travelForward
        ? road.nodeIds.slice(index)
        : road.nodeIds.slice(0, index + 1).reverse()
      const coordinates = travelForward
        ? road.coordinates.slice(index)
        : road.coordinates.slice(0, index + 1).reverse()
      if (coordinates.length < 2) continue

      closest = {
        ...road,
        id: `${road.id}@${road.nodeIds[index]}`,
        sourceId: road.id,
        nodeIds,
        coordinates,
        startNodeId: nodeIds[0],
        endNodeId: nodeIds[nodeIds.length - 1],
        distanceMeters: distance,
      }
    }
  }
  return closest
}

export function connectRoadSelection(
  roads,
  selectedRoads,
  selectedRoad,
  startPosition = null,
  clickedPosition = null,
  allowRestrictedStart = false,
) {
  if (!Array.isArray(roads) || !Array.isArray(selectedRoads) || !selectedRoad?.id) {
    return { roads: [], reason: 'ROAD_UNAVAILABLE' }
  }

  const targetId = selectedRoad.sourceId || selectedRoad.id
  const target = roads.find((road) => road.id === targetId)
  if (!canSelectRouteRoad(target)) return { roads: [], reason: 'ROAD_UNAVAILABLE' }
  const sectionsByWay = indexWaySections(roads)
  const variants = wayVariants(roads, target, sectionsByWay)
  if (!variants.length) return { roads: [], reason: 'ROAD_UNAVAILABLE' }

  let currentRoute = selectedRoads
  if (!currentRoute.length && startPosition) {
    const start = closestRoadStart(roads, startPosition, 150, allowRestrictedStart)
    if (!start) return { roads: [], reason: 'NO_START_ROAD' }
    currentRoute = [start]
  }

  if (!currentRoute.length) {
    const click = clickedPosition && [clickedPosition.lat, clickedPosition.lng]
    const firstVariant = click
      ? [...variants].sort((left, right) =>
        distanceSquared(click, left[0].coordinates[0]) -
        distanceSquared(click, right[0].coordinates[0]))[0]
      : variants[0]
    if (firstVariant.length > MAX_ROUTE_ROADS) return { roads: [], reason: 'ROUTE_LIMIT' }
    return { roads: firstVariant }
  }

  const paths = shortestRoadPaths(
    buildRoadAdjacency(roads),
    currentRoute[currentRoute.length - 1].endNodeId,
    new Set([target.id]),
  )

  let bestRoute = null
  let exceedsLimit = false
  for (const variant of variants) {
    const connector = paths.pathTo(variant[0].startNodeId)
    if (!connector) continue
    const nextRoute = [...currentRoute, ...connector, ...variant]
    if (nextRoute.length > MAX_ROUTE_ROADS) {
      exceedsLimit = true
      continue
    }
    const distance = connector.reduce((total, road) => total + roadLength(road), 0) +
      variant.reduce((total, road) => total + roadLength(road), 0)
    if (!bestRoute || distance < bestRoute.distance) {
      bestRoute = { roads: nextRoute, distance }
    }
  }

  if (bestRoute) return { roads: bestRoute.roads }
  return { roads: [], reason: exceedsLimit ? 'ROUTE_LIMIT' : 'NO_MAPPED_CONNECTION' }
}

export function removeRoadFromSelection(roads, selectedRoads, selectedRoad) {
  if (!Array.isArray(roads) || !Array.isArray(selectedRoads) || !selectedRoad?.id) {
    return { roads: [], reason: 'ROAD_UNAVAILABLE' }
  }
  const removedId = selectedRoad.sourceId || selectedRoad.id
  const remaining = selectedRoads.filter((road) => (road.sourceId || road.id) !== removedId)
  if (remaining.length === selectedRoads.length) return { roads: selectedRoads, reason: 'ROAD_NOT_SELECTED' }
  if (remaining.length < 2) return { roads: remaining }

  const blockedRoadIds = new Set(selectedRoads.map((road) => road.sourceId || road.id))
  const adjacency = buildRoadAdjacency(roads)
  const repaired = [remaining[0]]
  for (const nextRoad of remaining.slice(1)) {
    const previousRoad = repaired[repaired.length - 1]
    if (previousRoad.endNodeId !== nextRoad.startNodeId) {
      const paths = shortestRoadPaths(adjacency, previousRoad.endNodeId, blockedRoadIds)
      const connector = paths.pathTo(nextRoad.startNodeId)
      if (!connector) return { roads: [], reason: 'NO_MAPPED_CONNECTION' }
      repaired.push(...connector)
    }
    repaired.push(nextRoad)
    if (repaired.length > MAX_ROUTE_ROADS) return { roads: [], reason: 'ROUTE_LIMIT' }
  }
  return { roads: repaired }
}

export function normalizeStreetName(name) {
  return name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\b(?:st|street)\b\.?/g, ' street ')
    .replace(/\b(?:rd|road)\b\.?/g, ' road ')
    .replace(/\b(?:ave|avenue)\b\.?/g, ' avenue ')
    .replace(/\b(?:blvd|boulevard)\b\.?/g, ' boulevard ')
    .replace(/\b(?:ext|extn|extension)\b\.?/g, ' extension ')
    .replace(/\b(?:compd|compound)\b\.?/g, ' compound ')
    .replace(/\bhalf\s+of\b/g, ' ')
    .replace(/[^a-z0-9]/g, '')
}

function roadNameMatches(requestedName, roadName) {
  const requested = normalizeStreetName(requestedName)
  const mapped = normalizeStreetName(roadName)
  if (!requested || !mapped) return false
  if (requested === mapped) return true

  const roadTypes = ['street', 'road', 'avenue', 'boulevard', 'extension', 'compound']
  const requestedType = roadTypes.find((type) => requested.endsWith(type))
  const mappedType = roadTypes.find((type) => mapped.endsWith(type))
  const requestedBase = requestedType ? requested.slice(0, -requestedType.length) : requested
  const mappedBase = mappedType ? mapped.slice(0, -mappedType.length) : mapped
  const compatibleTypes = !requestedType || !mappedType || requestedType === mappedType
  return compatibleTypes && (
    requestedBase === mappedBase ||
    (requestedBase.length >= 5 && mappedBase.endsWith(requestedBase))
  )
}

export function parseStreetList(value) {
  if (typeof value !== 'string' || value.length > 20_000) {
    throw new Error('Enter a street list under 20,000 characters.')
  }
  const names = value
    .split(/[,;\n]+/)
    .map((name) => name.trim().replace(/^(?:and|to)\s+/i, '').replace(/\s+/g, ' '))
    .filter(Boolean)
  const expandedNames = []
  for (const name of names) {
    const previous = expandedNames.at(-1)
    const roadNumberPrefix = previous?.match(/^(.*\b(?:road|rd)\.?\s*)\d+[a-z]?$/i)
    expandedNames.push(/^\d+[a-z]?$/i.test(name) && roadNumberPrefix
      ? `${roadNumberPrefix[1]}${name}`
      : name)
  }
  if (expandedNames.length > MAX_ROUTE_ROADS) {
    throw new Error(`A route can contain up to ${MAX_ROUTE_ROADS} street names. Split longer routes into sections.`)
  }
  if (!expandedNames.length) throw new Error('Enter at least one street name.')
  return expandedNames
}

function orientRoad(road, reverse = false) {
  const nodeIds = reverse ? [...road.nodeIds].reverse() : [...road.nodeIds]
  const coordinates = reverse ? [...road.coordinates].reverse() : [...road.coordinates]
  return {
    ...road,
    nodeIds,
    coordinates,
    sourceId: road.id,
    startNodeId: nodeIds[0],
    endNodeId: nodeIds[nodeIds.length - 1],
  }
}

function roadLength(road) {
  return road.coordinates.slice(1).reduce((length, coordinate, index) =>
    length + distanceMeters(road.coordinates[index], coordinate), 0)
}

function indexWaySections(roads) {
  const sectionsByWay = new Map()
  for (const road of roads) {
    if (!canSelectRouteRoad(road) || !road.wayId) continue
    if (!sectionsByWay.has(road.wayId)) sectionsByWay.set(road.wayId, [])
    sectionsByWay.get(road.wayId).push(road)
  }
  for (const sections of sectionsByWay.values()) {
    sections.sort((left, right) => (left.waySegmentIndex ?? 0) - (right.waySegmentIndex ?? 0))
  }
  return sectionsByWay
}

function waySections(roads, target, sectionsByWay = indexWaySections(roads)) {
  return target.wayId ? sectionsByWay.get(target.wayId) || [target] : [target]
}

function wayVariants(roads, target, sectionsByWay) {
  const sections = waySections(roads, target, sectionsByWay)
  if (!sections.length) return []
  const variants = []
  if (sections.every((road) => road.direction >= 0)) {
    variants.push(sections.map((road) => orientRoad(road)))
  }
  if (sections.every((road) => road.direction <= 0)) {
    variants.push([...sections].reverse().map((road) => orientRoad(road, true)))
  }
  return variants
}

function distinctWayTargets(sections) {
  const targets = new Map()
  for (const section of sections) {
    const key = section.wayId || section.id
    if (!targets.has(key)) targets.set(key, section)
  }
  return [...targets.values()]
}

function buildRoadAdjacency(roads) {
  const adjacency = new Map()
  const add = (road) => {
    if (!adjacency.has(road.startNodeId)) adjacency.set(road.startNodeId, [])
    adjacency.get(road.startNodeId).push(road)
  }

  for (const road of roads) {
    if (!canSelectRouteRoad(road) || road.nodeIds.length < 2) continue
    if (road.direction >= 0) add(orientRoad(road))
    if (road.direction <= 0) add(orientRoad(road, true))
  }
  return adjacency
}

function shortestRoadPaths(adjacency, startNodeId, blockedRoadIds) {
  const distances = new Map([[startNodeId, 0]])
  const previous = new Map()
  const pending = new MinHeap()
  pending.push({ nodeId: startNodeId, cost: 0 })
  while (pending.items.length) {
    const current = pending.pop()
    if (current.cost !== distances.get(current.nodeId)) continue
    for (const road of adjacency.get(current.nodeId) || []) {
      if (blockedRoadIds.has(road.sourceId)) continue
      const nextCost = current.cost + roadLength(road)
      if (nextCost >= (distances.get(road.endNodeId) ?? Infinity)) continue
      distances.set(road.endNodeId, nextCost)
      previous.set(road.endNodeId, { nodeId: current.nodeId, road })
      pending.push({ nodeId: road.endNodeId, cost: nextCost })
    }
  }

  return {
    distances,
    pathTo(targetNodeId) {
      if (!distances.has(targetNodeId)) return null
      const path = []
      let currentNodeId = targetNodeId
      while (currentNodeId !== startNodeId) {
        const step = previous.get(currentNodeId)
        if (!step) return null
        path.push(step.road)
        currentNodeId = step.nodeId
      }
      return path.reverse()
    },
  }
}

function nearestRoadSections(roads, position, maxDistance = 150) {
  let closestDistance = Infinity
  let sections = []
  for (const road of roads) {
    if (!canSelectRouteRoad(road)) continue
    const distance = road.coordinates.reduce((closest, coordinate) =>
      Math.min(closest, distanceMeters(position, coordinate)), Infinity)
    if (distance > maxDistance) continue
    if (distance < closestDistance - 1) {
      closestDistance = distance
      sections = [road]
    } else if (Math.abs(distance - closestDistance) <= 1) {
      sections.push(road)
    }
  }
  if (distinctWayTargets(sections).length > 200) {
    throw new Error('Too many streets are equally close to this point. Zoom in and load a smaller area.')
  }
  return { sections, distanceMeters: closestDistance }
}

export function mapOrderedStreetList(roads, streetNames, startPosition = null) {
  if (!Array.isArray(roads) || !Array.isArray(streetNames) || !streetNames.length) {
    throw new Error('Load mapped streets and enter an ordered street list first.')
  }
  if (streetNames.length > MAX_ROUTE_ROADS) {
    throw new Error(`A route can contain up to ${MAX_ROUTE_ROADS} street names. Split longer routes into sections.`)
  }
  if (streetNames.some((name) =>
    typeof name !== 'string' || !name.trim() || name.length > 160)) {
    throw new Error('Check the street list. Each street name must be under 160 characters.')
  }

  const matches = streetNames.map((name) =>
    roads.filter((road) => canSelectRouteRoad(road) && roadNameMatches(name, road.name)))
  const ambiguous = streetNames.flatMap((name, index) =>
    distinctWayTargets(matches[index]).length > 1
      ? [{ name, count: distinctWayTargets(matches[index]).length }]
      : [])
  if (matches.some((sections) => distinctWayTargets(sections).length > 200)) {
    throw new Error('A street name matches too many mapped sections. Zoom in and load a smaller area.')
  }

  const adjacency = buildRoadAdjacency(roads)
  const sectionsByWay = indexWaySections(roads)
  const nodePositions = new Map()
  for (const road of roads) {
    road.nodeIds.forEach((nodeId, index) => nodePositions.set(nodeId, road.coordinates[index]))
  }

  const anchor = startPosition && nearestRoadNode(roads, startPosition, 150)
  if (startPosition && !anchor) {
    return { roads: [], unmatched: [], ambiguous, outOfRange: true }
  }

  let states
  let firstTargetIndex
  let initialRouteLimit = false
  if (anchor) {
    states = [{
      endNodeId: anchor.nodeId,
      roads: [],
      totalDistanceMeters: 0,
      fallbacks: [],
    }]
    firstTargetIndex = 0
  } else if (matches[0].length) {
    const firstVariants = distinctWayTargets(matches[0]).flatMap((road) =>
      wayVariants(roads, road, sectionsByWay))
    initialRouteLimit = firstVariants.some((variant) => variant.length > MAX_ROUTE_ROADS)
    states = firstVariants
      .filter((variant) => variant.length <= MAX_ROUTE_ROADS)
      .map((variant) => ({
        endNodeId: variant[variant.length - 1].endNodeId,
        roads: variant,
        totalDistanceMeters: variant.reduce((total, section) => total + roadLength(section), 0),
        fallbacks: [],
      }))
    firstTargetIndex = 1
  } else {
    return { roads: [], unmatched: [streetNames[0]], ambiguous, needsStart: true }
  }
  if (!states.length && initialRouteLimit) {
    return { roads: [], unmatched: [], ambiguous, routeLimit: true }
  }

  let work = 0
  const nearbyCache = new Map()
  for (let targetIndex = firstTargetIndex; targetIndex < streetNames.length; targetIndex += 1) {
    const exactSections = matches[targetIndex]
    const nextStates = new Map()
    let foundNearbyRoad = false
    let routeLimit = false
    for (const state of states) {
      const position = nodePositions.get(state.endNodeId)
      let nearby = { sections: exactSections, distanceMeters: null }
      if (!exactSections.length && position) {
        nearby = nearbyCache.get(state.endNodeId)
        if (!nearby) {
          nearby = nearestRoadSections(roads, position)
          nearbyCache.set(state.endNodeId, nearby)
        }
      }
      if (nearby.sections.length) foundNearbyRoad = true
      const targets = distinctWayTargets(nearby.sections).map((road) => ({
        road,
        fallback: exactSections.length
          ? null
          : { requestedName: streetNames[targetIndex], mappedName: road.name, distanceMeters: nearby.distanceMeters },
      }))

      for (const { road: target, fallback } of targets) {
        const blockedRoadIds = new Set([target.id])
        const paths = shortestRoadPaths(adjacency, state.endNodeId, blockedRoadIds)
        for (const variant of wayVariants(roads, target, sectionsByWay)) {
          work += 1
          if (work > 25_000) {
            throw new Error('There are too many possible street matches. Zoom in, load a smaller area, or simplify the street list.')
          }
          const connector = paths.pathTo(variant[0].startNodeId)
          if (!connector) continue
          if (state.roads.length + connector.length + variant.length > MAX_ROUTE_ROADS) {
            routeLimit = true
            continue
          }
          const routeRoads = [...state.roads, ...connector, ...variant]
          const totalDistanceMeters = state.totalDistanceMeters +
            (paths.distances.get(variant[0].startNodeId) || 0) +
            variant.reduce((total, section) => total + roadLength(section), 0)
          const key = variant[variant.length - 1].endNodeId
          const existing = nextStates.get(key)
          if (!existing || totalDistanceMeters < existing.totalDistanceMeters) {
            nextStates.set(key, {
              endNodeId: variant[variant.length - 1].endNodeId,
              roads: routeRoads,
              totalDistanceMeters,
              fallbacks: fallback ? [...state.fallbacks, fallback] : state.fallbacks,
            })
          }
        }
      }
    }
    states = [...nextStates.values()]
    if (!states.length) {
      return {
        roads: [],
        unmatched: exactSections.length || foundNearbyRoad ? [] : [streetNames[targetIndex]],
        ambiguous,
        disconnected: true,
        routeLimit,
      }
    }
    if (states.length > 2_000) {
      throw new Error('There are too many connected route options. Zoom in and load a smaller area.')
    }
  }

  states.sort((left, right) => left.totalDistanceMeters - right.totalDistanceMeters)
  const route = states[0]
  return {
    roads: route.roads,
    totalDistanceMeters: route.totalDistanceMeters,
    unmatched: [],
    ambiguous,
    fallbacks: route.fallbacks,
  }
}

function nearestRoadNode(roads, position, maxDistance) {
  if (
    !Array.isArray(position) ||
    position.length < 2 ||
    !position.every(Number.isFinite) ||
    Math.abs(position[0]) > 90 ||
    Math.abs(position[1]) > 180 ||
    !Number.isFinite(maxDistance) ||
    maxDistance <= 0
  ) {
    return null
  }
  let closest = null
  for (const road of roads) {
    if (!canSelectRouteRoad(road)) continue
    road.nodeIds.forEach((nodeId, index) => {
      const distance = distanceMeters(position, road.coordinates[index])
      if (distance <= maxDistance && (!closest || distance < closest.distanceMeters)) {
        closest = {
          nodeId,
          position: road.coordinates[index],
          roadName: road.name,
          distanceMeters: distance,
        }
      }
    })
  }
  return closest
}

export function routeCheckpointsFromRoads(roads, selectedStart = null) {
  if (!roads.length) return []
  const namedRoads = roads.filter((road) => road.name?.trim())
  const firstRoad = namedRoads[0]
  const selectedPosition = selectedStart?.position
  const hasSelectedPosition = Array.isArray(selectedPosition) &&
    selectedPosition.length >= 2 &&
    selectedPosition.every(Number.isFinite) &&
    Math.abs(selectedPosition[0]) <= 90 &&
    Math.abs(selectedPosition[1]) <= 180
  const startName = selectedStart?.displayName?.split(',')[0]?.trim().slice(0, 160) || firstRoad?.name
  if (!startName) return []
  const [startLatitude, startLongitude] = hasSelectedPosition ? selectedPosition : firstRoad.coordinates[0]
  const start = {
    streetName: startName,
    latitude: String(startLatitude),
    longitude: String(startLongitude),
  }
  const stops = namedRoads.map((road) => {
    const [latitude, longitude] = road.coordinates[road.coordinates.length - 1]
    return {
      streetName: road.name,
      latitude: String(latitude),
      longitude: String(longitude),
    }
  })
  return [start, ...stops]
}

export async function searchOsmAddresses(query, signal) {
  const address = typeof query === 'string' ? query.trim() : ''
  if (address.length < 3 || address.length > 200) {
    throw new Error('Enter an address between 3 and 200 characters.')
  }
  const params = new URLSearchParams({
    q: address,
    format: 'jsonv2',
    limit: '5',
    addressdetails: '1',
    countrycodes: 'ph',
  })
  let response
  try {
    response = await fetch(`${NOMINATIM_ENDPOINT}?${params}`, {
      headers: { Accept: 'application/json' },
      signal,
    })
  } catch (error) {
    if (error.name === 'AbortError') throw error
    throw new Error('Address search is unavailable. Try again later or use the map.', { cause: error })
  }
  if (!response.ok) {
    throw new Error('Address search is busy or unavailable. Try again later or use the map.')
  }

  let results
  try {
    results = await response.json()
  } catch (error) {
    throw new Error('Address search returned unreadable results. Try again later.', { cause: error })
  }
  const addresses = Array.isArray(results)
    ? results.flatMap((result) => {
        const latitude = Number(result.lat)
        const longitude = Number(result.lon)
        if (
          !Number.isFinite(latitude) ||
          !Number.isFinite(longitude) ||
          Math.abs(latitude) > 90 ||
          Math.abs(longitude) > 180 ||
          typeof result.display_name !== 'string'
        ) {
          return []
        }
        return [{
          id: String(result.place_id || `${latitude},${longitude}`),
          displayName: result.display_name,
          position: [latitude, longitude],
        }]
      })
    : []
  if (!addresses.length) {
    throw new Error('No matching address was found in the Philippines. Try a nearby street or barangay.')
  }
  return addresses
}

export async function loadOsmRoadNetwork(bounds, signal, maxBoundsSpan = MAX_BOUNDS_SPAN) {
  if (!Array.isArray(bounds) || bounds.length !== 4 || !bounds.every(Number.isFinite)) {
    throw new Error('Map area is not ready. Move or zoom the map, then try again.')
  }
  const [south, west, north, east] = bounds
  if (
    south < -90 || north > 90 || west < -180 || east > 180 ||
    north <= south || east <= west
  ) {
    throw new Error('Map area is invalid. Move or zoom the map, then try again.')
  }
  if (
    !Number.isFinite(maxBoundsSpan) ||
    maxBoundsSpan <= 0 ||
    maxBoundsSpan > MAX_AUTO_ROUTE_BOUNDS_SPAN ||
    north - south > maxBoundsSpan ||
    east - west > maxBoundsSpan
  ) {
    throw new Error('Zoom in to a smaller area before loading streets.')
  }

  const query = `[out:json][timeout:25];way["highway"](${south},${west},${north},${east});out body geom;`
  let response
  try {
    response = await fetch(OVERPASS_ENDPOINT, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
      },
      body: new URLSearchParams({ data: query }),
      signal,
    })
  } catch (error) {
    if (error.name === 'AbortError') throw error
    throw new Error('OpenStreetMap road data is unavailable. Try again later or enter stops manually.', { cause: error })
  }
  if (!response.ok) {
    throw new Error('OpenStreetMap road data is busy or unavailable. Try again later or enter stops manually.')
  }
  const contentLength = Number(response.headers.get('content-length'))
  if (contentLength > 5_000_000) {
    throw new Error('This area has too much road data. Zoom in and try again.')
  }

  let payload
  try {
    payload = await response.json()
  } catch (error) {
    throw new Error('OpenStreetMap returned unreadable road data. Try again later.', { cause: error })
  }
  const ways = Array.isArray(payload.elements)
    ? payload.elements.filter((element) => element.type === 'way')
    : []
  if (ways.length > MAX_WAYS) {
    throw new Error('This area has too much road data. Zoom in and try again.')
  }
  if (!ways.length) {
    throw new Error('No mapped roads were found in this area. Move the map or enter stops manually.')
  }
  return makeRoadSegments(ways)
}
