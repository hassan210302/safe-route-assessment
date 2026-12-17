import { Color, MathUtils, type Matrix4, Object3D, Vector3 } from 'three'
import { distanceToRoad, ROAD_LENGTH, roadPointAt } from './road'
import { terrainHeight } from './terrain'

const SPREAD = 560
const NEAR_ROAD = 47
const ROAD_CLEARANCE = 19
const GRASS_COUNT = 2000

export type Species = 'spruce' | 'fir' | 'pine' | 'broadleaf' | 'shrub'

export interface Plant {
  species: Species
  /** Close enough to the road for the camera to resolve individual boughs. */
  near: boolean
  x: number
  z: number
  scale: number
  matrix: Matrix4
  color: Color
}

interface Planting {
  count: number
  spacing: number
  clearance: number
  scale: [number, number]
  pick: (grove: number) => Species
}

const random = MathUtils.seededRandom
const between = (min: number, max: number) => min + random() * (max - min)

/** Smooth 0-1 field; high values are groves, low values are clearings. */
function groveDensity(x: number, z: number): number {
  const broad = Math.sin(x * 0.047 + 1.3) * Math.cos(z * 0.041 - 0.6)
  const fine = Math.sin(x * 0.11 - z * 0.083) * Math.cos(z * 0.127 + x * 0.052 + 2)
  return MathUtils.clamp(0.5 + broad * 0.38 + fine * 0.34, 0, 1)
}

const TREES: Planting = {
  count: 740,
  spacing: 4.2,
  clearance: ROAD_CLEARANCE + 3.5,
  scale: [0.62, 1.3],
  pick: (grove) => {
    const roll = random()
    if (roll < 0.12 + (1 - grove) * 0.14) return 'broadleaf'
    if (roll < 0.52) return 'spruce'
    return roll < 0.8 ? 'fir' : 'pine'
  },
}

const SHRUBS: Planting = {
  count: 300,
  spacing: 1.6,
  clearance: ROAD_CLEARANCE - 3,
  scale: [0.5, 1.35],
  pick: () => 'shrub',
}

function plant({ count, spacing, clearance, scale: range, pick }: Planting, plants: Plant[]) {
  const dummy = new Object3D()
  const target = plants.length + count
  while (plants.length < target) {
    const x = (random() - 0.5) * SPREAD
    const z = (random() - 0.5) * SPREAD
    const grove = groveDensity(x, z)
    if (random() > 0.03 + grove ** 3) continue
    const roadDistance = distanceToRoad(x, z)
    if (roadDistance < clearance) continue
    if (plants.some((other) => Math.hypot(other.x - x, other.z - z) < spacing)) continue

    const scale = MathUtils.lerp(range[0], range[1], random() * 0.65 + grove * 0.35)
    dummy.position.set(x, terrainHeight(x, z, roadDistance) - 0.1, z)
    dummy.rotation.set(between(-0.045, 0.045), random() * Math.PI * 2, between(-0.045, 0.045))
    dummy.scale.set(scale, scale * between(0.88, 1.18), scale)
    dummy.updateMatrix()
    const brightness = between(0.8, 1.2)
    const warmth = between(-0.1, 0.14)
    plants.push({
      species: pick(grove),
      near: roadDistance < NEAR_ROAD,
      x,
      z,
      scale,
      matrix: dummy.matrix.clone(),
      color: new Color(brightness * (1 + warmth), brightness, brightness * (1 - warmth)),
    })
  }
}

export function createPlants(): Plant[] {
  random(11)
  const plants: Plant[] = []
  plant(TREES, plants)
  plant(SHRUBS, plants)
  return plants
}

export function createGrassMatrices(): Matrix4[] {
  random(23)
  const dummy = new Object3D()
  const point = new Vector3()
  return Array.from({ length: GRASS_COUNT }, () => {
    const side = random() < 0.5 ? -1 : 1
    roadPointAt(random() * ROAD_LENGTH, side * (8 + 24 * random() ** 1.5), point)
    const scale = between(0.6, 1.3)
    dummy.position.set(
      point.x,
      terrainHeight(point.x, point.z, distanceToRoad(point.x, point.z)),
      point.z,
    )
    dummy.rotation.y = random() * Math.PI * 2
    dummy.scale.setScalar(scale)
    dummy.updateMatrix()
    return dummy.matrix.clone()
  })
}
