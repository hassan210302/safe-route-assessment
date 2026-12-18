import type { ExpressionSpecification, Map as MapLibreMap } from 'maplibre-gl'
import { RISK_STYLES, type RiskLevel, UNSCORED_COLOR } from '../../lib/risk'

export const MAX_ROUTES = 3
export const CHECKPOINT_SOURCE = 'checkpoints'
export const NO_TRAVEL_LAYER = 'checkpoints-no-travel'
const NO_TRAVEL_ICON = 'no-travel'

/**
 * Checkpoint spacings, each with the zoom from which its dots are shown. Whole zooms only:
 * the map can still be clicked on a layer between a fractional minzoom and the zoom below it.
 */
const TIERS = [
  { miles: 50, minzoom: 0 },
  { miles: 25, minzoom: 6 },
  { miles: 10, minzoom: 7 },
] as const

export const CHECKPOINT_LAYERS = TIERS.map(({ miles }) => `checkpoints-${miles}`)
export const routeSource = (index: number) => `route-${index}`
export const routeLayers = (index: number) => ({
  casing: `route-${index}-casing`,
  line: `route-${index}-line`,
  hit: `route-${index}-hit`,
})

/** The widest spacing a checkpoint belongs to. Destinations always show. */
export function tierOf(miles: number, isDestination: boolean): number {
  if (isDestination || miles % 50 === 0) return 50
  return miles % 25 === 0 ? 25 : 10
}

const RISK_COLOR: ExpressionSpecification = [
  'match',
  ['get', 'risk'],
  0,
  RISK_STYLES[0].color,
  1,
  RISK_STYLES[1].color,
  2,
  RISK_STYLES[2].color,
  3,
  RISK_STYLES[3].color,
  4,
  RISK_STYLES[4].color,
  UNSCORED_COLOR,
]

/** One colour for the whole line, in the form `line-gradient` requires. */
export function plainGradient(color: string): ExpressionSpecification {
  return ['interpolate', ['linear'], ['line-progress'], 0, color, 1, color]
}

/**
 * Colours a route by risk. `edges` are line-progress fractions where one checkpoint's
 * stretch ends and the next begins, so there is one more level than there are edges.
 */
export function riskGradient(
  levels: (RiskLevel | null)[],
  edges: number[],
): ExpressionSpecification {
  const colorOf = (level: RiskLevel | null) =>
    level === null ? UNSCORED_COLOR : RISK_STYLES[level].color
  const stops: (number | string)[] = []
  let previousColor = colorOf(levels[0] ?? null)
  let previousEdge = 0
  const firstColor = previousColor

  edges.forEach((edge, index) => {
    const color = colorOf(levels[index + 1] ?? null)
    // Stops must rise strictly, and a stop that repeats the colour before it adds nothing.
    if (color === previousColor || edge <= previousEdge) return
    stops.push(edge, color)
    previousColor = color
    previousEdge = edge
  })
  return stops.length === 0
    ? plainGradient(firstColor)
    : (['step', ['line-progress'], firstColor, ...stops] as ExpressionSpecification)
}

function noTravelIcon(): ImageData {
  const size = 44
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const context = canvas.getContext('2d')!
  context.fillStyle = RISK_STYLES[4].color
  context.strokeStyle = '#fff'
  context.lineWidth = 4
  context.beginPath()
  context.arc(size / 2, size / 2, size / 2 - 3, 0, Math.PI * 2)
  context.fill()
  context.stroke()
  context.lineCap = 'round'
  context.beginPath()
  context.moveTo(15, 15)
  context.lineTo(29, 29)
  context.moveTo(29, 15)
  context.lineTo(15, 29)
  context.stroke()
  return context.getImageData(0, 0, size, size)
}

/**
 * Adds every source and layer once. Later updates only change data and paint values.
 * Returns the basemap layer that routes are kept under.
 */
export function addLayers(map: MapLibreMap): string | undefined {
  const empty = { type: 'FeatureCollection', features: [] } as const
  const layout = { 'line-cap': 'round', 'line-join': 'round' } as const
  // Routes go under the basemap's labels so place names stay readable.
  const firstLabel = map.getStyle().layers.find((layer) => layer.type === 'symbol')?.id

  for (let index = 0; index < MAX_ROUTES; index++) {
    const { casing, line, hit } = routeLayers(index)
    map.addSource(routeSource(index), {
      type: 'geojson',
      data: empty,
      // Needed for a colour that changes along the line.
      lineMetrics: true,
      attribution: index === 0 ? 'Routes © TomTom · Weather by Open-Meteo.com' : undefined,
    })
    map.addLayer(
      {
        id: casing,
        type: 'line',
        source: routeSource(index),
        layout,
        paint: { 'line-color': '#fff', 'line-width': 8 },
      },
      firstLabel,
    )
    map.addLayer(
      {
        id: line,
        type: 'line',
        source: routeSource(index),
        layout,
        paint: { 'line-width': 5, 'line-gradient': plainGradient(UNSCORED_COLOR) },
      },
      firstLabel,
    )
    // A wide invisible line, so the route is easy to click.
    map.addLayer({
      id: hit,
      type: 'line',
      source: routeSource(index),
      paint: { 'line-width': 24, 'line-opacity': 0 },
    })
  }

  map.addSource(CHECKPOINT_SOURCE, { type: 'geojson', data: empty })
  for (const { miles, minzoom } of TIERS) {
    map.addLayer({
      id: `checkpoints-${miles}`,
      type: 'circle',
      source: CHECKPOINT_SOURCE,
      minzoom,
      filter: ['==', ['get', 'tier'], miles],
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, 3.5, 8, 6, 12, 8],
        'circle-color': RISK_COLOR,
        'circle-stroke-color': '#fff',
        'circle-stroke-width': 1.5,
      },
    })
  }
  map.addImage(NO_TRAVEL_ICON, noTravelIcon(), { pixelRatio: 2 })
  map.addLayer({
    id: NO_TRAVEL_LAYER,
    type: 'symbol',
    source: CHECKPOINT_SOURCE,
    filter: ['==', ['get', 'risk'], 4],
    layout: { 'icon-image': NO_TRAVEL_ICON, 'icon-allow-overlap': true },
  })
  return firstLabel
}
