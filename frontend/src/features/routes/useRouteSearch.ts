import { useCallback, useRef, useState } from 'react'
import { ApiError, fetchRoutes, type RouteOption } from '../../lib/api'
import type { Trip } from '../trip-form/TripForm'

export type RouteSearch =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; routes: RouteOption[] }

export function useRouteSearch() {
  const [search, setSearch] = useState<RouteSearch>({ status: 'loading' })
  const controllerRef = useRef<AbortController>(null)

  const cancel = useCallback(() => controllerRef.current?.abort(), [])

  const start = useCallback(async ({ origin, destination }: Trip) => {
    controllerRef.current?.abort()
    const controller = new AbortController()
    controllerRef.current = controller
    setSearch({ status: 'loading' })
    try {
      const routes = await fetchRoutes(origin.position, destination.position, controller.signal)
      if (!controller.signal.aborted) setSearch({ status: 'ready', routes })
    } catch (error) {
      if (controller.signal.aborted) return
      const message = error instanceof ApiError ? error.message : 'Could not load routes. Try again.'
      setSearch({ status: 'error', message })
    }
  }, [])

  return { search, start, cancel }
}
