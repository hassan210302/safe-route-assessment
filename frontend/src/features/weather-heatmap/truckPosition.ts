import type { Milestone } from '../../lib/api'

/**
 * Where the truck is a number of minutes after departure, as [longitude, latitude].
 * Null before departure and after arrival.
 */
export function truckPositionAt(milestones: Milestone[], minutes: number): [number, number] | null {
  const last = milestones.at(-1)
  if (!last || minutes < 0 || minutes > last[3]) return null

  let low = 0
  let high = milestones.length - 1
  while (high - low > 1) {
    const middle = (low + high) >> 1
    if (milestones[middle]![3] <= minutes) low = middle
    else high = middle
  }
  const [lon1, lat1, , minutes1] = milestones[low]!
  const [lon2, lat2, , minutes2] = milestones[high]!
  const share = minutes2 === minutes1 ? 0 : (minutes - minutes1) / (minutes2 - minutes1)
  return [lon1 + (lon2 - lon1) * share, lat1 + (lat2 - lat1) * share]
}
