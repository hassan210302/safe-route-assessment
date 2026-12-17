import { type Ref, useMemo } from 'react'
import type { Group } from 'three'
import { FinishedParts } from './FinishedParts'
import { createWheel, TYRE_WIDTH, WHEEL_RADIUS } from './wheelParts'

const WHEEL_OFFSET = 1.28 - TYRE_WIDTH / 2
const SIDES = [-1, 1] as const

interface AxlesProps {
  kind: 'steer' | 'dual'
  positions: number[]
  registerWheel: Ref<Group>
}

export function Axles({ kind, positions, registerWheel }: AxlesProps) {
  const wheels = useMemo(
    () => SIDES.map((side) => ({ side, parts: createWheel(kind, side) })),
    [kind],
  )
  return positions.flatMap((z) =>
    wheels.map(({ side, parts }) => (
      <group
        key={`${z}:${side}`}
        ref={registerWheel}
        position={[side * WHEEL_OFFSET, WHEEL_RADIUS, z]}
      >
        <FinishedParts parts={parts} />
      </group>
    )),
  )
}
