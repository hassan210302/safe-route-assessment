import type { Corridor } from '../../lib/api'
import { RISK_STYLES } from '../../lib/risk'

export const LAST_HOUR = 48
/** Canvas pixels per grid cell. More is smoother; the cost per slider step grows with it. */
const PIXELS_PER_CELL = 16
const UNKNOWN = -1
/** How strongly each risk level is painted. Low stays faint so the map remains readable. */
const LEVEL_ALPHA = [0.16, 0.42, 0.5, 0.56, 0.66]

const toRadians = (degrees: number) => (degrees * Math.PI) / 180
const mercatorY = (lat: number) => Math.log(Math.tan(Math.PI / 4 + toRadians(lat) / 2))
const latitudeAt = (y: number) => ((2 * Math.atan(Math.exp(y)) - Math.PI / 2) * 180) / Math.PI

/** Everything about a corridor that does not change with the hour, worked out once. */
export interface HeatmapRaster {
  width: number
  height: number
  /** Corners in map order: top-left, top-right, bottom-right, bottom-left, as [lon, lat]. */
  corners: [[number, number], [number, number], [number, number], [number, number]]
  /** For each pixel, the four surrounding cells (index into `levelsByHour` rows, or -1). */
  neighbours: Int32Array
  /** For each pixel, how much each of those four cells counts. */
  weights: Float32Array
  /** For each hour, the risk level of every corridor cell (-1 when unknown). */
  levelsByHour: Int8Array[]
}

export function buildRaster({ grid, cells }: Corridor): HeatmapRaster {
  const { south, west, step, rows, cols } = grid
  const width = cols * PIXELS_PER_CELL
  const height = rows * PIXELS_PER_CELL
  const north = south + (rows - 1) * step
  // The image reaches half a cell past the outermost cell centres.
  const top = mercatorY(north + step / 2)
  const bottom = mercatorY(south - step / 2)

  const cellAt = new Int32Array(rows * cols).fill(-1)
  cells.forEach(([row, col], index) => {
    cellAt[row * cols + col] = index
  })

  const neighbours = new Int32Array(width * height * 4)
  const weights = new Float32Array(width * height * 4)
  for (let y = 0; y < height; y++) {
    // Rows are spaced evenly on the Mercator plane, because that is how the map stretches the image.
    const lat = latitudeAt(top + ((y + 0.5) / height) * (bottom - top))
    const gridRow = (lat - south) / step
    const row0 = Math.floor(gridRow)
    const rowShare = gridRow - row0
    for (let x = 0; x < width; x++) {
      const gridCol = (x + 0.5) / PIXELS_PER_CELL - 0.5
      const col0 = Math.floor(gridCol)
      const colShare = gridCol - col0
      const pixel = (y * width + x) * 4
      for (let corner = 0; corner < 4; corner++) {
        const row = row0 + (corner >> 1)
        const col = col0 + (corner & 1)
        const inGrid = row >= 0 && row < rows && col >= 0 && col < cols
        neighbours[pixel + corner] = inGrid ? cellAt[row * cols + col]! : -1
        weights[pixel + corner] =
          (corner >> 1 ? rowShare : 1 - rowShare) * (corner & 1 ? colShare : 1 - colShare)
      }
    }
  }

  const levelsByHour = Array.from({ length: LAST_HOUR + 1 }, (_, hour) =>
    Int8Array.from(cells, ([, , levels]) => {
      const level = Number(levels[hour])
      return Number.isNaN(level) ? UNKNOWN : level
    }),
  )
  const eastEdge = west + (cols - 0.5) * step
  const westEdge = west - step / 2
  return {
    width,
    height,
    corners: [
      [westEdge, north + step / 2],
      [eastEdge, north + step / 2],
      [eastEdge, south - step / 2],
      [westEdge, south - step / 2],
    ],
    neighbours,
    weights,
    levelsByHour,
  }
}

const PALETTE = RISK_STYLES.map(({ color }) => [
  Number.parseInt(color.slice(1, 3), 16),
  Number.parseInt(color.slice(3, 5), 16),
  Number.parseInt(color.slice(5, 7), 16),
])

/**
 * Fills `pixels` (RGBA) with the corridor's risk at one hour.
 *
 * Each pixel blends the cells around it and is then painted in the colour of the nearest
 * risk level, so the picture uses exactly the legend's colours. It fades out towards the
 * edge of the corridor. Overlapping cells are averaged, never added together.
 */
export function paintHour(raster: HeatmapRaster, hour: number, pixels: Uint8ClampedArray): void {
  const levels = raster.levelsByHour[hour]!
  const { neighbours, weights } = raster
  for (let pixel = 0; pixel < neighbours.length; pixel += 4) {
    let inside = 0
    let known = 0
    let total = 0
    for (let corner = 0; corner < 4; corner++) {
      const cell = neighbours[pixel + corner]!
      if (cell < 0) continue
      const weight = weights[pixel + corner]!
      inside += weight
      const level = levels[cell]!
      if (level === UNKNOWN) continue
      known += weight
      total += weight * level
    }
    if (known === 0) {
      pixels[pixel + 3] = 0
      continue
    }
    const level = Math.round(total / known)
    const [red, green, blue] = PALETTE[level]!
    pixels[pixel] = red!
    pixels[pixel + 1] = green!
    pixels[pixel + 2] = blue!
    pixels[pixel + 3] = 255 * LEVEL_ALPHA[level]! * Math.min(inside, 1)
  }
}
