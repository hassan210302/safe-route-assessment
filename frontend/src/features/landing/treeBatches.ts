import { type BufferGeometry, DoubleSide, FrontSide } from 'three'
import { createBroadleaf, createConifer, createGrassTuft } from './treeGeometry'
import { createGrassMatrices, type Plant, type Species } from './treePlacement'

const SPRUCE = {
  height: 10.5,
  radius: 2.1,
  crownBase: 1.1,
  taper: 0.85,
  droop: 0.85,
  gaps: 0.03,
  core: 0.4,
}
const FIR = {
  height: 8.8,
  radius: 2.3,
  crownBase: 0.8,
  taper: 0.75,
  droop: 0.7,
  gaps: 0.05,
  core: 0.4,
}
const PINE = {
  height: 11.5,
  radius: 1.9,
  crownBase: 3,
  taper: 0.6,
  droop: 0.5,
  gaps: 0.16,
  core: 0.26,
}
const BROADLEAF = { seed: 41, height: 6.8, trunk: 1.7, radius: 2.5 }
const SHRUB = { seed: 51, height: 1.3, trunk: 0, radius: 0.95 }

type GeometryFactory = () => BufferGeometry

const NEAR_GEOMETRY: Record<Species, GeometryFactory> = {
  spruce: () => createConifer({ ...SPRUCE, seed: 3, detailed: true }),
  fir: () => createConifer({ ...FIR, seed: 17, detailed: true }),
  pine: () => createConifer({ ...PINE, seed: 29, detailed: true }),
  broadleaf: () => createBroadleaf({ ...BROADLEAF, clumps: 8, leavesPerClump: 66, leafSize: 0.36 }),
  shrub: () => createBroadleaf({ ...SHRUB, clumps: 4, leavesPerClump: 38, leafSize: 0.19 }),
}

const FAR_GEOMETRY: Record<Species, GeometryFactory> = {
  spruce: () => createConifer({ ...SPRUCE, seed: 3, detailed: false }),
  fir: () => createConifer({ ...FIR, seed: 17, detailed: false }),
  pine: () => createConifer({ ...PINE, seed: 29, detailed: false }),
  broadleaf: () => createBroadleaf({ ...BROADLEAF, clumps: 6, leavesPerClump: 26, leafSize: 0.55 }),
  shrub: () => createBroadleaf({ ...SHRUB, clumps: 2, leavesPerClump: 8, leafSize: 0.36 }),
}

export function createTreeBatches(plants: Plant[]) {
  return [true, false].flatMap((near) =>
    Object.entries(near ? NEAR_GEOMETRY : FAR_GEOMETRY).map(([species, createGeometry]) => {
      const members = plants.filter((plant) => plant.near === near && plant.species === species)
      return {
        side: DoubleSide,
        key: `${species}-${near ? 'near' : 'far'}`,
        geometry: createGeometry(),
        matrices: members.map((plant) => plant.matrix),
        colors: members.map((plant) => plant.color),
      }
    }),
  )
}

export function createGrassBatch() {
  return {
    key: 'grass',
    side: FrontSide,
    geometry: createGrassTuft(),
    matrices: createGrassMatrices(),
  }
}
