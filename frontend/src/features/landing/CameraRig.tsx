import { useFrame, useThree } from '@react-three/fiber'
import { type RefObject, useEffect, useRef } from 'react'
import { MathUtils, PerspectiveCamera, Vector3 } from 'three'
import { LANE_OFFSET, roadPointAt } from './road'

const INTRO_SECONDS = 5.5
const REVEAL_AT = 0.74
const SPEED = 17

const OVERHEAD = { elevation: 1.52, azimuth: -2.5, radius: 135 }
const ROADSIDE = { elevation: 0.17, azimuth: -0.62, radius: 16.5 }
const PORTRAIT_RADIUS = 27

// Dragging the scene swings the camera around the truck.
const DRAG_AZIMUTH_PER_PIXEL = 0.006
const DRAG_ELEVATION_PER_PIXEL = 0.004
// Keeps the camera above the road and below straight overhead.
const MIN_ELEVATION = 0.06
const MAX_ELEVATION = 1.1
const DRAG_SMOOTHING = 9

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

/**
 * Drives the truck forward and orbits the camera from overhead down to the roadside.
 * After the intro, dragging the scene swings the camera around the truck.
 */
export function CameraRig({ travelledRef, skipped, still, onReveal }: CameraRigProps) {
  const progressRef = useRef(0)
  const revealedRef = useRef(false)
  const idleTimeRef = useRef(0)
  // How far the driver has swung the camera: where they asked for, and where it has eased to.
  const dragRef = useRef({ azimuth: 0, elevation: 0, easedAzimuth: 0, easedElevation: 0 })
  const canvas = useThree((state) => state.gl.domElement)
  const invalidate = useThree((state) => state.invalidate)

  useEffect(() => {
    let last: { x: number; y: number } | null = null

    const start = (event: PointerEvent) => {
      // The intro owns the camera until it has finished.
      if (progressRef.current < 1) return
      last = { x: event.clientX, y: event.clientY }
      canvas.setPointerCapture(event.pointerId)
      canvas.style.cursor = 'grabbing'
    }
    const move = (event: PointerEvent) => {
      if (!last) return
      const drag = dragRef.current
      drag.azimuth -= (event.clientX - last.x) * DRAG_AZIMUTH_PER_PIXEL
      drag.elevation = MathUtils.clamp(
        drag.elevation + (event.clientY - last.y) * DRAG_ELEVATION_PER_PIXEL,
        MIN_ELEVATION - ROADSIDE.elevation,
        MAX_ELEVATION - ROADSIDE.elevation,
      )
      last = { x: event.clientX, y: event.clientY }
      invalidate()
    }
    const end = () => {
      last = null
      canvas.style.cursor = ''
    }

    canvas.addEventListener('pointerdown', start)
    canvas.addEventListener('pointermove', move)
    canvas.addEventListener('pointerup', end)
    canvas.addEventListener('pointercancel', end)
    return () => {
      canvas.removeEventListener('pointerdown', start)
      canvas.removeEventListener('pointermove', move)
      canvas.removeEventListener('pointerup', end)
      canvas.removeEventListener('pointercancel', end)
    }
  }, [canvas, invalidate])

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
    const drag = dragRef.current
    // With motion turned off there are no further frames to ease over, so jump straight there.
    const ease = still ? 1 : 1 - Math.exp(-DRAG_SMOOTHING * delta)
    drag.easedAzimuth += (drag.azimuth - drag.easedAzimuth) * ease
    drag.easedElevation += (drag.elevation - drag.easedElevation) * ease

    const elevation =
      MathUtils.lerp(OVERHEAD.elevation, ROADSIDE.elevation, t) + drag.easedElevation
    const azimuth =
      MathUtils.lerp(OVERHEAD.azimuth, ROADSIDE.azimuth, t) + drift + drag.easedAzimuth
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
