import { describe, expect, it } from 'vitest'
import type { Milestone, RouteOption } from '../../lib/api'
import { checkpointsFor, coarsestFirst, defaultInterval } from './checkpoints'

const DEPARTURE = new Date('2026-12-18T12:00:00Z')

/** A route with a milestone every 5 miles at 60 mph, plus one at the destination. */
function routeOf(miles: number): RouteOption {
  const marks = Array.from({ length: Math.ceil(miles / 5) }, (_, index) => index * 5)
  const milestones = [...marks, miles].map((mile): Milestone => [-100 + mile / 100, 40, mile, mile])
  return { distance_miles: miles, duration_minutes: miles, main_roads: [], path: [], milestones }
}

describe('checkpointsFor', () => {
  it('places a checkpoint at each interval and always ends at the destination', () => {
    const route = routeOf(62)
    const milesAt = (interval: 10 | 25 | 50) =>
      checkpointsFor(route, 0, DEPARTURE, interval).map((checkpoint) => checkpoint.miles)

    expect(milesAt(10)).toEqual([0, 10, 20, 30, 40, 50, 60, 62])
    expect(milesAt(25)).toEqual([0, 25, 50, 62])
    expect(milesAt(50)).toEqual([0, 50, 62])
  })

  it('does not repeat the destination when it falls on an interval', () => {
    const miles = checkpointsFor(routeOf(50), 0, DEPARTURE, 25).map((checkpoint) => checkpoint.miles)
    expect(miles).toEqual([0, 25, 50])
  })

  it('uses the arrival time at the checkpoint, not the departure time', () => {
    const [, second] = checkpointsFor(routeOf(62), 0, DEPARTURE, 25)
    expect(second?.arrival.toISOString()).toBe('2026-12-18T12:25:00.000Z')
  })

  it('gives a checkpoint the same key at every spacing, so loaded weather is reused', () => {
    const keysAt = (interval: 10 | 50) =>
      checkpointsFor(routeOf(100), 2, DEPARTURE, interval).map((checkpoint) => checkpoint.key)
    expect(keysAt(10)).toEqual(expect.arrayContaining(keysAt(50)))
    expect(keysAt(50)[1]).toBe('2:10')
  })
})

describe('coarsestFirst', () => {
  it('puts 50 mile marks and the destination first, then 25, then the rest', () => {
    const ordered = coarsestFirst(checkpointsFor(routeOf(62), 0, DEPARTURE, 10))
    expect(ordered.map((checkpoint) => checkpoint.miles)).toEqual([0, 50, 62, 10, 20, 30, 40, 60])
  })
})

describe('defaultInterval', () => {
  it('widens the spacing as the longest route grows', () => {
    expect(defaultInterval([routeOf(600), routeOf(200)])).toBe(10)
    expect(defaultInterval([routeOf(605)])).toBe(25)
    expect(defaultInterval([routeOf(1500)])).toBe(25)
    expect(defaultInterval([routeOf(1505)])).toBe(50)
  })
})
