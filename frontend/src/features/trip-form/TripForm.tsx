import { type SubmitEvent, useState } from 'react'
import type { Place } from '../../lib/api'
import { PlaceInput } from '../place-search/PlaceInput'
import './trip-form.css'

export interface Trip {
  origin: Place
  destination: Place
}

interface TripFormProps {
  initialTrip: Trip | null
  onSubmit: (trip: Trip) => void
}

export function TripForm({ initialTrip, onSubmit }: TripFormProps) {
  const [origin, setOrigin] = useState(initialTrip?.origin ?? null)
  const [destination, setDestination] = useState(initialTrip?.destination ?? null)

  const handleSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (origin && destination) onSubmit({ origin, destination })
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
      <button type="submit">Show routes</button>
    </form>
  )
}
