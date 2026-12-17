import { useMemo } from 'react'
import { CanvasTexture } from 'three'

function createShadowTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = 64
  canvas.height = 256
  const context = canvas.getContext('2d')
  if (context) {
    context.fillStyle = 'rgb(0 0 0 / 0.07)'
    for (let inset = 0; inset < 15; inset += 1) {
      context.beginPath()
      context.roundRect(inset, inset * 1.4, 64 - inset * 2, 256 - inset * 2.8, 16)
      context.fill()
    }
  }
  return new CanvasTexture(canvas)
}

interface ContactShadowProps {
  width: number
  length: number
  z: number
}

/** Soft darkening under the truck, where sunlight and skylight are both blocked. */
export function ContactShadow({ width, length, z }: ContactShadowProps) {
  const texture = useMemo(() => createShadowTexture(), [])
  return (
    <mesh position={[0, 0.075, z]} rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[width, length]} />
      <meshBasicMaterial map={texture} transparent depthWrite={false} />
    </mesh>
  )
}
