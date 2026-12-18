import { useCallback, useRef, useState } from 'react'
import {
  ApiError,
  type AssessmentCheckpoint,
  type CheckpointRisk,
  fetchAssessment,
  fetchRoutes,
  type RouteOption,
  streamWeather,
  type TripAssessment,
  type WeatherMessage,
} from '../../lib/api'
import type { Trip } from '../trip-form/TripForm'
import {
  type CheckpointWeather,
  checkpointsFor,
  coarsestFirst,
  defaultInterval,
  type IntervalMiles,
  toWeatherRequest,
  type WeatherByCheckpoint,
} from '../weather/checkpoints'

export type TripPlan =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; routes: RouteOption[]; weightLimitsIgnored: boolean }

export interface WeatherState {
  byCheckpoint: WeatherByCheckpoint
  interval: IntervalMiles
  error: string
  /** Checkpoints waiting for the forecast service's per-minute limit to free up. */
  waiting: number
}

export type Assessment =
  | { status: 'waiting' }
  | { status: 'scoring' }
  | { status: 'error'; message: string }
  | { status: 'ready'; result: TripAssessment; scored: number }

export type RiskByCheckpoint = Readonly<Record<string, CheckpointRisk>>

const NO_WEATHER: WeatherState = { byCheckpoint: {}, interval: 10, error: '', waiting: 0 }

/** Resolves after the delay, or at once when the signal aborts. */
function wait(seconds: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, seconds * 1000)
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timer)
        resolve()
      },
      { once: true },
    )
  })
}

type ResultMessage = Exclude<WeatherMessage, { deferred: number[] }>

function toUpdates(message: ResultMessage, keys: string[]): Record<string, CheckpointWeather> {
  const updates: Record<string, CheckpointWeather> = {}
  if ('failed' in message) {
    for (const index of message.failed) updates[keys[index]!] = 'failed'
    return updates
  }
  for (const [index, windMph, gustMph, rainInPerHr, snowInPerHr] of message.readings) {
    updates[keys[index]!] =
      windMph === null ||
      gustMph === undefined ||
      rainInPerHr === undefined ||
      snowInPerHr === undefined
        ? 'unavailable'
        : { windMph, gustMph, rainInPerHr, snowInPerHr }
  }
  return updates
}

/** Loads a trip in stages: routes, then weather per checkpoint, then risk and the ranking. */
export function useTripPlan() {
  const [plan, setPlan] = useState<TripPlan>({ status: 'loading' })
  const [weather, setWeather] = useState(NO_WEATHER)
  const [assessment, setAssessment] = useState<Assessment>({ status: 'waiting' })
  const [risks, setRisks] = useState<RiskByCheckpoint>({})
  const controllerRef = useRef<AbortController>(null)
  // Mirrors the loaded weather so a new request can skip checkpoints that already have it.
  const loadedRef = useRef<Record<string, CheckpointWeather>>({})

  /** Sends the weather loaded so far to the risk engine and stores its verdict. */
  const assess = useCallback(
    async (routes: RouteOption[], trip: Trip, interval: IntervalMiles, signal: AbortSignal) => {
      const checkpointsByRoute = routes.map((route, index) =>
        checkpointsFor(route, index, trip.departure, interval),
      )
      setAssessment({ status: 'scoring' })
      try {
        const result = await fetchAssessment(
          {
            load_weight_lb: trip.loadWeightLb,
            routes: routes.map((route, index) => ({
              duration_minutes: route.duration_minutes,
              checkpoints: checkpointsByRoute[index]!.map(({ key, miles }): AssessmentCheckpoint => {
                const reading = loadedRef.current[key]
                return typeof reading === 'object'
                  ? [miles, reading.windMph, reading.rainInPerHr, reading.snowInPerHr]
                  : [miles, null]
              }),
            })),
          },
          signal,
        )
        if (signal.aborted) return

        const scored: Record<string, CheckpointRisk> = {}
        result.routes.forEach((route, routeIndex) => {
          route.checkpoints.forEach((risk, index) => {
            if (risk) scored[checkpointsByRoute[routeIndex]![index]!.key] = risk
          })
        })
        setRisks((current) => ({ ...current, ...scored }))
        setAssessment({ status: 'ready', result, scored: Object.keys(scored).length })
      } catch (error) {
        if (signal.aborted) return
        const message = error instanceof ApiError ? error.message : 'Could not score the routes.'
        setAssessment({ status: 'error', message })
      }
    },
    [],
  )

  const loadWeather = useCallback(
    async (routes: RouteOption[], trip: Trip, interval: IntervalMiles, signal: AbortSignal) => {
      let remaining = coarsestFirst(
        routes.flatMap((route, index) => checkpointsFor(route, index, trip.departure, interval)),
      ).filter(({ key }) => typeof (loadedRef.current[key] ?? 'failed') === 'string')
      for (const { key } of remaining) delete loadedRef.current[key]
      setWeather({ byCheckpoint: { ...loadedRef.current }, interval, error: '', waiting: 0 })
      setAssessment({ status: 'waiting' })

      const apply = (updates: Record<string, CheckpointWeather>, error = '') => {
        if (signal.aborted) return
        Object.assign(loadedRef.current, updates)
        setWeather((current) => ({
          ...current,
          byCheckpoint: { ...current.byCheckpoint, ...updates },
          error: error || current.error,
        }))
      }
      const setWaiting = (waiting: number) => {
        if (!signal.aborted) setWeather((current) => ({ ...current, waiting }))
      }

      try {
        // Each pass loads what the forecast service's limit allows, then waits for it to free up.
        while (remaining.length > 0 && !signal.aborted) {
          const keys = remaining.map((checkpoint) => checkpoint.key)
          const deferred = new Set<string>()
          let retryAfterSeconds = 0

          await streamWeather(remaining.map(toWeatherRequest), signal, (message) => {
            if ('deferred' in message) {
              retryAfterSeconds = message.retry_after
              for (const index of message.deferred) deferred.add(keys[index]!)
            } else {
              apply(toUpdates(message, keys), 'failed' in message ? message.detail : '')
            }
          })

          remaining = remaining.filter((checkpoint) => deferred.has(checkpoint.key))
          setWaiting(remaining.length)
          if (remaining.length > 0) {
            // Score what has arrived, so the driver sees a first verdict during the wait.
            await assess(routes, trip, interval, signal)
            await wait(retryAfterSeconds, signal)
          }
        }
      } catch (error) {
        const unloaded = remaining
          .map((checkpoint) => checkpoint.key)
          .filter((key) => !(key in loadedRef.current))
        const message = error instanceof ApiError ? error.message : 'Could not load the weather.'
        apply(Object.fromEntries(unloaded.map((key) => [key, 'failed' as const])), message)
        setWaiting(0)
      }
      if (!signal.aborted) await assess(routes, trip, interval, signal)
    },
    [assess],
  )

  const restart = useCallback(() => {
    controllerRef.current?.abort()
    controllerRef.current = new AbortController()
    return controllerRef.current.signal
  }, [])

  const start = useCallback(
    async (trip: Trip) => {
      const signal = restart()
      loadedRef.current = {}
      setPlan({ status: 'loading' })
      setWeather(NO_WEATHER)
      setAssessment({ status: 'waiting' })
      setRisks({})
      try {
        const { routes, weight_limits_ignored } = await fetchRoutes(
          {
            origin: trip.origin.position,
            destination: trip.destination.position,
            departure_time: trip.departure.toISOString(),
            load_weight_lb: trip.loadWeightLb,
          },
          signal,
        )
        if (signal.aborted) return
        setPlan({ status: 'ready', routes, weightLimitsIgnored: weight_limits_ignored })
        await loadWeather(routes, trip, defaultInterval(routes), signal)
      } catch (error) {
        if (signal.aborted) return
        const message =
          error instanceof ApiError ? error.message : 'Could not load routes. Try again.'
        setPlan({ status: 'error', message })
      }
    },
    [restart, loadWeather],
  )

  /** Loads whatever the given spacing still needs. Also retries failed checkpoints. */
  const loadInterval = useCallback(
    (routes: RouteOption[], trip: Trip, interval: IntervalMiles) =>
      loadWeather(routes, trip, interval, restart()),
    [restart, loadWeather],
  )

  const cancel = useCallback(() => controllerRef.current?.abort(), [])

  return { plan, weather, assessment, risks, start, loadInterval, cancel }
}
