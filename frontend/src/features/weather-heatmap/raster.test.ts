import { describe, expect, it } from 'vitest'
import type { Corridor } from '../../lib/api'
import { buildRaster, LAST_HOUR, paintHour } from './raster'

const hours = (first: string, rest: string) => first + rest.repeat(LAST_HOUR)

/** Two cells side by side: the western one turns Severe after hour 0, the eastern stays Low. */
const CORRIDOR: Corridor = {
  grid: { south: 40, west: -100, step: 0.5, rows: 1, cols: 3 },
  start: '2026-12-18T12:00:00+00:00',
  cells: [
    [0, 0, hours('0', '3')],
    [0, 1, hours('0', '0')],
  ],
}

function paint(hour: number) {
  const raster = buildRaster(CORRIDOR)
  const pixels = new Uint8ClampedArray(raster.width * raster.height * 4)
  paintHour(raster, hour, pixels)
  const at = (x: number) => {
    const offset = ((raster.height / 2) * raster.width + x) * 4
    return [...pixels.slice(offset, offset + 4)]
  }
  return { raster, at }
}

describe('buildRaster', () => {
  it('covers the grid plus half a cell on every side', () => {
    const { raster } = paint(0)
    expect([raster.width, raster.height]).toEqual([48, 16])
    expect(raster.corners[0]).toEqual([-100.25, 40.25])
    expect(raster.corners[2]).toEqual([-98.75, 39.75])
  })
})

describe('paintHour', () => {
  it('paints each cell in its risk colour for the chosen hour', () => {
    const calm = paint(0)
    expect(calm.at(8).slice(0, 3)).toEqual([0x2e, 0x7d, 0x32])
    expect(calm.at(24).slice(0, 3)).toEqual([0x2e, 0x7d, 0x32])

    const stormy = paint(1)
    expect(stormy.at(8).slice(0, 3)).toEqual([0xc6, 0x28, 0x28])
    expect(stormy.at(24).slice(0, 3)).toEqual([0x2e, 0x7d, 0x32])
  })

  it('uses only legend colours between cells, never a mix', () => {
    const { at } = paint(1)
    const legend = ['46,125,50', '249,200,14', '240,138,36', '198,40,40']
    for (let x = 8; x <= 24; x++) expect(legend).toContain(at(x).slice(0, 3).join())
  })

  it('is see-through outside the corridor and faint for Low risk', () => {
    const { at } = paint(1)
    expect(at(47)[3]).toBe(0)
    expect(at(24)[3]).toBeLessThan(at(8)[3]!)
  })

  it('leaves an hour without a forecast unpainted', () => {
    const unknown: Corridor = { ...CORRIDOR, cells: [[0, 0, '-'.repeat(LAST_HOUR + 1)]] }
    const raster = buildRaster(unknown)
    const pixels = new Uint8ClampedArray(raster.width * raster.height * 4).fill(9)
    paintHour(raster, 5, pixels)
    expect(pixels[3]).toBe(0)
  })
})
