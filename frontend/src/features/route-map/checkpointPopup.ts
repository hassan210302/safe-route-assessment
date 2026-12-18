import type { CheckpointRisk } from '../../lib/api'
import { formatArrival, formatMiles, formatPrecipitation, formatSpeed } from '../../lib/format'
import { RISK_STYLES } from '../../lib/risk'
import type { Checkpoint, CheckpointWeather } from '../weather/checkpoints'

function element(tag: string, text: string, className?: string): HTMLElement {
  const node = document.createElement(tag)
  node.textContent = text
  if (className) node.className = className
  return node
}

/** The card shown when a checkpoint is clicked: where, when, the weather and the risk. */
export function checkpointPopup(
  routeNumber: number,
  checkpoint: Checkpoint,
  weather: CheckpointWeather | undefined,
  risk: CheckpointRisk | undefined,
): HTMLElement {
  const card = element('div', '', 'checkpoint-popup')
  card.append(
    element('strong', `Route ${routeNumber} · ${formatMiles(checkpoint.miles)}`),
    element('p', `Arrives ${formatArrival(checkpoint.arrival)}`),
  )

  if (typeof weather !== 'object') {
    const status =
      weather === undefined
        ? 'Checking the weather'
        : weather === 'failed'
          ? 'Weather could not be loaded'
          : 'The forecast does not reach this time yet'
    card.append(element('p', status))
    return card
  }

  const readings = document.createElement('dl')
  for (const [name, value] of [
    ['Wind', formatSpeed(weather.windMph)],
    ['Gusts', formatSpeed(weather.gustMph)],
    ['Rain', formatPrecipitation(weather.rainInPerHr)],
    ['Snow', formatPrecipitation(weather.snowInPerHr)],
  ] as const) {
    readings.append(element('dt', name), element('dd', value))
  }
  card.append(readings)

  if (risk) {
    const [level, , , , raisedByLoad] = risk
    const { label, color, ink, symbol } = RISK_STYLES[level]
    const chip = element('span', `${symbol} ${label}`.trim(), 'risk-chip')
    chip.style.background = color
    chip.style.color = ink
    card.append(chip)
    if (raisedByLoad) card.append(element('p', 'Raised by the load weight rule.'))
  }
  return card
}
