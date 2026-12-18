import { describe, expect, it } from 'vitest'
import { progressAtMiles, segmentEdges } from './lineProgress'

describe('progressAtMiles', () => {
  it('is the plain fraction on a line along the equator', () => {
    const path: [number, number][] = [
      [0, 0],
      [1, 0],
      [4, 0],
    ]
    const [start, quarter, end] = progressAtMiles(path, 400, [0, 100, 400])
    expect(start).toBe(0)
    expect(quarter).toBeCloseTo(0.25, 5)
    expect(end).toBeCloseTo(1, 5)
  })

  it('moves the halfway mile towards the start on a route heading north', () => {
    // Mercator stretches the northern half, so the first half of the miles is less than half the line.
    const path: [number, number][] = [
      [-97, 30],
      [-97, 40],
      [-97, 50],
    ]
    const [half] = progressAtMiles(path, 1382, [691])
    expect(half).toBeGreaterThan(0.44)
    expect(half).toBeLessThan(0.47)
  })

  it('scales a simplified path to the road distance and clamps past the end', () => {
    const path: [number, number][] = [
      [0, 0],
      [2, 0],
    ]
    expect(progressAtMiles(path, 200, [100, 250])).toEqual([0.5, 1])
  })
})

describe('segmentEdges', () => {
  it('puts an edge halfway between neighbouring checkpoints', () => {
    expect(segmentEdges([0, 10, 20, 26])).toEqual([5, 15, 23])
  })
})
