import type { RiskLevel } from './risk'

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8000'

export interface Coordinate {
  lat: number
  lon: number
}

export interface Place {
  label: string
  position: Coordinate
}

/** [longitude, latitude, miles from the start, minutes after departure] */
export type Milestone = [lon: number, lat: number, miles: number, minutes: number]

export interface RouteOption {
  distance_miles: number
  duration_minutes: number
  main_roads: string[]
  /** [longitude, latitude] pairs. */
  path: [number, number][]
  /** One every five miles, plus the destination. */
  milestones: Milestone[]
}

export interface RoutePlan {
  routes: RouteOption[]
  /** True when no road could carry the truck's weight, so weight limits were ignored. */
  weight_limits_ignored: boolean
}

export interface RouteRequest {
  origin: Coordinate
  destination: Coordinate
  /** ISO 8601 */
  departure_time: string
  load_weight_lb: number
}

export interface WeatherCheckpoint extends Coordinate {
  /** ISO 8601 time the truck arrives. */
  time: string
}

/** A row is [index, wind mph, gust mph, rain in/hr, snow in/hr], or [index, null] past the forecast. */
export type WeatherRow =
  | [index: number, wind: number, gust: number, rain: number, snow: number]
  | [index: number, missing: null]

export type WeatherMessage =
  | { readings: WeatherRow[] }
  | { failed: number[]; detail: string }
  /** Checkpoints that must wait for the forecast service's limit. Ask again after the delay. */
  | { deferred: number[]; retry_after: number }

/** [miles from the start, wind mph, rain in/hr, snow in/hr], or [miles, null] without weather. */
export type AssessmentCheckpoint =
  | [miles: number, wind: number, rain: number, snow: number]
  | [miles: number, missing: null]

export interface AssessmentRequest {
  load_weight_lb: number
  routes: { duration_minutes: number; checkpoints: AssessmentCheckpoint[] }[]
}

export type CheckpointRisk = [
  overall: RiskLevel,
  wind: RiskLevel,
  rain: RiskLevel,
  snow: RiskLevel,
  raisedByLoad: boolean,
]

/** The rules routes are compared by, in the order they are applied. */
export type RankingRule =
  | 'no_travel'
  | 'severe_miles'
  | 'high_miles'
  | 'average_risk'
  | 'travel_time'

export interface RouteAssessment {
  /** One entry per checkpoint sent. Null where the weather was missing. */
  checkpoints: (CheckpointRisk | null)[]
  /** Miles at each risk level, indexed by level. Null when no weather was known. */
  miles_by_risk: number[] | null
  average_risk: number | null
  unknown_miles: number
  /** 1 is the best route. */
  rank: number | null
  /** The rule on which this route loses to the recommended one. */
  behind_on: RankingRule | null
}

export interface TripAssessment {
  /** Position of the recommended route, or null when none can be recommended. */
  recommended: number | null
  routes: RouteAssessment[]
  elapsed_ms: number
}

export interface CorridorRequest {
  /** ISO 8601 */
  departure_time: string
  load_weight_lb: number
  /** Each route as [longitude, latitude] pairs. */
  routes: [number, number][][]
}

/** Risk levels on a regular grid around the routes, for each hour after departure. */
export interface Corridor {
  /** Cell centres: row 0 is the southern edge, column 0 the western edge. */
  grid: { south: number; west: number; step: number; rows: number; cols: number }
  /** ISO 8601 time of hour 0. */
  start: string
  /** [row, column, one character per hour: the risk level 0-4, or "-" if unknown]. */
  cells: [row: number, col: number, levels: string][]
}

/** An error whose message can be shown to the user. */
export class ApiError extends Error {}

async function request(path: string, init: RequestInit): Promise<Response> {
  let response: Response
  try {
    response = await fetch(`${API_BASE_URL}/api${path}`, init)
  } catch (error) {
    if (init.signal?.aborted) throw error
    throw new ApiError('Cannot reach the server. Check your connection and try again.')
  }
  if (response.ok) return response
  if (response.status === 429) throw new ApiError('Too many requests. Wait a minute and try again.')

  const body = (await response.json().catch(() => null)) as Record<string, unknown> | null
  const detail = body?.detail ?? Object.values(body ?? {}).flat()[0]
  throw new ApiError(typeof detail === 'string' ? detail : 'Something went wrong. Try again.')
}

function postJson(path: string, body: unknown, signal: AbortSignal): Promise<Response> {
  return request(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  })
}

export async function searchPlaces(query: string, signal: AbortSignal): Promise<Place[]> {
  const response = await request(`/places/?${new URLSearchParams({ q: query })}`, { signal })
  return response.json() as Promise<Place[]>
}

export async function fetchRoutes(trip: RouteRequest, signal: AbortSignal): Promise<RoutePlan> {
  const response = await postJson('/routes/', trip, signal)
  return response.json() as Promise<RoutePlan>
}

export async function fetchAssessment(
  body: AssessmentRequest,
  signal: AbortSignal,
): Promise<TripAssessment> {
  const response = await postJson('/recommendation/', body, signal)
  return response.json() as Promise<TripAssessment>
}

/** Resolves to the seconds to wait when the forecast limit is busy with checkpoint weather. */
export async function fetchCorridor(
  body: CorridorRequest,
  signal: AbortSignal,
): Promise<Corridor | { retry_after: number }> {
  const response = await postJson('/weather/corridor/', body, signal)
  return response.json() as Promise<Corridor | { retry_after: number }>
}

/** Calls `onMessage` for each batch of results as the server streams them. */
export async function streamWeather(
  checkpoints: WeatherCheckpoint[],
  signal: AbortSignal,
  onMessage: (message: WeatherMessage) => void,
): Promise<void> {
  const response = await postJson('/weather/', { checkpoints }, signal)
  const lines = response.body!.pipeThrough(new TextDecoderStream()).getReader()
  let buffered = ''
  for (;;) {
    const { done, value } = await lines.read()
    if (done) break
    const parts = (buffered + value).split('\n')
    buffered = parts.pop() ?? ''
    for (const line of parts) onMessage(JSON.parse(line) as WeatherMessage)
  }
}
