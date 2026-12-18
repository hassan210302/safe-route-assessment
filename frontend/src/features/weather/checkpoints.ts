import type { Milestone, RouteOption, WeatherCheckpoint } from '../../lib/api'

export const INTERVALS_MILES = [10, 25, 50] as const
export type IntervalMiles = (typeof INTERVALS_MILES)[number]

const MILESTONE_SPACING_MILES = 5
const MS_PER_MINUTE = 60_000

export interface Reading {
  windMph: number
  gustMph: number
  rainInPerHr: number
  snowInPerHr: number
}

/** `unavailable` means the forecast does not reach that far ahead yet. */
export type CheckpointWeather = Reading | 'unavailable' | 'failed'

/** Weather by checkpoint key. A missing key is still loading. */
export type WeatherByCheckpoint = Readonly<Record<string, CheckpointWeather>>

export interface Checkpoint {
  key: string
  miles: number
  arrival: Date
  lat: number
  lon: number
}

/** Wider spacing for long trips keeps the forecast service within its free limit. */
export function defaultInterval(routes: RouteOption[]): IntervalMiles {
  const longest = Math.max(...routes.map((route) => route.distance_miles))
  if (longest <= 600) return 10
  return longest <= 1500 ? 25 : 50
}

/** The route's checkpoints at the given spacing, always ending at the destination. */
export function checkpointsFor(
  route: RouteOption,
  routeIndex: number,
  departure: Date,
  intervalMiles: IntervalMiles,
): Checkpoint[] {
  const step = intervalMiles / MILESTONE_SPACING_MILES
  const lastIndex = route.milestones.length - 1
  const checkpoints: Checkpoint[] = []

  route.milestones.forEach((milestone: Milestone, index) => {
    if (index % step !== 0 && index !== lastIndex) return
    const [lon, lat, miles, minutes] = milestone
    checkpoints.push({
      // Keys use the milestone index, so a checkpoint keeps its weather when the spacing changes.
      key: `${routeIndex}:${index}`,
      miles,
      arrival: new Date(departure.getTime() + minutes * MS_PER_MINUTE),
      lat,
      lon,
    })
  })
  return checkpoints
}

/**
 * Orders checkpoints so the widest spacing comes first. If the forecast service's limit
 * splits the loading into waves, the first wave still covers every route end to end.
 */
export function coarsestFirst(checkpoints: Checkpoint[]): Checkpoint[] {
  const rank = ({ miles }: Checkpoint) => {
    // Only a destination falls between the five-mile milestones.
    if (miles % MILESTONE_SPACING_MILES !== 0 || miles % 50 === 0) return 0
    return miles % 25 === 0 ? 1 : 2
  }
  return [...checkpoints].sort((a, b) => rank(a) - rank(b))
}

export function toWeatherRequest({ lat, lon, arrival }: Checkpoint): WeatherCheckpoint {
  return { lat, lon, time: arrival.toISOString() }
}
