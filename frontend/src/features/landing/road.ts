import { BufferGeometry, CatmullRomCurve3, Float32BufferAttribute, Vector3 } from 'three'

export const ROAD_WIDTH = 11
export const LANE_OFFSET = 2.6

const CONTROL_POINTS = 48
const UP = new Vector3(0, 1, 0)

function createCircuit() {
  const points = Array.from({ length: CONTROL_POINTS }, (_, i) => {
    const angle = (i / CONTROL_POINTS) * Math.PI * 2
    const radius = 170 + 26 * Math.sin(3 * angle) + 9 * Math.sin(5 * angle + 1)
    return new Vector3(Math.cos(angle) * radius, 0, Math.sin(angle) * radius)
  })
  const curve = new CatmullRomCurve3(points, true)
  curve.arcLengthDivisions = 1200
  return curve
}

const circuit = createCircuit()
export const ROAD_LENGTH = circuit.getLength()

/** A whole number of texture tiles, so surfaces stay seamless where the loop closes. */
const TEXTURE_REPEATS = Math.round(ROAD_LENGTH / ROAD_WIDTH)

const tangent = new Vector3()

/** Writes the road position at `distance` metres, shifted `lateral` metres right of centre. */
export function roadPointAt(distance: number, lateral: number, target: Vector3): Vector3 {
  const wrapped = ((distance % ROAD_LENGTH) + ROAD_LENGTH) % ROAD_LENGTH
  const u = wrapped / ROAD_LENGTH
  circuit.getPointAt(u, target)
  circuit.getTangentAt(u, tangent).cross(UP)
  return target.addScaledVector(tangent, lateral)
}

interface RibbonOptions {
  width: number
  offset?: number
  height: number
  dash?: number
}

/** Builds a flat strip that follows the road. A `dash` of 0 gives a solid strip. */
export function createRibbon({
  width,
  offset = 0,
  height,
  dash = 0,
}: RibbonOptions): BufferGeometry {
  const step = dash || 1.5
  // A multiple of three keeps the dash-gap-gap pattern seamless where the loop closes.
  const segments = Math.floor(ROAD_LENGTH / step / 3) * 3
  const positions: number[] = []
  const normals: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  const point = new Vector3()

  for (let i = 0; i <= segments; i += 1) {
    const distance = (i / segments) * ROAD_LENGTH
    for (const side of [-0.5, 0.5]) {
      roadPointAt(distance, offset + side * width, point)
      positions.push(point.x, height, point.z)
      normals.push(0, 1, 0)
      uvs.push(side + 0.5, (i / segments) * TEXTURE_REPEATS)
    }
    const isGap = dash > 0 && i % 3 !== 0
    if (i < segments && !isGap) {
      const a = i * 2
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
    }
  }

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  return geometry
}

const distanceSamples = Array.from({ length: 220 }, (_, i) =>
  roadPointAt((i / 220) * ROAD_LENGTH, 0, new Vector3()),
)

export function distanceToRoad(x: number, z: number): number {
  let nearest = Infinity
  for (const sample of distanceSamples) {
    nearest = Math.min(nearest, (sample.x - x) ** 2 + (sample.z - z) ** 2)
  }
  return Math.sqrt(nearest)
}
