import { useState } from 'react'
import type { RouteOption } from '../../lib/api'
import { formatDeparture, formatDuration, formatMiles, formatPounds } from '../../lib/format'
import type { Trip } from '../trip-form/TripForm'
import { checkpointsFor, INTERVALS_MILES, type IntervalMiles } from '../weather/checkpoints'
import { RouteWeather } from '../weather/RouteWeather'
import './routes-page.css'
import type { TripPlan, WeatherState } from './useTripPlan'

interface RoutesPageProps {
  trip: Trip
  plan: TripPlan
  weather: WeatherState
  onIntervalChange: (routes: RouteOption[], interval: IntervalMiles) => void
  onRetry: () => void
  onChangeTrip: () => void
}

export function RoutesPage({
  trip,
  plan,
  weather,
  onIntervalChange,
  onRetry,
  onChangeTrip,
}: RoutesPageProps) {
  const [expandedRoute, setExpandedRoute] = useState<number | null>(null)

  return (
    <main className="stage">
      <section className="routes-page">
        <header>
          <h1>
            {trip.origin.label} to {trip.destination.label}
          </h1>
          <p>
            Leaves {formatDeparture(trip.departure)} with {formatPounds(trip.loadWeightLb)}
          </p>
          <button type="button" onClick={onChangeTrip}>
            Change trip
          </button>
        </header>

        {plan.status === 'loading' && (
          <p className="routes-page__status" role="status">
            <span className="routes-page__road" aria-hidden="true" />
            Finding truck routes. Coast-to-coast trips can take 20 seconds.
          </p>
        )}

        {plan.status === 'error' && (
          <div className="routes-page__status" role="alert">
            <p>{plan.message}</p>
            <button type="button" onClick={onRetry}>
              Try again
            </button>
          </div>
        )}

        {plan.status === 'ready' && (
          <>
            {plan.weightLimitsIgnored && (
              <p className="routes-page__warning" role="alert">
                No road can carry this weight the whole way. These routes ignore weight limits, so
                check permits and restrictions before driving.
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
                    onChange={() => onIntervalChange(plan.routes, miles)}
                  />
                  {miles} mi
                </label>
              ))}
            </fieldset>

            {weather.waiting > 0 && (
              <p className="routes-page__warning" role="status">
                Still checking {weather.waiting} checkpoints. The free weather service allows 600
                places a minute, so the rest load by themselves in about a minute. The results so
                far already cover each route from start to end.
              </p>
            )}

            {weather.error && (
              <div className="routes-page__warning" role="alert">
                <p>{weather.error}</p>
                <button type="button" onClick={() => onIntervalChange(plan.routes, weather.interval)}>
                  Retry weather
                </button>
              </div>
            )}

            <ol className="route-list">
              {plan.routes.map((route, index) => {
                const extraMinutes = Math.round(
                  route.duration_minutes - plan.routes[0]!.duration_minutes,
                )
                return (
                  <li key={`${route.distance_miles}-${route.duration_minutes}`}>
                    <div>
                      <h2>Route {index + 1}</h2>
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
                    <RouteWeather
                      checkpoints={checkpointsFor(route, index, trip.departure, weather.interval)}
                      weather={weather.byCheckpoint}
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
          </>
        )}
      </section>
    </main>
  )
}
