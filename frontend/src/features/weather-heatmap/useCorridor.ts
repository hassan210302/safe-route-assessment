import { useEffect, useState } from 'react'
import { type Corridor, fetchCorridor, type RouteOption } from '../../lib/api'

/** A point every 25 miles is enough to outline the corridor. */
const MILESTONES_PER_POINT = 5

export type CorridorState =
  | { status: 'loading' }
  /** The forecast limit is busy with checkpoint weather; it will be asked again. */
  | { status: 'waiting' }
  | { status: 'error' }
  | { status: 'ready'; corridor: Corridor }

interface CorridorOptions {
  routes: RouteOption[] | null
  departure: Date
  loadWeightLb: number
  /** Set once checkpoint weather has finished, so the heatmap never competes with it. */
  enabled: boolean
}

function outline(route: RouteOption): [number, number][] {
  const points = route.milestones.filter((_, index) => index % MILESTONES_PER_POINT === 0)
  const destination = route.milestones.at(-1)!
  if (points.at(-1) !== destination) points.push(destination)
  return points.map(([lon, lat]) => [lon, lat])
}

const LOADING: CorridorState = { status: 'loading' }

/** Loads the corridor's hourly risk grid for a trip: one request for all 49 hours. */
export function useCorridor({
  routes,
  departure,
  loadWeightLb,
  enabled,
}: CorridorOptions): CorridorState {
  // The state remembers which routes it belongs to, so a new trip never shows the old heatmap.
  const [loaded, setLoaded] = useState<{ routes: RouteOption[]; state: CorridorState } | null>(null)
  const isLoadedFor = loaded?.routes === routes && loaded.state.status === 'ready'

  useEffect(() => {
    // Once loaded, a trip's heatmap stays; checkpoint spacing changes must not reload it.
    if (!routes || !enabled || isLoadedFor) return
    const controller = new AbortController()
    const { signal } = controller
    let retryTimer: ReturnType<typeof setTimeout>

    const load = async () => {
      try {
        const result = await fetchCorridor(
          {
            departure_time: departure.toISOString(),
            load_weight_lb: loadWeightLb,
            routes: routes.map(outline),
          },
          signal,
        )
        if (signal.aborted) return
        if ('retry_after' in result) {
          setLoaded({ routes, state: { status: 'waiting' } })
          retryTimer = setTimeout(() => void load(), result.retry_after * 1000)
        } else {
          setLoaded({ routes, state: { status: 'ready', corridor: result } })
        }
      } catch {
        if (!signal.aborted) setLoaded({ routes, state: { status: 'error' } })
      }
    }
    void load()

    return () => {
      controller.abort()
      clearTimeout(retryTimer)
    }
  }, [routes, departure, loadWeightLb, enabled, isLoadedFor])

  return loaded?.routes === routes ? loaded.state : LOADING
}
