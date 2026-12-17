const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8000'

export interface Coordinate {
  lat: number
  lon: number
}

export interface Place {
  label: string
  position: Coordinate
}

export interface RouteOption {
  distance_miles: number
  duration_minutes: number
  main_roads: string[]
  /** [longitude, latitude] pairs. */
  path: [number, number][]
}

/** An error whose message can be shown to the user. */
export class ApiError extends Error {}

async function request<T>(path: string, init: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${API_BASE_URL}/api${path}`, init)
  } catch (error) {
    if (init.signal?.aborted) throw error
    throw new ApiError('Cannot reach the server. Check your connection and try again.')
  }
  if (response.ok) return response.json() as Promise<T>
  if (response.status === 429) throw new ApiError('Too many requests. Wait a minute and try again.')

  const body = (await response.json().catch(() => null)) as { detail?: string } | null
  throw new ApiError(body?.detail ?? 'Something went wrong. Try again.')
}

export function searchPlaces(query: string, signal: AbortSignal): Promise<Place[]> {
  return request(`/places/?${new URLSearchParams({ q: query })}`, { signal })
}

export function fetchRoutes(
  origin: Coordinate,
  destination: Coordinate,
  signal: AbortSignal,
): Promise<RouteOption[]> {
  return request('/routes/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ origin, destination }),
    signal,
  })
}
