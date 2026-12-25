export const ROUTE_STREET_MATCH_RADIUS_METERS = 50

export function nearestRouteCheckpoint(checkpoints, position, maxDistance = ROUTE_STREET_MATCH_RADIUS_METERS) {
  if (!Number.isFinite(position?.latitude) || Math.abs(position.latitude) > 90 ||
    !Number.isFinite(position?.longitude) || Math.abs(position.longitude) > 180) {
    return null
  }

  const radians = (degrees) => degrees * Math.PI / 180
  let nearestCheckpoint = null
  let nearestDistance = maxDistance

  for (const checkpoint of checkpoints || []) {
    if (checkpoint.latitude === null || checkpoint.latitude === undefined ||
      checkpoint.longitude === null || checkpoint.longitude === undefined) {
      continue
    }
    const latitude = Number(checkpoint.latitude)
    const longitude = Number(checkpoint.longitude)
    if (!Number.isFinite(latitude) || Math.abs(latitude) > 90 ||
      !Number.isFinite(longitude) || Math.abs(longitude) > 180) {
      continue
    }

    const latitudeDelta = radians(latitude - position.latitude)
    const longitudeDelta = radians(longitude - position.longitude)
    const haversine = Math.min(1, Math.sin(latitudeDelta / 2) ** 2 +
      Math.cos(radians(position.latitude)) * Math.cos(radians(latitude)) *
      Math.sin(longitudeDelta / 2) ** 2)
    const distance = 6371000 * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine))
    if (distance <= nearestDistance) {
      nearestDistance = distance
      nearestCheckpoint = checkpoint
    }
  }

  return nearestCheckpoint
}
