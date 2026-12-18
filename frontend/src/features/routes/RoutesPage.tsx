import type { RouteOption } from '../../lib/api'
import { formatDeparture, formatPounds } from '../../lib/format'
import type { Trip } from '../trip-form/TripForm'
import type { IntervalMiles } from '../weather/checkpoints'
import { RouteResults } from './RouteResults'
import './routes-page.css'
import type { Assessment, RiskByCheckpoint, TripPlan, WeatherState } from './useTripPlan'

interface RoutesPageProps {
  trip: Trip
  plan: TripPlan
  weather: WeatherState
  assessment: Assessment
  risks: RiskByCheckpoint
  onIntervalChange: (routes: RouteOption[], interval: IntervalMiles) => void
  onRetry: () => void
  onChangeTrip: () => void
}

export function RoutesPage({
  trip,
  plan,
  weather,
  assessment,
  risks,
  onIntervalChange,
  onRetry,
  onChangeTrip,
}: RoutesPageProps) {
  return (
    <main className="stage stage--map">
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
          <RouteResults
            trip={trip}
            routes={plan.routes}
            weightLimitsIgnored={plan.weightLimitsIgnored}
            weather={weather}
            assessment={assessment}
            risks={risks}
            onIntervalChange={(interval) => onIntervalChange(plan.routes, interval)}
          />
        )}
      </section>
    </main>
  )
}
