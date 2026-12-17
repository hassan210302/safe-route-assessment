import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  IcosahedronGeometry,
  MathUtils,
  Vector3,
} from 'three'

const GOLDEN_ANGLE = 2.39996
/** Tilts leaf normals up so the shaded side of a crown still catches some light. */
const SKY_BIAS = new Vector3(0, 0.7, 0)
const BARK_LOW = new Color('#4a3627')
const BARK_HIGH = new Color('#6e5138')

const random = MathUtils.seededRandom
const between = (min: number, max: number) => min + random() * (max - min)

class MeshBuilder {
  private readonly positions: number[] = []
  private readonly normals: number[] = []
  private readonly colors: number[] = []
  private readonly indices: number[] = []

  get vertexCount(): number {
    return this.positions.length / 3
  }

  vertex(position: Vector3, normal: Vector3, color: Color): number {
    this.positions.push(position.x, position.y, position.z)
    this.normals.push(normal.x, normal.y, normal.z)
    this.colors.push(color.r, color.g, color.b)
    return this.vertexCount - 1
  }

  triangle(a: number, b: number, c: number) {
    this.indices.push(a, b, c)
  }

  build(): BufferGeometry {
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute(this.positions, 3))
    geometry.setAttribute('normal', new Float32BufferAttribute(this.normals, 3))
    geometry.setAttribute('color', new Float32BufferAttribute(this.colors, 3))
    geometry.setIndex(this.indices)
    return geometry
  }
}

function addTube(
  mesh: MeshBuilder,
  from: Vector3,
  to: Vector3,
  radii: [number, number],
  sides: number,
  [low, high]: [Color, Color] = [BARK_LOW, BARK_HIGH],
) {
  const normal = new Vector3()
  for (let i = 0; i <= sides; i += 1) {
    const angle = (i / sides) * Math.PI * 2
    normal.set(Math.cos(angle), 0, Math.sin(angle))
    const bottom = mesh.vertex(from.clone().addScaledVector(normal, radii[0]), normal, low)
    const top = mesh.vertex(to.clone().addScaledVector(normal, radii[1]), normal, high)
    if (i === sides) continue
    mesh.triangle(bottom, top, bottom + 2)
    mesh.triangle(bottom + 2, top, top + 2)
  }
}

interface BoughOptions {
  base: Vector3
  angle: number
  length: number
  width: number
  rise: number
  droop: number
  inner: Color
  tip: Color
  /** Half-width along the bough, as [distance, width] pairs. Alternating widths read as twigs. */
  outline: readonly (readonly [number, number])[]
}

function addBough(mesh: MeshBuilder, options: BoughOptions) {
  const { base, angle, length, width, rise, droop, inner, tip, outline } = options
  const out = new Vector3(Math.cos(angle), 0, Math.sin(angle))
  const side = new Vector3(-out.z, 0, out.x)
  const color = new Color()
  const point = (along: number, lateral: number, sag: number) =>
    base
      .clone()
      .addScaledVector(out, along * length)
      .addScaledVector(side, lateral)
      .setY(base.y + length * (rise * along - droop * along * along) - sag)
  const shadeAt = (along: number) => color.lerpColors(inner, tip, along ** 1.3)
  const normalAt = (lateral: number) =>
    new Vector3(0, 0.75, 0).addScaledVector(out, 0.65).addScaledVector(side, lateral).normalize()

  const root = mesh.vertex(point(0, 0, 0), normalAt(0), shadeAt(0))
  let row = root
  for (const [along, spread] of outline) {
    const half = spread * width * between(0.8, 1.2)
    const reach = Math.min(1, along * between(0.94, 1.06))
    const sag = half * 0.6
    const previous = row
    row = mesh.vertex(point(reach, -half, sag), normalAt(-0.55), shadeAt(reach))
    mesh.vertex(point(along, 0, 0), normalAt(0), shadeAt(along * 0.75))
    mesh.vertex(point(reach, half, sag), normalAt(0.55), shadeAt(reach))
    if (previous === root) {
      mesh.triangle(root, row + 1, row)
      mesh.triangle(root, row + 2, row + 1)
      continue
    }
    for (const i of [0, 1]) {
      mesh.triangle(previous + i, previous + i + 1, row + i)
      mesh.triangle(previous + i + 1, row + i + 1, row + i)
    }
  }
  const end = mesh.vertex(point(1.08, 0, 0), normalAt(0), shadeAt(1))
  mesh.triangle(row, row + 1, end)
  mesh.triangle(row + 1, row + 2, end)
}

const DETAILED_OUTLINE = [
  [0.4, 1],
  [0.5, 0.62],
  [0.74, 0.92],
  [0.82, 0.45],
] as const
const SIMPLE_OUTLINE = [[0.6, 1]] as const

interface ConiferOptions {
  seed: number
  detailed: boolean
  height: number
  radius: number
  crownBase: number
  /** Below 1 gives a full crown, above 1 a narrow spire. */
  taper: number
  droop: number
  /** Share of boughs left out, for a ragged open crown. */
  gaps: number
  /** Radius of the shaded inner crown, relative to the bough reach. */
  core: number
}

export function createConifer(options: ConiferOptions): BufferGeometry {
  const { seed, detailed, height, radius, crownBase, taper, droop, gaps, core } = options
  random(seed)
  const mesh = new MeshBuilder()
  const inner = new Color('#22392a')
  const coreLow = new Color('#1f3526')
  const coreHigh = new Color('#35502f')
  const lowTip = new Color('#3c5a34')
  const highTip = new Color('#64803f')
  const tip = new Color()
  const tierCount = detailed ? 12 : 8
  const bend = new Vector3(between(-0.3, 0.3), 0, between(-0.3, 0.3))

  addTube(
    mesh,
    new Vector3(0, -0.8, 0),
    bend.clone().setY(height * 0.96),
    [height * 0.024, 0.03],
    detailed ? 7 : 4,
  )

  addTube(
    mesh,
    new Vector3(0, crownBase - 0.15, 0),
    bend.clone().setY(height * 0.97),
    [radius * core, 0.02],
    detailed ? 8 : 5,
    [coreLow, coreHigh],
  )

  for (let tier = 0; tier < tierCount; tier += 1) {
    const level = 1 - (1 - tier / tierCount) ** 1.3
    const boughs = Math.round(MathUtils.lerp(detailed ? 8 : 6, detailed ? 5 : 3, level))
    const reach = radius * ((1 - level) ** taper + 0.05) * between(0.86, 1.12)
    for (let i = 0; i < boughs; i += 1) {
      if (random() < gaps) continue
      const y =
        MathUtils.lerp(crownBase, height * 0.95, level) + between(-0.22, 0.22) * (1 - level * 0.6)
      const length = reach * between(0.72, 1.16)
      addBough(mesh, {
        base: bend
          .clone()
          .multiplyScalar(y / height)
          .setY(y),
        angle: (i / boughs) * Math.PI * 2 + tier * GOLDEN_ANGLE + between(-0.25, 0.25),
        length,
        width: Math.min(length * MathUtils.lerp(0.4, 0.55, level), 0.8),
        rise: MathUtils.lerp(0.05, 0.15, level),
        droop: droop * between(0.75, 1.25),
        inner,
        tip: tip.lerpColors(lowTip, highTip, level * 0.7 + random() * 0.3),
        outline: detailed ? DETAILED_OUTLINE : SIMPLE_OUTLINE,
      })
    }
  }

  addBough(mesh, {
    base: bend.clone().setY(height * 0.9),
    angle: 0,
    length: 0.1,
    width: 0.08,
    rise: height,
    droop: 0,
    inner,
    tip: highTip,
    outline: SIMPLE_OUTLINE,
  })
  return mesh.build()
}

interface BroadleafOptions {
  seed: number
  height: number
  /** Leafless trunk height. Zero makes a shrub that sits on the ground. */
  trunk: number
  radius: number
  clumps: number
  leavesPerClump: number
  leafSize: number
}

export function createGrassTuft(): BufferGeometry {
  random(61)
  const mesh = new MeshBuilder()
  const root = new Color('#6f7f48')
  const tip = new Color('#a0a565')
  const up = new Vector3(0, 1, 0)
  for (let blade = 0; blade < 6; blade += 1) {
    const angle = blade * GOLDEN_ANGLE
    const out = new Vector3(Math.cos(angle), 0, Math.sin(angle))
    const side = new Vector3(-out.z, 0, out.x).multiplyScalar(0.045)
    const base = out.clone().multiplyScalar(between(0.02, 0.16)).setY(-0.05)
    const end = out.clone().multiplyScalar(between(0.2, 0.42)).setY(between(0.28, 0.55))
    const left = mesh.vertex(base.clone().sub(side), up, root)
    const top = mesh.vertex(end, up, tip)
    const right = mesh.vertex(base.clone().add(side), up, root)
    // Both windings share the upward normal, so a blade is lit the same from either side.
    mesh.triangle(left, top, right)
    mesh.triangle(right, top, left)
  }
  return mesh.build()
}

export function createBroadleaf(options: BroadleafOptions): BufferGeometry {
  const { seed, height, trunk, radius, clumps, leavesPerClump, leafSize } = options
  random(seed)
  const mesh = new MeshBuilder()
  const core = new Color('#344b2a')
  const low = new Color('#456238')
  const high = new Color('#72894a')
  const color = new Color()
  const crownHeight = height - trunk
  const crownCentre = new Vector3(0, trunk + crownHeight * 0.45, 0)

  if (trunk > 0) {
    addTube(mesh, new Vector3(0, -0.8, 0), crownCentre, [height * 0.034, height * 0.018], 6)
  }

  const blob = new IcosahedronGeometry(1, 0).getAttribute('position')
  for (let clump = 0; clump < clumps; clump += 1) {
    const level = (clump + 0.5) / clumps
    const angle = clump * GOLDEN_ANGLE
    const offset = radius * 0.62 * Math.sin(Math.PI * (0.2 + level * 0.75))
    const centre = new Vector3(
      Math.cos(angle) * offset,
      trunk + crownHeight * (0.2 + level * 0.58),
      Math.sin(angle) * offset,
    )
    const size = radius * between(0.48, 0.66)
    if (trunk > 0) {
      addTube(mesh, new Vector3(0, trunk * 0.85, 0), centre, [height * 0.014, height * 0.006], 3)
    }

    for (let i = 0; i < blob.count; i += 3) {
      const first = mesh.vertexCount
      for (const corner of [0, 1, 2]) {
        const direction = new Vector3().fromBufferAttribute(blob, i + corner)
        mesh.vertex(
          centre.clone().addScaledVector(direction, size * 0.84),
          direction.clone().add(SKY_BIAS).normalize(),
          core,
        )
      }
      mesh.triangle(first, first + 1, first + 2)
    }

    for (let leaf = 0; leaf < leavesPerClump; leaf += 1) {
      const up = 1 - (2 * (leaf + 0.5)) / leavesPerClump
      const ring = Math.sqrt(1 - up * up)
      const turn = leaf * GOLDEN_ANGLE
      const direction = new Vector3(Math.cos(turn) * ring, up, Math.sin(turn) * ring)
      const position = centre.clone().addScaledVector(direction, size * between(0.8, 1.1))
      const normal = position
        .clone()
        .sub(crownCentre)
        .normalize()
        .add(direction)
        .add(SKY_BIAS)
        .normalize()
      const facing = direction
        .clone()
        .add(new Vector3(between(-0.7, 0.7), between(-0.2, 0.9), between(-0.7, 0.7)))
        .normalize()
      const along = new Vector3(between(-1, 1), between(-1, 1), between(-1, 1))
        .cross(facing)
        .normalize()
      const across = facing.clone().cross(along)
      const half = leafSize * between(0.7, 1.25)
      const sunlit = MathUtils.clamp(
        (position.y - trunk) / crownHeight + direction.y * 0.25 + between(-0.15, 0.15),
        0,
        1,
      )
      color.lerpColors(low, high, sunlit)
      const corner = (x: number, y: number) =>
        mesh.vertex(
          position
            .clone()
            .addScaledVector(along, x * half)
            .addScaledVector(across, y * half),
          normal,
          color,
        )
      const a = corner(-1, 0)
      const b = corner(-0.1, -0.62)
      const c = corner(1, 0)
      const d = corner(0.1, 0.62)
      mesh.triangle(a, b, c)
      mesh.triangle(a, c, d)
    }
  }
  return mesh.build()
}
