import { formatArrival, formatMiles, formatPrecipitation, formatSpeed } from '../../lib/format'
import type { Checkpoint, Reading, WeatherByCheckpoint } from './checkpoints'
import './route-weather.css'

interface RouteWeatherProps {
  checkpoints: Checkpoint[]
  weather: WeatherByCheckpoint
  expanded: boolean
  onToggle: () => void
}

const isReading = (value: unknown): value is Reading => typeof value === 'object' && value !== null

function highest(readings: Reading[], pick: (reading: Reading) => number): number {
  return Math.max(...readings.map(pick))
}

/** One route's weather: a progress bar while loading, then the worst conditions and a table. */
export function RouteWeather({ checkpoints, weather, expanded, onToggle }: RouteWeatherProps) {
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
        <table>
          <thead>
            <tr>
              <th scope="col">Mile</th>
              <th scope="col">Arrives</th>
              <th scope="col">Wind</th>
              <th scope="col">Gusts</th>
              <th scope="col">Rain</th>
              <th scope="col">Snow</th>
            </tr>
          </thead>
          <tbody>
            {checkpoints.map((checkpoint) => {
              const state = weather[checkpoint.key]
              return (
                <tr key={checkpoint.key}>
                  <th scope="row">{formatMiles(checkpoint.miles)}</th>
                  <td>{formatArrival(checkpoint.arrival)}</td>
                  {isReading(state) ? (
                    <>
                      <td>{formatSpeed(state.windMph)}</td>
                      <td>{formatSpeed(state.gustMph)}</td>
                      <td>{formatPrecipitation(state.rainInPerHr)}</td>
                      <td>{formatPrecipitation(state.snowInPerHr)}</td>
                    </>
                  ) : (
                    <td colSpan={4}>
                      {state === undefined
                        ? 'Checking'
                        : state === 'failed'
                          ? 'Not loaded'
                          : 'No forecast yet'}
                    </td>
                  )}
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
    </div>
  )
}
