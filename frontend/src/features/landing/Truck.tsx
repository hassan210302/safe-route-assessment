import { useFrame } from '@react-three/fiber'
import { type Ref, type RefObject, useCallback, useMemo, useRef } from 'react'
import { ExtrudeGeometry, type Group, type MeshStandardMaterialParameters, Shape, Vector3 } from 'three'
import { LANE_OFFSET, roadPointAt } from './road'

const WHEEL_RADIUS = 0.52
const FRONT_AXLE = 5
const TRAILER_AXLE = 10.5
const PAINT = '#b3261e'
const CHROME = { color: '#d5dade', metalness: 0.2, roughness: 0.35 }
const DARK = '#1c2023'

type Triple = [number, number, number]

interface WheelProps {
  registerWheel: Ref<Group>
}

const hitch = new Vector3()
const aim = new Vector3()

/** Extrudes a side profile of [forward, up] points across the width of the truck. */
function createBody(profile: [number, number][], width: number): ExtrudeGeometry {
  const bevel = 0.07
  const shape = new Shape()
  profile.forEach(([z, y], i) => (i === 0 ? shape.moveTo(z, y) : shape.lineTo(z, y)))
  return new ExtrudeGeometry(shape, {
    depth: width - bevel * 2,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: 3,
  })
    .translate(0, 0, -(width / 2 - bevel))
    .rotateY(-Math.PI / 2)
}

interface BoxProps
  extends Pick<
    MeshStandardMaterialParameters,
    'metalness' | 'roughness' | 'emissiveIntensity'
  > {
  size: Triple
  position: Triple
  rotation?: Triple
  color: string
  emissive?: string
}

function Box({ size, position, rotation, color, ...material }: BoxProps) {
  return (
    <mesh position={position} rotation={rotation} castShadow>
      <boxGeometry args={size} />
      <meshStandardMaterial color={color} roughness={0.6} {...material} />
    </mesh>
  )
}

interface AxleProps extends WheelProps {
  z: number
  width: number
}

function Axle({ z, width, registerWheel }: AxleProps) {
  return [-1, 1].map((side) => (
    <group
      key={side}
      ref={registerWheel}
      position={[side * (1.22 - width / 2), WHEEL_RADIUS, z]}
    >
      <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[WHEEL_RADIUS, WHEEL_RADIUS, width, 28]} />
        <meshStandardMaterial color="#17191b" roughness={0.95} />
      </mesh>
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.28, 0.28, width + 0.03, 10]} />
        <meshStandardMaterial {...CHROME} flatShading />
      </mesh>
    </group>
  ))
}

function Tractor({ registerWheel }: WheelProps) {
  const cab = useMemo(
    () =>
      createBody(
        [[1.5, 0.95], [1.5, 3.95], [2.1, 3.95], [3.05, 3.4], [3.6, 2.3], [3.6, 0.95]],
        2.4,
      ),
    [],
  )
  const hood = useMemo(
    () => createBody([[3.5, 0.95], [3.5, 2.25], [5.6, 2], [5.85, 1.75], [5.9, 0.95]], 1.8),
    [],
  )

  return (
    <>
      {[cab, hood].map((geometry) => (
        <mesh key={geometry.uuid} geometry={geometry} castShadow>
          <meshStandardMaterial color={PAINT} roughness={0.35} metalness={0.15} />
        </mesh>
      ))}
      <Box size={[1, 0.3, 7]} position={[0, 0.8, 2.2]} color={DARK} />
      <Box
        size={[2.05, 1, 0.05]}
        position={[0, 2.88, 3.43]}
        rotation={[-0.46, 0, 0]}
        color="#16242c"
        roughness={0.12}
        metalness={0.4}
      />
      <Box size={[1.15, 0.85, 0.06]} position={[0, 1.42, 5.96]} {...CHROME} />
      {[1.2, 1.42, 1.64].map((y) => (
        <Box key={y} size={[1.02, 0.11, 0.04]} position={[0, y, 5.99]} color={DARK} />
      ))}
      <Box size={[2.4, 0.36, 0.3]} position={[0, 0.66, 5.95]} {...CHROME} />
      {[-0.7, -0.35, 0, 0.35, 0.7].map((x) => (
        <Box
          key={x}
          size={[0.14, 0.07, 0.1]}
          position={[x, 3.62, 2.92]}
          color="#ffb020"
          emissive="#ff9500"
          emissiveIntensity={1.5}
        />
      ))}
      {[-1, 1].map((side) => (
        <group key={side}>
          <Box
            size={[0.04, 0.72, 0.85]}
            position={[side * 1.21, 2.75, 2.75]}
            color="#16242c"
            roughness={0.12}
          />
          <Box size={[0.42, 0.18, 1.35]} position={[side * 1.02, 1.2, FRONT_AXLE]} color={PAINT} />
          <Box
            size={[0.3, 0.26, 0.08]}
            position={[side * 0.95, 1.3, 5.72]}
            color="#fff6d8"
            emissive="#fff0c0"
            emissiveIntensity={1.6}
          />
          <Box size={[0.08, 0.6, 0.22]} position={[side * 1.5, 2.65, 3.55]} {...CHROME} />
          <Box size={[0.3, 0.04, 0.04]} position={[side * 1.34, 2.65, 3.5]} color={DARK} />
          <mesh position={[side * 1.02, 0.82, 2.75]} rotation={[Math.PI / 2, 0, 0]} castShadow>
            <cylinderGeometry args={[0.32, 0.32, 1.5, 20]} />
            <meshStandardMaterial {...CHROME} />
          </mesh>
          <mesh position={[side * 1.08, 2.6, 1.36]} castShadow>
            <cylinderGeometry args={[0.08, 0.08, 3.4, 12]} />
            <meshStandardMaterial {...CHROME} />
          </mesh>
        </group>
      ))}
      <Axle z={FRONT_AXLE} width={0.32} registerWheel={registerWheel} />
      <Axle z={0.6} width={0.6} registerWheel={registerWheel} />
      <Axle z={-0.6} width={0.6} registerWheel={registerWheel} />
    </>
  )
}

function Trailer({ registerWheel }: WheelProps) {
  return (
    <>
      <Box size={[2.5, 2.85, 13.6]} position={[0, 2.68, -5.75]} color="#eef0ee" />
      <Box size={[2.53, 0.34, 13.62]} position={[0, 1.75, -5.75]} color="#00674f" />
      <Box size={[1.1, 0.25, 12.5]} position={[0, 1.12, -6]} color={DARK} />
      {[-1, 1].map((side) => (
        <group key={side}>
          <Box size={[0.05, 0.65, 5.2]} position={[side * 1.15, 0.85, -5.6]} color="#cfd4d3" />
          <Box
            size={[0.24, 0.16, 0.06]}
            position={[side * 1, 1.15, -12.56]}
            color="#d01616"
            emissive="#d01616"
          />
        </group>
      ))}
      <Axle z={-9.9} width={0.6} registerWheel={registerWheel} />
      <Axle z={-11.1} width={0.6} registerWheel={registerWheel} />
    </>
  )
}

/** Tractor and trailer are steered separately so the rig bends at the hitch through curves. */
export function Truck({ travelledRef }: { travelledRef: RefObject<number> }) {
  const tractorRef = useRef<Group>(null)
  const trailerRef = useRef<Group>(null)
  const wheelsRef = useRef(new Set<Group>())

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
    roadPointAt(distance - TRAILER_AXLE, LANE_OFFSET, aim)
    trailer.lookAt(aim.negate().addScaledVector(hitch, 2))

    const spin = (distance / WHEEL_RADIUS) % (Math.PI * 2)
    for (const wheel of wheelsRef.current) wheel.rotation.set(spin, 0, 0)
  })

  return (
    <>
      <group ref={tractorRef}>
        <Tractor registerWheel={registerWheel} />
      </group>
      <group ref={trailerRef}>
        <Trailer registerWheel={registerWheel} />
      </group>
    </>
  )
}
