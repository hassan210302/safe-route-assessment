const EARTH_RADIUS_MILES = 3958.8
const toRadians = (degrees: number) => (degrees * Math.PI) / 180

function haversineMiles([lon1, lat1]: [number, number], [lon2, lat2]: [number, number]): number {
  const dLat = toRadians(lat2 - lat1)
  const dLon = toRadians(lon2 - lon1)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.sin(dLon / 2) ** 2
  return 2 * EARTH_RADIUS_MILES * Math.asin(Math.sqrt(a))
}

/** Position on the Web Mercator plane, in radians. */
function mercator([lon, lat]: [number, number]): [number, number] {
  return [toRadians(lon), Math.log(Math.tan(Math.PI / 4 + toRadians(lat) / 2))]
}

/**
 * Converts distances along a route into the map's `line-progress` fractions.
 *
 * The map measures progress along a line on the Mercator plane, which stretches with
 * latitude, so "mile 90 of 165" is not at 90/165 of the drawn line on a north-south route.
 * `miles` must be in ascending order. `totalMiles` is the route's road distance; the path's
 * own length is scaled to it because the path is a simplified copy of the road.
 */
export function progressAtMiles(
  path: [number, number][],
  totalMiles: number,
  miles: number[],
): number[] {
  const milesAt = [0]
  const mercatorAt = [0]
  for (let index = 1; index < path.length; index++) {
    const [x1, y1] = mercator(path[index - 1]!)
    const [x2, y2] = mercator(path[index]!)
    milesAt.push(milesAt[index - 1]! + haversineMiles(path[index - 1]!, path[index]!))
    mercatorAt.push(mercatorAt[index - 1]! + Math.hypot(x2 - x1, y2 - y1))
  }
  const pathMiles = milesAt.at(-1)!
  const mercatorLength = mercatorAt.at(-1)!
  if (pathMiles === 0 || mercatorLength === 0) return miles.map(() => 0)

  const scale = pathMiles / totalMiles
  let segment = 1
  return miles.map((mile) => {
    const target = Math.min(Math.max(mile * scale, 0), pathMiles)
    while (segment < path.length - 1 && milesAt[segment]! < target) segment++
    const startMiles = milesAt[segment - 1]!
    const span = milesAt[segment]! - startMiles
    const within = span === 0 ? 0 : (target - startMiles) / span
    const reached =
      mercatorAt[segment - 1]! + within * (mercatorAt[segment]! - mercatorAt[segment - 1]!)
    return reached / mercatorLength
  })
}

/** The edges of the stretch each checkpoint stands for: halfway to each neighbour. */
export function segmentEdges(checkpointMiles: number[]): number[] {
  return checkpointMiles.slice(1).map((mile, index) => (checkpointMiles[index]! + mile) / 2)
}
