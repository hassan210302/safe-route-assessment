import { type SubmitEvent, useState } from 'react'
import './trip-form.css'
import type { TripRequest } from './types'

const MAX_LOAD_LB = 80000

/** Formats a date as the local `YYYY-MM-DDTHH:mm` value used by datetime-local inputs. */
function toLocalInputValue(date: Date): string {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}

function nextFullHour(): Date {
  const date = new Date()
  date.setHours(date.getHours() + 1, 0, 0, 0)
  return date
}

export function TripForm({ onSubmit }: { onSubmit: (trip: TripRequest) => void }) {
  const [defaultDeparture] = useState(() => toLocalInputValue(nextFullHour()))

  const handleSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const text = (name: string) => String(data.get(name)).trim()
    onSubmit({
      origin: text('origin'),
      destination: text('destination'),
      departureTime: new Date(text('departureTime')).toISOString(),
      loadWeightLb: Number(text('loadWeightLb')),
    })
  }

  return (
    <form className="trip-form" onSubmit={handleSubmit}>
      <label>
        From
        <input name="origin" placeholder="Denver, CO" pattern=".*\S.*" autoComplete="off" required />
      </label>
      <label>
        To
        <input
          name="destination"
          placeholder="Chicago, IL"
          pattern=".*\S.*"
          autoComplete="off"
          required
        />
      </label>
      <label>
        Departure
        <input name="departureTime" type="datetime-local" defaultValue={defaultDeparture} required />
      </label>
      <label>
        Load weight (lb)
        <input
          name="loadWeightLb"
          type="number"
          inputMode="numeric"
          min="0"
          max={MAX_LOAD_LB}
          placeholder="35000"
          required
        />
      </label>
      <button type="submit">Find safest route</button>
    </form>
  )
}
