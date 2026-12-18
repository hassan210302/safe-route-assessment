import { describe, expect, it } from 'vitest'
import type { Milestone } from '../../lib/api'
import { truckPositionAt } from './truckPosition'

const MILESTONES: Milestone[] = [
  [-100, 40, 0, 0],
  [-99, 40, 5, 10],
  [-97, 41, 10, 30],
]

describe('truckPositionAt', () => {
  it('interpolates between the milestones on each side of the time', () => {
    expect(truckPositionAt(MILESTONES, 5)).toEqual([-99.5, 40])
    expect(truckPositionAt(MILESTONES, 20)).toEqual([-98, 40.5])
  })

  it('is exact at the start and the destination', () => {
    expect(truckPositionAt(MILESTONES, 0)).toEqual([-100, 40])
    expect(truckPositionAt(MILESTONES, 30)).toEqual([-97, 41])
  })

  it('is null before departure and after arrival', () => {
    expect(truckPositionAt(MILESTONES, -1)).toBeNull()
    expect(truckPositionAt(MILESTONES, 31)).toBeNull()
  })
})
