import type { ThreeElements } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef } from 'react'
import {
  type InstancedMesh,
  MathUtils,
  type Matrix4,
  Object3D,
  PlaneGeometry,
  Vector3,
} from 'three'
import { createRibbon, distanceToRoad, ROAD_LENGTH, ROAD_WIDTH, roadPointAt } from './road'

const GROUND_SIZE = 720
const TREE_COUNT = 900
const POST_SPACING = 18

function terrainHeight(x: number, z: number, roadDistance: number): number {
  const hills =
    9 + 7 * Math.sin(x * 0.021) * Math.cos(z * 0.026) + 4 * Math.sin(x * 0.053 + z * 0.041)
  return -0.08 + MathUtils.smoothstep(roadDistance, 24, 95) * hills
}

function createTerrain() {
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

function createTreeMatrices() {
  const random = MathUtils.seededRandom
  random(7)
  const dummy = new Object3D()
  const matrices: Matrix4[] = []
  while (matrices.length < TREE_COUNT) {
    const x = (random() - 0.5) * 520
    const z = (random() - 0.5) * 520
    const roadDistance = distanceToRoad(x, z)
    if (roadDistance < 19) continue
    const scale = 0.7 + random() * 0.9
    dummy.position.set(x, terrainHeight(x, z, roadDistance), z)
    dummy.rotation.y = random() * Math.PI
    dummy.scale.set(scale, scale * (0.9 + random() * 0.5), scale)
    dummy.updateMatrix()
    matrices.push(dummy.matrix.clone())
  }
  return matrices
}

function createPostMatrices() {
  const dummy = new Object3D()
  const point = new Vector3()
  const matrices: Matrix4[] = []
  for (let distance = 0; distance < ROAD_LENGTH - POST_SPACING / 2; distance += POST_SPACING) {
    for (const side of [-1, 1]) {
      roadPointAt(distance, side * (ROAD_WIDTH / 2 + 1.4), point)
      dummy.position.set(point.x, 0.5, point.z)
      dummy.updateMatrix()
      matrices.push(dummy.matrix.clone())
    }
  }
  return matrices
}

type InstancesProps = Omit<ThreeElements['instancedMesh'], 'args' | 'ref'> & {
  matrices: Matrix4[]
}

function Instances({ matrices, children, ...props }: InstancesProps) {
  const meshRef = useRef<InstancedMesh>(null)
  useLayoutEffect(() => {
    const mesh = meshRef.current
    if (!mesh) return
    matrices.forEach((matrix, i) => mesh.setMatrixAt(i, matrix))
    mesh.instanceMatrix.needsUpdate = true
    mesh.computeBoundingSphere()
  }, [matrices])
  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, matrices.length]} {...props}>
      {children}
    </instancedMesh>
  )
}

export function Landscape() {
  const terrain = useMemo(() => createTerrain(), [])
  const trees = useMemo(() => createTreeMatrices(), [])
  const posts = useMemo(() => createPostMatrices(), [])
  const road = useMemo(
    () => ({
      shoulder: createRibbon({ width: ROAD_WIDTH + 3.5, height: 0 }),
      asphalt: createRibbon({ width: ROAD_WIDTH, height: 0.03 }),
      edgeLeft: createRibbon({ width: 0.16, offset: -4.9, height: 0.06 }),
      edgeRight: createRibbon({ width: 0.16, offset: 4.9, height: 0.06 }),
      centre: createRibbon({ width: 0.2, height: 0.06, dash: 3 }),
    }),
    [],
  )

  return (
    <>
      <mesh geometry={terrain} receiveShadow>
        <meshStandardMaterial color="#7f8c5a" roughness={1} />
      </mesh>
      <mesh geometry={road.shoulder} receiveShadow>
        <meshStandardMaterial color="#a39a84" roughness={1} />
      </mesh>
      <mesh geometry={road.asphalt} receiveShadow>
        <meshStandardMaterial color="#3b3f43" roughness={0.95} />
      </mesh>
      {[road.edgeLeft, road.edgeRight].map((geometry) => (
        <mesh key={geometry.uuid} geometry={geometry} receiveShadow>
          <meshStandardMaterial color="#e9e9e4" />
        </mesh>
      ))}
      <mesh geometry={road.centre} receiveShadow>
        <meshStandardMaterial color="#f2b51d" />
      </mesh>
      <Instances matrices={trees}>
        <coneGeometry args={[2.1, 8.5, 7]} />
        <meshStandardMaterial color="#3d5a41" roughness={1} flatShading />
      </Instances>
      <Instances matrices={posts}>
        <boxGeometry args={[0.12, 1, 0.12]} />
        <meshStandardMaterial color="#f1f1ec" />
      </Instances>
    </>
  )
}
