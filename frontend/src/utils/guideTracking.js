export function distanceBetweenMeters(first, second) {
  const radians = (degrees) => degrees * Math.PI / 180
  const latitudeDelta = radians(second.lat - first.lat)
  const longitudeDelta = radians(second.lng - first.lng)
  const value = Math.min(1, Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(radians(first.lat)) * Math.cos(radians(second.lat)) *
    Math.sin(longitudeDelta / 2) ** 2)
  return 6371000 * 2 * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value))
}

export function shouldSendGuidePing(previous, next) {
  if (!previous) return true
  const distance = distanceBetweenMeters(previous, next)
  if (distance < 1) return false
  return distance >= 25 || next.recorded_at - previous.recorded_at >= 20000
}
