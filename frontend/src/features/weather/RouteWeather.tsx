import { RiskChip } from '../../components/RiskChip'
import type { CheckpointRisk } from '../../lib/api'
import {
  formatArrival,
  formatInches,
  formatMiles,
  formatPrecipitation,
  formatSpeed,
} from '../../lib/format'
import type { Checkpoint, Reading, WeatherByCheckpoint } from './checkpoints'
import './route-weather.css'

interface RouteWeatherProps {
  checkpoints: Checkpoint[]
  weather: WeatherByCheckpoint
  risks: Readonly<Record<string, CheckpointRisk>>
  expanded: boolean
  onToggle: () => void
}

const isReading = (value: unknown): value is Reading => typeof value === 'object' && value !== null

function highest(readings: Reading[], pick: (reading: Reading) => number): number {
  return Math.max(...readings.map(pick))
}

/** One route's weather: a progress bar while loading, then the worst conditions and a table. */
export function RouteWeather({
  checkpoints,
  weather,
  risks,
  expanded,
  onToggle,
}: RouteWeatherProps) {
  const states = checkpoints.map(({ key }) => weather[key])
  const readings = states.filter(isReading)
  const loaded = states.filter((state) => state !== undefined).length
  const failed = states.filter((state) => state === 'failed').length
  const unavailable = states.filter((state) => state === 'unavailable').length

  return (
    <div className="route-weather">
      {loaded < checkpoints.length && (
        <p role="status">
          <progress max={checkpoints.length} value={loaded} />
          Checking weather: {loaded} of {checkpoints.length} checkpoints
        </p>
      )}
      {readings.length > 0 && (
        <dl>
          <div>
            <dt>Wind up to</dt>
            <dd>{formatSpeed(highest(readings, (r) => r.windMph))}</dd>
          </div>
          <div>
            <dt>Gusts up to</dt>
            <dd>{formatSpeed(highest(readings, (r) => r.gustMph))}</dd>
          </div>
          <div>
            <dt>Rain up to</dt>
            <dd>{formatPrecipitation(highest(readings, (r) => r.rainInPerHr))}</dd>
          </div>
          <div>
            <dt>Snow up to</dt>
            <dd>{formatPrecipitation(highest(readings, (r) => r.snowInPerHr))}</dd>
          </div>
        </dl>
      )}
      {failed > 0 && <p>Weather could not be loaded for {failed} checkpoints.</p>}
      {unavailable > 0 && <p>The forecast does not reach {unavailable} checkpoints yet.</p>}

      <button type="button" aria-expanded={expanded} onClick={onToggle}>
        {expanded ? 'Hide' : 'Show'} {checkpoints.length} checkpoints
      </button>

      {expanded && (
        <div className="route-weather__table">
        <table>
          <thead>
            <tr>
              <th scope="col">Mile</th>
              <th scope="col">Arrives</th>
              <th scope="col">Wind mph</th>
              <th scope="col">Rain in/hr</th>
              <th scope="col">Snow in/hr</th>
              <th scope="col">Risk</th>
            </tr>
          </thead>
          <tbody>
            {checkpoints.map((checkpoint) => {
              const state = weather[checkpoint.key]
              const risk = risks[checkpoint.key]
              return (
                <tr key={checkpoint.key}>
                  <th scope="row">{formatMiles(checkpoint.miles)}</th>
                  <td>{formatArrival(checkpoint.arrival)}</td>
                  {isReading(state) ? (
                    <>
                      <td>{Math.round(state.windMph)}</td>
                      <td>{formatInches(state.rainInPerHr)}</td>
                      <td>{formatInches(state.snowInPerHr)}</td>
                    </>
                  ) : (
                    <td colSpan={3}>
                      {state === undefined
                        ? 'Checking'
                        : state === 'failed'
                          ? 'Not loaded'
                          : 'No forecast yet'}
                    </td>
                  )}
                  <td>
                    {risk && isReading(state) && (
                      <RiskChip level={risk[0]} detail={risk[4] ? '(load)' : undefined} />
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        </div>
      )}
    </div>
  )
}
