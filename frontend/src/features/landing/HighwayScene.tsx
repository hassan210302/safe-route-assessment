import { Canvas, useFrame } from '@react-three/fiber'
import { type RefObject, useRef } from 'react'
import type { DirectionalLight } from 'three'
import { CameraRig } from './CameraRig'
import { Landscape } from './Landscape'
import { roadPointAt } from './road'
import { Sky } from './Sky'
import { HAZE } from './skyTexture'
import { Truck } from './Truck'

function Sun({ travelledRef }: { travelledRef: RefObject<number> }) {
  const lightRef = useRef<DirectionalLight>(null)

  useFrame(() => {
    if (!lightRef.current) return
    const { position, target } = lightRef.current
    roadPointAt(travelledRef.current - 4, 0, target.position)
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
      shadow-mapSize={[2048, 2048]}
      shadow-normalBias={0.07}
      shadow-bias={-0.0015}
    >
      <orthographicCamera attach="shadow-camera" args={[-18, 18, 18, -18, 1, 90]} />
    </directionalLight>
  )
}

interface HighwaySceneProps {
  skipped: boolean
  still: boolean
  /** Stops drawing while something else covers the scene. */
  paused: boolean
  onReveal: () => void
}

export default function HighwayScene({ skipped, still, paused, onReveal }: HighwaySceneProps) {
  const travelledRef = useRef(0)

  return (
    <Canvas
      shadows="percentage"
      dpr={[1, 1.75]}
      frameloop={paused ? 'never' : still ? 'demand' : 'always'}
      camera={{ fov: 36, near: 1, far: 420 }}
    >
      <Sky />
      <fog attach="fog" args={[HAZE, 110, 330]} />
      <hemisphereLight args={['#dbe9f2', '#77805a', 1.5]} />
      <CameraRig travelledRef={travelledRef} skipped={skipped} still={still} onReveal={onReveal} />
      <Sun travelledRef={travelledRef} />
      <Landscape />
      <Truck travelledRef={travelledRef} />
    </Canvas>
  )
}
