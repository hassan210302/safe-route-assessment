import type { CanvasSource, Map as MapLibreMap } from 'maplibre-gl'
import { type HeatmapRaster, paintHour } from './raster'

const HEATMAP = 'heatmap'

/**
 * Puts the heatmap on the map as one small image, under the routes.
 *
 * Changing the hour repaints that image on the main thread and hands it to the map in the
 * same frame. Nothing is sent to the map's worker and no tiles are rebuilt.
 */
export function showHeatmap(map: MapLibreMap, raster: HeatmapRaster) {
  const canvas = document.createElement('canvas')
  canvas.width = raster.width
  canvas.height = raster.height
  const context = canvas.getContext('2d')!
  const image = context.createImageData(raster.width, raster.height)

  const lowestRouteLayer = map.getStyle().layers.find((layer) => layer.id.startsWith('route-'))?.id
  map.addSource(HEATMAP, {
    type: 'canvas',
    canvas,
    coordinates: raster.corners,
    // The image only changes when the hour does, so the map must not re-read it every frame.
    animate: false,
  })
  map.addLayer(
    {
      id: HEATMAP,
      type: 'raster',
      source: HEATMAP,
      paint: { 'raster-fade-duration': 0, 'raster-resampling': 'linear' },
    },
    lowestRouteLayer,
  )

  return {
    paint(hour: number) {
      paintHour(raster, hour, image.data)
      context.putImageData(image, 0, 0)
      // With `animate` off, a play and pause is how the source is told to re-read the canvas.
      const source = map.getSource<CanvasSource>(HEATMAP)
      source?.play()
      source?.pause()
    },
    remove() {
      if (map.getLayer(HEATMAP)) map.removeLayer(HEATMAP)
      if (map.getSource(HEATMAP)) map.removeSource(HEATMAP)
    },
  }
}
