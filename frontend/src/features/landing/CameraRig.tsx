import { useFrame } from '@react-three/fiber'
import { type RefObject, useRef } from 'react'
import { MathUtils, PerspectiveCamera, Vector3 } from 'three'
import { LANE_OFFSET, roadPointAt } from './road'

const INTRO_SECONDS = 5.5
const REVEAL_AT = 0.74
const SPEED = 17

const OVERHEAD = { elevation: 1.52, azimuth: -2.5, radius: 135 }
const ROADSIDE = { elevation: 0.17, azimuth: -0.62, radius: 16.5 }
const PORTRAIT_RADIUS = 27

const truck = new Vector3()
const forward = new Vector3()
const right = new Vector3()

const easeInOut = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2)

interface CameraRigProps {
  travelledRef: RefObject<number>
  skipped: boolean
  still: boolean
  onReveal: () => void
}

/** Drives the truck forward and orbits the camera from overhead down to the roadside. */
export function CameraRig({ travelledRef, skipped, still, onReveal }: CameraRigProps) {
  const progressRef = useRef(0)
  const revealedRef = useRef(false)
  const idleTimeRef = useRef(0)

  useFrame(({ camera, size }, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05)
    if (!still) travelledRef.current += SPEED * delta

    const introRate = skipped ? 6 : 1
    progressRef.current = still
      ? 1
      : Math.min(1, progressRef.current + (delta * introRate) / INTRO_SECONDS)
    if (!revealedRef.current && progressRef.current >= REVEAL_AT) {
      revealedRef.current = true
      onReveal()
    }

    const t = easeInOut(progressRef.current)
    if (progressRef.current === 1) idleTimeRef.current += delta
    const drift = 0.16 * Math.sin(idleTimeRef.current * 0.16)

    const isPortrait = size.width < 900
    const elevation = MathUtils.lerp(OVERHEAD.elevation, ROADSIDE.elevation, t)
    const azimuth = MathUtils.lerp(OVERHEAD.azimuth, ROADSIDE.azimuth, t) + drift
    const endRadius = isPortrait ? PORTRAIT_RADIUS : ROADSIDE.radius
    // Interpolating the exponent keeps the zoom speed visually constant.
    const radius = OVERHEAD.radius * (endRadius / OVERHEAD.radius) ** t

    roadPointAt(travelledRef.current + 3.5, LANE_OFFSET, truck)
    roadPointAt(travelledRef.current + 9.5, LANE_OFFSET, forward)
      .sub(truck)
      .normalize()
    right.set(-forward.z, 0, forward.x)
    truck.y = 1.9

    const ground = radius * Math.cos(elevation)
    camera.position
      .copy(truck)
      .addScaledVector(forward, ground * Math.cos(azimuth))
      .addScaledVector(right, ground * Math.sin(azimuth))
    camera.position.y += radius * Math.sin(elevation)
    camera.lookAt(truck)

    const shiftX = isPortrait ? 0 : -0.17 * size.width * t
    const shiftY = isPortrait ? 0.33 * size.height * t : 0
    if (camera instanceof PerspectiveCamera) {
      camera.setViewOffset(size.width, size.height, shiftX, shiftY, size.width, size.height)
    }
  })

  return null
}
