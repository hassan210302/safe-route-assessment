import { useFrame } from '@react-three/fiber'
import { type RefObject, useCallback, useMemo, useRef } from 'react'
import { type Group, Vector3 } from 'three'
import { Axles } from './Axles'
import { ContactShadow } from './ContactShadow'
import { FinishedParts } from './FinishedParts'
import { LANE_OFFSET, roadPointAt } from './road'
import { createTractor, DRIVE_AXLES, FRONT_AXLE } from './tractorParts'
import { createTrailer, TRAILER_AXLES } from './trailerParts'
import { WHEEL_RADIUS } from './wheelParts'

const TRAILER_PIVOT = 12.4

const hitch = new Vector3()
const aim = new Vector3()

/** Tractor and trailer are steered separately so the rig bends at the hitch through curves. */
export function Truck({ travelledRef }: { travelledRef: RefObject<number> }) {
  const tractorRef = useRef<Group>(null)
  const trailerRef = useRef<Group>(null)
  const wheelsRef = useRef(new Set<Group>())
  const tractorParts = useMemo(() => createTractor(), [])
  const trailerParts = useMemo(() => createTrailer(), [])

  const registerWheel = useCallback((wheel: Group | null) => {
    if (!wheel) return
    const wheels = wheelsRef.current
    wheels.add(wheel)
    return () => {
      wheels.delete(wheel)
    }
  }, [])

  useFrame(() => {
    const tractor = tractorRef.current
    const trailer = trailerRef.current
    if (!tractor || !trailer) return

    const distance = travelledRef.current
    roadPointAt(distance, LANE_OFFSET, hitch)

    tractor.position.copy(hitch)
    tractor.lookAt(roadPointAt(distance + FRONT_AXLE, LANE_OFFSET, aim))

    trailer.position.copy(hitch)
    roadPointAt(distance - TRAILER_PIVOT, LANE_OFFSET, aim)
    trailer.lookAt(aim.negate().addScaledVector(hitch, 2))

    const spin = (distance / WHEEL_RADIUS) % (Math.PI * 2)
    for (const wheel of wheelsRef.current) wheel.rotation.set(spin, 0, 0)
  })

  return (
    <>
      <group ref={tractorRef}>
        <FinishedParts parts={tractorParts} />
        <Axles kind="steer" positions={[FRONT_AXLE]} registerWheel={registerWheel} />
        <Axles kind="dual" positions={DRIVE_AXLES} registerWheel={registerWheel} />
        <ContactShadow width={3.4} length={9.4} z={2.8} />
      </group>
      <group ref={trailerRef}>
        <FinishedParts parts={trailerParts} />
        <Axles kind="dual" positions={TRAILER_AXLES} registerWheel={registerWheel} />
        <ContactShadow width={3.3} length={14.5} z={-8.3} />
      </group>
    </>
  )
}
