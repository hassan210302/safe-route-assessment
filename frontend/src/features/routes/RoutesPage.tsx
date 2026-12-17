import type { RouteOption } from '../../lib/api'
import { formatDuration, formatMiles } from '../../lib/format'
import type { Trip } from '../trip-form/TripForm'
import './routes-page.css'
import type { RouteSearch } from './useRouteSearch'

interface RoutesPageProps {
  trip: Trip
  search: RouteSearch
  onRetry: () => void
  onChangeTrip: () => void
}

export function RoutesPage({ trip, search, onRetry, onChangeTrip }: RoutesPageProps) {
  return (
    <main className="stage">
      <section className="routes-page">
        <header>
        <h1>
          {trip.origin.label} to {trip.destination.label}
        </h1>
        <button type="button" onClick={onChangeTrip}>
          Change trip
        </button>
      </header>

      {search.status === 'loading' && (
        <p className="routes-page__status" role="status">
          <span className="routes-page__road" aria-hidden="true" />
          Finding truck routes. Coast-to-coast trips can take 20 seconds.
        </p>
      )}

      {search.status === 'error' && (
        <div className="routes-page__status" role="alert">
          <p>{search.message}</p>
          <button type="button" onClick={onRetry}>
            Try again
          </button>
        </div>
      )}

      {search.status === 'ready' && <RouteList routes={search.routes} />}
      </section>
    </main>
  )
}

/** Expects routes sorted fastest first, as the API returns them. */
function RouteList({ routes }: { routes: RouteOption[] }) {
  const fastestMinutes = routes[0]?.duration_minutes ?? 0

  return (
    <>
      <ol className="route-list">
        {routes.map((route, index) => {
          const extraMinutes = Math.round(route.duration_minutes - fastestMinutes)
          return (
            <li key={`${route.distance_miles}-${route.duration_minutes}`}>
              <div>
                <h2>Route {index + 1}</h2>
                <ul aria-label="Main roads">
                  {route.main_roads.map((road) => (
                    <li key={road} className={road.startsWith('I-') ? 'road road--interstate' : 'road'}>
                      {road}
                    </li>
                  ))}
                </ul>
              </div>
              <p className="route-list__time">
                {formatDuration(route.duration_minutes)}
                <span>{extraMinutes === 0 ? 'Fastest' : `${formatDuration(extraMinutes)} longer`}</span>
              </p>
              <p className="route-list__miles">{formatMiles(route.distance_miles)}</p>
            </li>
          )
        })}
      </ol>
      <p className="routes-page__note">Driving time only. Rest stops are not included.</p>
    </>
  )
}
