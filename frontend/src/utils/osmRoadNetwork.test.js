import test from 'node:test'
import assert from 'node:assert/strict'
import {
  connectRoadSelection,
  connectedRoadSegmentsByName,
  mapOrderedStreetList,
  MAX_ROUTE_ROADS,
  orientStartingRoad,
  parseStreetList,
  removeRoadFromSelection,
  routeCheckpointsFromRoads,
} from './osmRoadNetwork.js'

function road(id, nodeIds, direction = 0, selectable = true, latitude = 14, wayId = id, waySegmentIndex = 0, name = id) {
  return {
    id,
    name,
    wayId,
    waySegmentIndex,
    selectable,
    direction,
    nodeIds,
    coordinates: nodeIds.map((_, index) => [latitude + index * 0.001, 121]),
  }
}

test('selecting a non-adjacent street adds a mapped connection from the route endpoint', () => {
  const roads = [
    road('start', ['1', '2']),
    road('connector', ['2', '3'], 1),
    road('target-0', ['3', '4'], 1, true, 14, 'target-way', 0, 'Target Street'),
    road('target-1', ['4', '5'], 1, true, 14.003, 'target-way', 1, 'Target Street'),
  ]
  const startingRoad = orientStartingRoad(roads[0])

  const result = connectRoadSelection(roads, [startingRoad], roads[2])

  assert.deepEqual(result.roads.map((segment) => segment.id), ['start', 'connector', 'target-0', 'target-1'])
  assert.deepEqual(result.roads.map((segment) => segment.startNodeId), ['1', '2', '3', '4'])
})

test('selecting a street with no mapped connection reports that it cannot be routed', () => {
  const roads = [road('start', ['1', '2']), road('isolated', ['8', '9'])]

  const result = connectRoadSelection(roads, [orientStartingRoad(roads[0])], roads[1])

  assert.deepEqual(result, { roads: [], reason: 'NO_MAPPED_CONNECTION' })
})

test('an explicitly selected restricted street is included in the route', () => {
  const restrictedStreet = {
    ...road('restricted', ['3', '4'], 1, false, 14.002, 'restricted-way', 0, 'Restricted Street'),
    restricted: true,
    routeSelectable: true,
  }
  const roads = [
    road('start', ['1', '2']),
    road('connector', ['2', '3'], 1),
    restrictedStreet,
  ]

  const result = connectRoadSelection(roads, [orientStartingRoad(roads[0])], restrictedStreet)

  assert.deepEqual(result.roads.map((segment) => segment.id), ['start', 'connector', 'restricted'])
  assert.equal(result.roads.at(-1).restricted, true)
})

test('named restricted streets can connect collection route segments', () => {
  const restrictedConnector = {
    ...road('restricted-connector', ['2', '3'], 1, false),
    restricted: true,
    routeSelectable: true,
  }
  const target = road('target', ['3', '4'])
  const roads = [road('start', ['1', '2']), restrictedConnector, target]

  const result = connectRoadSelection(roads, [orientStartingRoad(roads[0])], target)

  assert.deepEqual(result.roads.map((segment) => segment.id), ['start', 'restricted-connector', 'target'])
})

test('unnamed truck-suitable roads connect named streets without becoming route checkpoints', () => {
  const unnamedConnector = {
    ...road('unnamed-connector', ['2', '3'], 1, false),
    name: '',
    routeSelectable: true,
  }
  const target = road('target', ['3', '4'], 1, true, 14.002, 'target-way', 0, 'Target Street')
  const roads = [road('start', ['1', '2']), unnamedConnector, target]

  const result = connectRoadSelection(roads, [orientStartingRoad(roads[0])], target)
  const checkpoints = routeCheckpointsFromRoads(result.roads)

  assert.deepEqual(result.roads.map((segment) => segment.id), ['start', 'unnamed-connector', 'target'])
  assert.ok(checkpoints.every((checkpoint) => checkpoint.streetName !== 'Unnamed road' && checkpoint.streetName !== ''))
  assert.ok(checkpoints.some((checkpoint) => checkpoint.streetName === 'Target Street'))
})

test('same-name highlighting includes only road segments connected to the clicked segment', () => {
  const clicked = road('clicked', ['1', '2'], 1, true, 14, 'clicked-way', 0, 'Mabuhay Street')
  const connected = road('connected', ['2', '3'], 1, true, 14.001, 'connected-way', 0, 'Mabuhay St.')
  const namedConnector = road('connector', ['3', '4'], 1, true, 14.002, 'connector-way', 0, 'Market Street')
  const interrupted = road('interrupted', ['4', '5'], 1, true, 14.003, 'interrupted-way', 0, 'Mabuhay Street')
  const disconnected = road('disconnected', ['8', '9'], 1, true, 14.01, 'far-way', 0, 'Mabuhay Street')

  const result = connectedRoadSegmentsByName(
    [clicked, connected, namedConnector, interrupted, disconnected],
    clicked,
  )

  assert.deepEqual(result.map((segment) => segment.id), ['clicked', 'connected'])
})

test('an unnamed road can be selected and routed without a route-detail stop', () => {
  const unnamedRoad = {
    ...road('unnamed', ['1', '2'], 1, false),
    name: '',
    routeSelectable: true,
  }

  const result = connectRoadSelection([unnamedRoad], [], unnamedRoad)

  assert.deepEqual(result.roads.map((segment) => segment.id), ['unnamed'])
  assert.deepEqual(routeCheckpointsFromRoads(result.roads), [])
})

test('removing a selected middle road reroutes the remaining path through another connection', () => {
  const roads = [
    road('start', ['1', '2'], 1),
    road('removed', ['2', '3'], 1),
    road('finish', ['3', '4'], 1),
    road('detour-a', ['2', '5'], 1),
    road('detour-b', ['5', '3'], 1),
  ]
  const selected = roads.slice(0, 3).map(orientStartingRoad)

  const result = removeRoadFromSelection(roads, selected, roads[1])

  assert.deepEqual(result.roads.map((segment) => segment.id), ['start', 'detour-a', 'detour-b', 'finish'])
})

test('an existing route can continue from its restricted endpoint', () => {
  const restrictedStart = {
    ...road('restricted-start', ['1', '2'], 1, false),
    restricted: true,
    routeSelectable: true,
  }
  const target = road('target', ['2', '3'], 0, true, 14.003)
  const roads = [restrictedStart, target]

  const result = connectRoadSelection(roads, [], target, [14, 121], null, true)
  const disallowedResult = connectRoadSelection(roads, [], target, [14, 121])

  assert.deepEqual(result.roads.map((segment) => segment.id), ['restricted-start@1', 'target'])
  assert.deepEqual(disallowedResult, { roads: [], reason: 'NO_START_ROAD' })
})

test('ordered street lists can include a named restricted street', () => {
  const restrictedStreet = {
    ...road('restricted', ['3', '4'], 1, false, 14.002, 'restricted-way', 0, 'Restricted Street'),
    restricted: true,
    routeSelectable: true,
  }
  const roads = [
    road('start', ['1', '2'], 1, true, 14, 'start-way', 0, 'Start Street'),
    road('connector', ['2', '3'], 1),
    restrictedStreet,
  ]

  const result = mapOrderedStreetList(roads, ['Start Street', 'Restricted Street'])

  assert.deepEqual(result.roads.map((segment) => segment.id), ['start', 'connector', 'restricted'])
})

test('an address anchor starts the generated route on the nearest mapped road', () => {
  const roads = [
    road('start', ['1', '2'], 0, true, 14),
    road('connector', ['2', '3'], 1, true, 14.001),
    road('target-0', ['3', '4'], 1, true, 14.002, 'target-way', 0, 'Target Street'),
    road('target-1', ['4', '5'], 1, true, 14.003, 'target-way', 1, 'Target Street'),
  ]

  const result = connectRoadSelection(roads, [], roads[2], [14, 121])

  assert.deepEqual(result.roads.map((segment) => segment.id), ['start@1', 'connector', 'target-0', 'target-1'])
})

test('street lists start with the first street and end with the last, covering each full mapped way', () => {
  const roads = [
    road('first-0', ['1', '2'], 0, true, 14, 'first-way', 0, 'First Street'),
    road('first-1', ['2', '3'], 0, true, 14.001, 'first-way', 1, 'First Street'),
    road('connector', ['3', '4'], 1),
    road('last-0', ['4', '5'], 1, true, 14.003, 'last-way', 0, 'Last Street'),
    road('last-1', ['5', '6'], 1, true, 14.004, 'last-way', 1, 'Last Street'),
  ]

  const result = mapOrderedStreetList(roads, ['First Street', 'Last Street'])

  assert.deepEqual(result.roads.map((segment) => segment.id), [
    'first-0',
    'first-1',
    'connector',
    'last-0',
    'last-1',
  ])
  assert.equal(result.roads[0].startNodeId, '1')
  assert.equal(result.roads.at(-1).endNodeId, '6')
})

test('abbreviated street names resolve from the selected start and keep that start checkpoint', () => {
  const roads = [
    road('anchor', ['1', '2']),
    road('macabulos-0', ['2', '3'], 0, true, 14.001, 'macabulos-way', 0, 'General F. Macabulos Street'),
    road('macabulos-1', ['3', '4'], 0, true, 14.002, 'macabulos-way', 1, 'General F. Macabulos Street'),
  ]
  const route = mapOrderedStreetList(roads, ['Macabulos St'], [14, 121])
  const checkpoints = routeCheckpointsFromRoads(route.roads, {
    displayName: 'Starting point address',
    position: [14.0005, 121],
  })

  assert.deepEqual(route.roads.map((segment) => segment.id), ['anchor', 'macabulos-0', 'macabulos-1'])
  assert.equal(route.ambiguous.length, 0)
  assert.equal(checkpoints[0].streetName, 'Starting point address')
  assert.equal(checkpoints[0].latitude, '14.0005')
  assert.equal(checkpoints.at(-1).streetName, 'General F. Macabulos Street')
})

test('abbreviated street matches are chosen by distance from the starting point', () => {
  const farConnector = road('far-connector', ['2', '6'], 1, true, 14.001)
  farConnector.coordinates = [[14.001, 121], [14.05, 121]]
  const roads = [
    road('anchor', ['1', '2']),
    road('near-connector', ['2', '3'], 1, true, 14.001),
    road('near-0', ['3', '4'], 0, true, 14.002, 'near-way', 0, 'General F. Macabulos Street'),
    road('near-1', ['4', '5'], 0, true, 14.003, 'near-way', 1, 'General F. Macabulos Street'),
    farConnector,
    road('far-0', ['6', '7'], 0, true, 14.05, 'far-way', 0, 'General F. Macabulos Street'),
    road('far-1', ['7', '8'], 0, true, 14.051, 'far-way', 1, 'General F. Macabulos Street'),
  ]

  const route = mapOrderedStreetList(roads, ['Macabulos St'], [14, 121])

  assert.ok(route.roads.some((segment) => segment.id === 'near-0'))
  assert.ok(route.roads.some((segment) => segment.id === 'near-1'))
  assert.ok(!route.roads.some((segment) => segment.id.startsWith('far-')))
  assert.equal(route.ambiguous.length, 1)
})

test('a selected street that exceeds the configured stop cap reports the route limit', () => {
  const roads = Array.from({ length: MAX_ROUTE_ROADS + 1 }, (_, index) =>
    road(`section-${index}`, [String(index), String(index + 1)], 1, true, 14 + index * 0.001, 'long-way', index))

  const result = connectRoadSelection(roads, [], roads[0])

  assert.deepEqual(result, { roads: [], reason: 'ROUTE_LIMIT' })
})

test('street lists accept up to the route road limit and reject longer lists', () => {
  const names = Array.from({ length: MAX_ROUTE_ROADS }, (_, index) => `Street ${index + 1}`)

  assert.equal(parseStreetList(names.join('\n')).length, MAX_ROUTE_ROADS)
  assert.equal(mapOrderedStreetList([], names.slice(0, 101)).needsStart, true)
  assert.throws(
    () => parseStreetList([...names, 'One more street'].join('\n')),
    new RegExp(`${MAX_ROUTE_ROADS}`),
  )
})
