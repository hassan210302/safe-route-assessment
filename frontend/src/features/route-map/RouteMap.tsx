import {
  AttributionControl,
  type GeoJSONSource,
  LngLatBounds,
  Map as MapLibreMap,
  Marker,
  NavigationControl,
  type Point,
  Popup,
  setWorkerUrl,
} from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { memo, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { RiskChip } from '../../components/RiskChip'
import type { Place, RouteOption } from '../../lib/api'
import { formatDuration } from '../../lib/format'
import { progressAtMiles, segmentEdges } from '../../lib/lineProgress'
import { RISK_LEVELS, UNSCORED_COLOR } from '../../lib/risk'
import { useUiStore } from '../../lib/uiStore'
import type { RiskByCheckpoint } from '../routes/useTripPlan'
import {
  type Checkpoint,
  checkpointsFor,
  type IntervalMiles,
  type WeatherByCheckpoint,
} from '../weather/checkpoints'
import { ForecastSlider } from '../weather-heatmap/ForecastSlider'
import { showHeatmap } from '../weather-heatmap/heatmapLayer'
import { buildRaster } from '../weather-heatmap/raster'
import { truckPositionAt } from '../weather-heatmap/truckPosition'
import { useCorridor } from '../weather-heatmap/useCorridor'
import { checkpointPopup } from './checkpointPopup'
import {
  addLayers,
  CHECKPOINT_LAYERS,
  CHECKPOINT_SOURCE,
  MAX_ROUTES,
  NO_TRAVEL_LAYER,
  plainGradient,
  riskGradient,
  routeLayers,
  routeSource,
  tierOf,
} from './mapLayers'
import './route-map.css'

setWorkerUrl(workerUrl)

const MAP_STYLE = 'https://tiles.openfreemap.org/styles/positron'
const NARROW_SCREEN = 900
/** How far from a checkpoint dot a click still counts, in pixels. */
const CLICK_REACH = 6
const CHECKPOINT_HIT_LAYERS = [...CHECKPOINT_LAYERS, NO_TRAVEL_LAYER]
const ROUTE_HIT_LAYERS = Array.from({ length: MAX_ROUTES }, (_, index) => routeLayers(index).hit)

interface RouteMapProps {
  origin: Place
  destination: Place
  departure: Date
  loadWeightLb: number
  /** Null while the routes are still being found. */
  routes: RouteOption[] | null
  interval: IntervalMiles
  weather: WeatherByCheckpoint
  risks: RiskByCheckpoint
  /** Position of the recommended route, if there is one. */
  recommended: number | null
  /** True once checkpoint weather has finished loading and been scored. */
  weatherSettled: boolean
  visible: boolean
}

/** Keeps the trip clear of the panel, which sits left on wide screens and below on narrow ones. */
function fitPadding() {
  if (window.innerWidth < NARROW_SCREEN) return { top: 40, bottom: 40, left: 40, right: 40 }
  const panel = document.querySelector('.stage > *')?.getBoundingClientRect()
  return { top: 80, bottom: 80, left: (panel?.right ?? 600) + 60, right: 80 }
}

function placeMarker(kind: 'origin' | 'destination', { label, position }: Place): Marker {
  const element = document.createElement('div')
  element.className = `map-place map-place--${kind}`
  element.textContent = label
  return new Marker({ element, anchor: 'bottom', offset: [0, -8] }).setLngLat(position)
}

/**
 * The map behind the routes page. It is created once, while the routes are still loading,
 * and from then on only its data and paint values change.
 */
function RouteMap({
  origin,
  destination,
  departure,
  loadWeightLb,
  routes,
  interval,
  weather,
  risks,
  recommended,
  weatherSettled,
  visible,
}: RouteMapProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [map, setMap] = useState<MapLibreMap | null>(null)
  const selectedRoute = useUiStore((state) => state.selectedRoute) ?? recommended ?? 0
  const corridor = useCorridor({ routes, departure, loadWeightLb, enabled: weatherSettled })

  const checkpointsByRoute = useMemo(
    () => (routes ?? []).map((route, index) => checkpointsFor(route, index, departure, interval)),
    [routes, departure, interval],
  )

  const popupRef = useRef<Popup | null>(null)
  const openKeyRef = useRef<string | null>(null)
  const firstLabelRef = useRef<string | undefined>(undefined)

  /** Shows the popup for a checkpoint, or refreshes it when its weather or risk arrives. */
  const showPopup = useEffectEvent((key: string, target: MapLibreMap) => {
    const [routeIndex] = key.split(':').map(Number)
    const checkpoint = checkpointsByRoute[routeIndex!]?.find((item) => item.key === key)
    const popup = popupRef.current
    if (!checkpoint || !popup) return
    popup
      .setLngLat([checkpoint.lon, checkpoint.lat])
      .setDOMContent(checkpointPopup(routeIndex! + 1, checkpoint, weather[key], risks[key]))
    if (!popup.isOpen()) popup.addTo(target)
    openKeyRef.current = key
  })

  // One handler for every click, so overlapping routes and dots give one clear answer.
  const handleClick = useEffectEvent((point: Point, target: MapLibreMap) => {
    const { x, y } = point
    const checkpoints = target.queryRenderedFeatures(
      [
        [x - CLICK_REACH, y - CLICK_REACH],
        [x + CLICK_REACH, y + CLICK_REACH],
      ],
      { layers: CHECKPOINT_HIT_LAYERS },
    )
    const checkpoint =
      checkpoints.find((feature) => feature.properties.route === selectedRoute) ?? checkpoints[0]
    if (checkpoint) {
      useUiStore.getState().selectRoute(Number(checkpoint.properties.route))
      showPopup(String(checkpoint.properties.key), target)
      return
    }
    popupRef.current?.remove()
    const routesHit = target
      .queryRenderedFeatures(point, { layers: ROUTE_HIT_LAYERS })
      .map((feature) => ROUTE_HIT_LAYERS.indexOf(feature.layer.id))
    // Where routes share a road, a click keeps the selected one.
    if (routesHit.length > 0 && !routesHit.includes(selectedRoute)) {
      useUiStore.getState().selectRoute(routesHit[0]!)
    }
  })

  useEffect(() => {
    const instance = new MapLibreMap({
      container: containerRef.current!,
      style: MAP_STYLE,
      // The contiguous United States, until the trip is known.
      bounds: [
        [-125, 24],
        [-66, 50],
      ],
      attributionControl: false,
    })
    // The popup closes itself only through `handleClick`, which also knows when to keep it.
    const popup = new Popup({ offset: 12, maxWidth: '260px', closeOnClick: false })
    popup.on('close', () => {
      openKeyRef.current = null
    })
    popupRef.current = popup
    instance.addControl(new NavigationControl({ showCompass: false }), 'top-right')
    // On narrow screens the forecast slider has the bottom edge.
    const isNarrow = window.innerWidth < NARROW_SCREEN
    instance.addControl(new AttributionControl(), isNarrow ? 'top-left' : 'bottom-right')
    if (isNarrow) {
      // Start the credits folded behind their "i" button, where they would cover the map.
      const credits = instance.getContainer().querySelector('.maplibregl-ctrl-attrib')
      credits?.classList.remove('maplibregl-compact-show')
      credits?.removeAttribute('open')
    }
    instance.on('load', () => {
      firstLabelRef.current = addLayers(instance)
      setMap(instance)
    })
    instance.on('click', (event) => handleClick(event.point, instance))

    const setCursor = (cursor: string) => () => {
      instance.getCanvas().style.cursor = cursor
    }
    for (const layer of [...CHECKPOINT_HIT_LAYERS, ...ROUTE_HIT_LAYERS]) {
      instance.on('mouseenter', layer, setCursor('pointer'))
      instance.on('mouseleave', layer, setCursor(''))
    }
    return () => {
      popupRef.current = null
      instance.remove()
    }
  }, [])

  // A popup belongs to one set of checkpoints: close it when they change.
  useEffect(
    () => () => {
      popupRef.current?.remove()
    },
    [routes, interval],
  )

  // Keep an open popup current as weather and risk arrive.
  useEffect(() => {
    if (map && openKeyRef.current) showPopup(openKeyRef.current, map)
  }, [map, weather, risks])

  // Frame the trip: roughly at first, then exactly once the routes are known.
  useEffect(() => {
    if (!map) return
    const markers = [
      placeMarker('origin', origin).addTo(map),
      placeMarker('destination', destination).addTo(map),
    ]
    const bounds = new LngLatBounds().extend(origin.position).extend(destination.position)
    for (const route of routes ?? []) for (const point of route.path) bounds.extend(point)
    map.fitBounds(bounds, { padding: fitPadding(), duration: routes ? 900 : 0, maxZoom: 11 })
    return () => markers.forEach((marker) => marker.remove())
  }, [map, origin, destination, routes])

  useEffect(() => {
    if (!map) return
    const labels: Marker[] = []
    for (let index = 0; index < MAX_ROUTES; index++) {
      const route = routes?.[index]
      map.getSource<GeoJSONSource>(routeSource(index))?.setData({
        type: 'FeatureCollection',
        features: route
          ? [
              {
                type: 'Feature',
                properties: {},
                geometry: { type: 'LineString', coordinates: route.path },
              },
            ]
          : [],
      })
      if (!route) continue

      // Spread the labels along the routes, so they do not sit on top of each other.
      const [lon, lat] = route.milestones[
        Math.floor(route.milestones.length * (0.3 + 0.2 * index))
      ] ?? [0, 0]
      const element = document.createElement('button')
      element.type = 'button'
      element.className = 'map-route-label'
      element.dataset.route = String(index)
      element.textContent = `Route ${index + 1} · ${formatDuration(route.duration_minutes)}`
      element.addEventListener('click', () => useUiStore.getState().selectRoute(index))
      labels.push(new Marker({ element }).setLngLat([lon, lat]).addTo(map))
    }
    return () => labels.forEach((label) => label.remove())
  }, [map, routes])

  // Risk colours: along each line, and on each checkpoint dot.
  useEffect(() => {
    if (!map) return
    const levelOf = ({ key }: Checkpoint) => risks[key]?.[0] ?? null

    for (let index = 0; index < MAX_ROUTES; index++) {
      const route = routes?.[index]
      const checkpoints = checkpointsByRoute[index]
      const gradient =
        route && checkpoints
          ? riskGradient(
              checkpoints.map(levelOf),
              progressAtMiles(
                route.path,
                route.distance_miles,
                segmentEdges(checkpoints.map((checkpoint) => checkpoint.miles)),
              ),
            )
          : plainGradient(UNSCORED_COLOR)
      map.setPaintProperty(routeLayers(index).line, 'line-gradient', gradient)
    }

    map.getSource<GeoJSONSource>(CHECKPOINT_SOURCE)?.setData({
      type: 'FeatureCollection',
      features: checkpointsByRoute.flatMap((checkpoints, route) =>
        checkpoints.map((checkpoint, index) => ({
          type: 'Feature' as const,
          properties: {
            key: checkpoint.key,
            route,
            tier: tierOf(checkpoint.miles, index === checkpoints.length - 1),
            risk: levelOf(checkpoint) ?? -1,
          },
          geometry: { type: 'Point' as const, coordinates: [checkpoint.lon, checkpoint.lat] },
        })),
      ),
    })
  }, [map, routes, checkpointsByRoute, risks])

  // The selected route is drawn on top, wider and fully opaque.
  useEffect(() => {
    if (!map) return
    for (let index = 0; index < MAX_ROUTES; index++) {
      const { casing, line } = routeLayers(index)
      const isSelected = index === selectedRoute
      map.setPaintProperty(line, 'line-width', isSelected ? 6 : 4)
      map.setPaintProperty(line, 'line-opacity', isSelected ? 1 : 0.55)
      map.setPaintProperty(casing, 'line-width', isSelected ? 10 : 6)
      map.setPaintProperty(casing, 'line-opacity', isSelected ? 1 : 0.7)
    }
    // Moving it to just under the basemap's labels puts it above the other routes.
    const { casing, line } = routeLayers(selectedRoute)
    map.moveLayer(casing, firstLabelRef.current)
    map.moveLayer(line, firstLabelRef.current)
    for (const label of map.getContainer().querySelectorAll<HTMLElement>('.map-route-label')) {
      label.setAttribute('aria-pressed', String(label.dataset.route === String(selectedRoute)))
    }
    for (const layer of CHECKPOINT_HIT_LAYERS) {
      map.setPaintProperty(layer, layer === NO_TRAVEL_LAYER ? 'icon-opacity' : 'circle-opacity', [
        'case',
        ['==', ['get', 'route'], selectedRoute],
        1,
        0.35,
      ])
    }
  }, [map, routes, selectedRoute])

  // The heatmap follows the slider by subscribing to the store directly, so dragging the
  // slider repaints one small image and never re-renders this component.
  useEffect(() => {
    if (!map || corridor.status !== 'ready') return
    const heatmap = showHeatmap(map, buildRaster(corridor.corridor))
    heatmap.paint(useUiStore.getState().hour)
    const unsubscribe = useUiStore.subscribe((state, previous) => {
      if (state.hour !== previous.hour) heatmap.paint(state.hour)
    })
    return () => {
      unsubscribe()
      heatmap.remove()
    }
  }, [map, corridor])

  // A marker for where the truck is at the slider's hour, on the selected route.
  useEffect(() => {
    const route = routes?.[selectedRoute]
    if (!map || !route || corridor.status !== 'ready') return
    const element = document.createElement('div')
    element.className = 'map-truck'
    element.title = 'Where the truck is at this time'
    const marker = new Marker({ element })
    // Hour 0 is the start of the departure hour, so the truck sets off a little after it.
    const minutesBeforeDeparture =
      (departure.getTime() - new Date(corridor.corridor.start).getTime()) / 60_000

    const place = (hour: number) => {
      const minutes = hour * 60 - minutesBeforeDeparture
      const position = truckPositionAt(route.milestones, hour === 0 ? 0 : minutes)
      if (position) marker.setLngLat(position).addTo(map)
      else marker.remove()
    }
    place(useUiStore.getState().hour)
    const unsubscribe = useUiStore.subscribe((state, previous) => {
      if (state.hour !== previous.hour) place(state.hour)
    })
    return () => {
      unsubscribe()
      marker.remove()
    }
  }, [map, routes, selectedRoute, corridor, departure])

  return (
    <div className={visible ? 'route-map route-map--visible' : 'route-map'}>
      <div ref={containerRef} className="route-map__canvas" />
      <div className="route-map__dock">
        <ul className="route-map__legend" aria-label="Risk levels">
          {RISK_LEVELS.map((level) => (
            <li key={level}>
              <RiskChip level={level} />
            </li>
          ))}
          <li className="route-map__unscored" style={{ background: UNSCORED_COLOR }}>
            Not checked yet
          </li>
        </ul>
        {routes && <ForecastSlider corridor={corridor} />}
      </div>
    </div>
  )
}

export default memo(RouteMap)
