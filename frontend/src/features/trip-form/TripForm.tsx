import { type SubmitEvent, useState } from 'react'
import type { Place } from '../../lib/api'
import { formatPounds } from '../../lib/format'
import { PlaceInput } from '../place-search/PlaceInput'
import './trip-form.css'

/** A tractor with an empty 53 ft trailer. The server assumes the same figure. */
const EMPTY_TRUCK_WEIGHT_LB = 35_000
const LEGAL_GROSS_WEIGHT_LB = 80_000
const MAX_LEGAL_LOAD_LB = LEGAL_GROSS_WEIGHT_LB - EMPTY_TRUCK_WEIGHT_LB

export interface Trip {
  origin: Place
  destination: Place
  departure: Date
  loadWeightLb: number
}

interface TripFormProps {
  initialTrip: Trip | null
  onSubmit: (trip: Trip) => void
}

/** Formats a date as the local `YYYY-MM-DDTHH:mm` value used by datetime-local inputs. */
function toLocalInputValue(date: Date): string {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}

function nextFullHour(): Date {
  const date = new Date()
  date.setHours(date.getHours() + 1, 0, 0, 0)
  return date
}

export function TripForm({ initialTrip, onSubmit }: TripFormProps) {
  const [origin, setOrigin] = useState(initialTrip?.origin ?? null)
  const [destination, setDestination] = useState(initialTrip?.destination ?? null)
  const [departure, setDeparture] = useState(() =>
    toLocalInputValue(initialTrip?.departure ?? nextFullHour()),
  )
  const [load, setLoad] = useState(initialTrip ? String(initialTrip.loadWeightLb) : '')
  const [earliestDeparture] = useState(() => toLocalInputValue(new Date()))

  const handleSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!origin || !destination) return
    onSubmit({
      origin,
      destination,
      departure: new Date(departure),
      loadWeightLb: Number(load),
    })
  }

  return (
    <form className="trip-form" onSubmit={handleSubmit}>
      <PlaceInput label="From" placeholder="Denver, CO" value={origin} onChange={setOrigin} />
      <PlaceInput
        label="To"
        placeholder="Chicago, IL"
        value={destination}
        onChange={setDestination}
      />
      <div className="trip-form__row">
        <label>
          Departure
          <input
            type="datetime-local"
            value={departure}
            min={earliestDeparture}
            onChange={(event) => setDeparture(event.target.value)}
            required
          />
        </label>
        <label>
          Load weight (lb)
          <input
            type="number"
            inputMode="numeric"
            min="0"
            step="any"
            placeholder="35000"
            value={load}
            onChange={(event) => setLoad(event.target.value)}
            required
          />
        </label>
      </div>
      {Number(load) > MAX_LEGAL_LOAD_LB && (
        <p className="trip-form__note" role="status">
          With an empty truck of about {formatPounds(EMPTY_TRUCK_WEIGHT_LB)}, this is over the usual{' '}
          {formatPounds(LEGAL_GROSS_WEIGHT_LB)} US limit. Routes may be longer to avoid weight-limited
          roads.
        </p>
      )}
      <button type="submit">Show routes</button>
    </form>
  )
}
