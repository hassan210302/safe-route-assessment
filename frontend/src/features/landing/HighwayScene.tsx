import { Canvas, useFrame } from '@react-three/fiber'
import { type RefObject, useRef } from 'react'
import type { DirectionalLight } from 'three'
import { CameraRig } from './CameraRig'
import { Landscape } from './Landscape'
import { roadPointAt } from './road'
import { Truck } from './Truck'

const HAZE = '#bfd0d6'

function Sun({ travelledRef }: { travelledRef: RefObject<number> }) {
  const lightRef = useRef<DirectionalLight>(null)

  useFrame(() => {
    if (!lightRef.current) return
    const { position, target } = lightRef.current
    roadPointAt(travelledRef.current - 3, 0, target.position)
    target.updateMatrixWorld()
    position.copy(target.position)
    position.x += 26
    position.y += 38
    position.z += 18
  })

  return (
    <directionalLight
      ref={lightRef}
      color="#ffe9c9"
      intensity={2.6}
      castShadow
      shadow-mapSize={[1024, 1024]}
      shadow-normalBias={0.05}
    >
      <orthographicCamera attach="shadow-camera" args={[-18, 18, 18, -18, 1, 90]} />
    </directionalLight>
  )
}

interface HighwaySceneProps {
  skipped: boolean
  still: boolean
  onReveal: () => void
}

export default function HighwayScene({ skipped, still, onReveal }: HighwaySceneProps) {
  const travelledRef = useRef(0)

  return (
    <Canvas
      shadows="percentage"
      dpr={[1, 1.75]}
      frameloop={still ? 'demand' : 'always'}
      camera={{ fov: 36, near: 1, far: 420 }}
    >
      <color attach="background" args={[HAZE]} />
      <fog attach="fog" args={[HAZE, 110, 330]} />
      <hemisphereLight args={['#dbe9f2', '#77805a', 1.5]} />
      <CameraRig travelledRef={travelledRef} skipped={skipped} still={still} onReveal={onReveal} />
      <Sun travelledRef={travelledRef} />
      <Landscape />
      <Truck travelledRef={travelledRef} />
    </Canvas>
  )
}
