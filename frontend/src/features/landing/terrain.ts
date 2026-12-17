import { MathUtils, PlaneGeometry } from 'three'
import { distanceToRoad } from './road'

export const GROUND_SIZE = 720

export function terrainHeight(x: number, z: number, roadDistance: number): number {
  const hills =
    9 + 7 * Math.sin(x * 0.021) * Math.cos(z * 0.026) + 4 * Math.sin(x * 0.053 + z * 0.041)
  return -0.08 + MathUtils.smoothstep(roadDistance, 24, 95) * hills
}

export function createTerrain(): PlaneGeometry {
  const geometry = new PlaneGeometry(GROUND_SIZE, GROUND_SIZE, 120, 120).rotateX(-Math.PI / 2)
  const position = geometry.getAttribute('position')
  for (let i = 0; i < position.count; i += 1) {
    const x = position.getX(i)
    const z = position.getZ(i)
    position.setY(i, terrainHeight(x, z, distanceToRoad(x, z)))
  }
  geometry.computeVertexNormals()
  return geometry
}
