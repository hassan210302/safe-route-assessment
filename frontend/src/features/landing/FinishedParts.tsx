import { DoubleSide } from 'three'
import type { Finish, FinishedGeometry } from './truckGeometry'

/** Thin bright trim throws streaky shadows across the paint, so it casts none. */
const SHADOWLESS: Finish[] = ['lamp', 'chrome']
const COMMON = { vertexColors: true, side: DoubleSide }

function FinishMaterial({ finish }: { finish: Finish }) {
  switch (finish) {
    case 'paint':
      return (
        <meshPhysicalMaterial
          {...COMMON}
          metalness={0.25}
          roughness={0.5}
          clearcoat={1}
          clearcoatRoughness={0.04}
        />
      )
    case 'glass':
      return <meshPhysicalMaterial {...COMMON} roughness={0.04} ior={1.9} />
    case 'chrome':
      return <meshStandardMaterial {...COMMON} metalness={1} roughness={0.08} />
    case 'metal':
      return <meshStandardMaterial {...COMMON} metalness={1} roughness={0.3} />
    case 'panel':
      return <meshStandardMaterial {...COMMON} metalness={0.05} roughness={0.34} />
    case 'matte':
      return <meshStandardMaterial {...COMMON} roughness={0.8} />
    case 'lamp':
      return <meshBasicMaterial {...COMMON} toneMapped={false} />
  }
}

export function FinishedParts({ parts }: { parts: FinishedGeometry[] }) {
  return parts.map(({ finish, geometry }) => (
    <mesh key={finish} geometry={geometry} castShadow={!SHADOWLESS.includes(finish)} receiveShadow>
      <FinishMaterial finish={finish} />
    </mesh>
  ))
}
