import type { ThreeElements } from '@react-three/fiber'
import { useLayoutEffect, useRef } from 'react'
import type { Color, InstancedMesh, Matrix4 } from 'three'

type InstancesProps = Omit<ThreeElements['instancedMesh'], 'args' | 'ref'> & {
  matrices: Matrix4[]
  colors?: Color[]
}

export function Instances({ matrices, colors, children, ...props }: InstancesProps) {
  const meshRef = useRef<InstancedMesh>(null)
  useLayoutEffect(() => {
    const mesh = meshRef.current
    if (!mesh) return
    matrices.forEach((matrix, i) => mesh.setMatrixAt(i, matrix))
    colors?.forEach((color, i) => mesh.setColorAt(i, color))
    mesh.instanceMatrix.needsUpdate = true
    mesh.computeBoundingSphere()
  }, [matrices, colors])
  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, matrices.length]} {...props}>
      {children}
    </instancedMesh>
  )
}
