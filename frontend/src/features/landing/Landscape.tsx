import { useMemo } from 'react'
import { type Matrix4, Object3D, Vector3 } from 'three'
import { createGroundTexture } from './groundTexture'
import { Instances } from './Instances'
import { createRibbon, ROAD_LENGTH, ROAD_WIDTH, roadPointAt } from './road'
import { createGrainTexture, laneWear } from './surfaceTextures'
import { createTerrain, GROUND_SIZE } from './terrain'
import { createPlants } from './treePlacement'
import { Trees } from './Trees'

const POST_SPACING = 18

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

export function Landscape() {
  const terrain = useMemo(() => createTerrain(), [])
  const plants = useMemo(() => createPlants(), [])
  const groundTexture = useMemo(() => createGroundTexture(plants), [plants])
  const posts = useMemo(() => createPostMatrices(), [])
  const textures = useMemo(() => {
    const turf = createGrainTexture({ seed: 31, color: '#808080', contrast: 0.9 })
    turf.repeat.set(GROUND_SIZE / 5, GROUND_SIZE / 5)
    return {
      turf,
      gravel: createGrainTexture({ seed: 37, color: '#a39a84', contrast: 0.18 }),
      asphalt: createGrainTexture({ seed: 43, color: '#3b3f43', contrast: 0.15, wear: laneWear }),
    }
  }, [])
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
        <meshLambertMaterial map={groundTexture} bumpMap={textures.turf} bumpScale={2} />
      </mesh>
      <mesh geometry={road.shoulder} receiveShadow>
        <meshLambertMaterial map={textures.gravel} />
      </mesh>
      <mesh geometry={road.asphalt} receiveShadow>
        <meshLambertMaterial map={textures.asphalt} />
      </mesh>
      {[road.edgeLeft, road.edgeRight].map((geometry) => (
        <mesh key={geometry.uuid} geometry={geometry} receiveShadow>
          <meshLambertMaterial color="#dcdcd6" />
        </mesh>
      ))}
      <mesh geometry={road.centre} receiveShadow>
        <meshLambertMaterial color="#e3a81c" />
      </mesh>
      <Trees plants={plants} />
      <Instances matrices={posts}>
        <boxGeometry args={[0.12, 1, 0.12]} />
        <meshLambertMaterial color="#f1f1ec" />
      </Instances>
    </>
  )
}
