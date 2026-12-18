import { useMemo, useState } from 'react'
import type { RouteOption } from '../../lib/api'
import { formatDuration, formatMiles } from '../../lib/format'
import { useUiStore } from '../../lib/uiStore'
import { RouteRisk } from '../recommendation/RouteRisk'
import type { Trip } from '../trip-form/TripForm'
import { checkpointsFor, INTERVALS_MILES, type IntervalMiles } from '../weather/checkpoints'
import { RouteWeather } from '../weather/RouteWeather'
import { PlanProgress } from './PlanProgress'
import type { Assessment, RiskByCheckpoint, WeatherState } from './useTripPlan'

interface RouteResultsProps {
  trip: Trip
  routes: RouteOption[]
  weightLimitsIgnored: boolean
  weather: WeatherState
  assessment: Assessment
  risks: RiskByCheckpoint
  onIntervalChange: (interval: IntervalMiles) => void
}

/** The three routes with their weather, risk and the recommendation. */
export function RouteResults({
  trip,
  routes,
  weightLimitsIgnored,
  weather,
  assessment,
  risks,
  onIntervalChange,
}: RouteResultsProps) {
  const [expandedRoute, setExpandedRoute] = useState<number | null>(null)
  const chosenRoute = useUiStore((state) => state.selectedRoute)
  const selectRoute = useUiStore((state) => state.selectRoute)
  const checkpointsByRoute = useMemo(
    () =>
      routes.map((route, index) => checkpointsFor(route, index, trip.departure, weather.interval)),
    [routes, trip.departure, weather.interval],
  )

  const allCheckpoints = checkpointsByRoute.flat()
  const loaded = allCheckpoints.filter(({ key }) => key in weather.byCheckpoint).length
  const result = assessment.status === 'ready' ? assessment.result : null
  const recommended = result?.recommended ?? null
  const isFinal = loaded === allCheckpoints.length
  const selectedRoute = chosenRoute ?? recommended ?? 0

  return (
    <>
      {weightLimitsIgnored && (
        <p className="routes-page__warning" role="alert">
          No road can carry this weight the whole way. These routes ignore weight limits, so check
          permits and restrictions before driving.
        </p>
      )}

      <fieldset className="interval-picker">
        <legend>Check weather every</legend>
        {INTERVALS_MILES.map((miles) => (
          <label key={miles}>
            <input
              type="radio"
              name="interval"
              checked={weather.interval === miles}
              onChange={() => onIntervalChange(miles)}
            />
            {miles} mi
          </label>
        ))}
      </fieldset>

      {weather.waiting > 0 && (
        <p className="routes-page__warning" role="status">
          Still checking {weather.waiting} checkpoints. The free weather service allows 600 places a
          minute, so the rest load by themselves in about a minute. The results so far already cover
          each route from start to end.
        </p>
      )}

      {weather.error && (
        <div className="routes-page__warning" role="alert">
          <p>{weather.error}</p>
          <button type="button" onClick={() => onIntervalChange(weather.interval)}>
            Retry weather
          </button>
        </div>
      )}

      {result && isFinal && recommended === null && (
        <p className="routes-page__warning" role="alert">
          {result.routes.every((route) => route.miles_by_risk)
            ? 'No route is recommended. Every route has a No Travel stretch at this departure time.'
            : 'No route is recommended, because some weather could not be loaded.'}
        </p>
      )}

      <ol className="route-list">
        {routes.map((route, index) => {
          const extraMinutes = Math.round(route.duration_minutes - routes[0]!.duration_minutes)
          const routeAssessment = result?.routes[index]
          return (
            <li key={`${route.distance_miles}-${route.duration_minutes}`}>
              <div>
                <h2>
                  <button
                    type="button"
                    className="route-list__select"
                    aria-pressed={selectedRoute === index}
                    onClick={() => selectRoute(index)}
                  >
                    Route {index + 1}
                    <span>{selectedRoute === index ? 'Shown on map' : 'Show on map'}</span>
                  </button>
                </h2>
                <ul aria-label="Main roads">
                  {route.main_roads.map((road) => (
                    <li
                      key={road}
                      className={road.startsWith('I-') ? 'road road--interstate' : 'road'}
                    >
                      {road}
                    </li>
                  ))}
                </ul>
              </div>
              <p className="route-list__time">
                {formatDuration(route.duration_minutes)}
                <span>
                  {extraMinutes === 0 ? 'Fastest' : `${formatDuration(extraMinutes)} longer`}
                </span>
              </p>
              <p className="route-list__miles">{formatMiles(route.distance_miles)}</p>
              {routeAssessment && (
                <RouteRisk
                  assessment={routeAssessment}
                  isRecommended={recommended === index}
                  recommendedNumber={recommended === null ? null : recommended + 1}
                />
              )}
              <RouteWeather
                checkpoints={checkpointsByRoute[index]!}
                weather={weather.byCheckpoint}
                risks={risks}
                expanded={expandedRoute === index}
                onToggle={() => setExpandedRoute(expandedRoute === index ? null : index)}
              />
            </li>
          )
        })}
      </ol>
      <p className="routes-page__note">
        Driving time only, with no rest stops. Times are in your time zone. Weather by{' '}
        <a href="https://open-meteo.com/">Open-Meteo.com</a>.
      </p>

      <PlanProgress
        loaded={loaded}
        total={allCheckpoints.length}
        assessment={assessment}
        recommended={recommended === null ? null : `Route ${recommended + 1}`}
      />
    </>
  )
}
