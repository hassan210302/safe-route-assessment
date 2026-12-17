import {
  BoxGeometry,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  LatheGeometry,
  MathUtils,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
} from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

export type Triple = [number, number, number]
export type Pair = [number, number]
export type Finish = 'paint' | 'panel' | 'chrome' | 'metal' | 'glass' | 'matte' | 'lamp'

export interface FinishedGeometry {
  finish: Finish
  geometry: BufferGeometry
}

/** Collects many small shapes and merges them into one vertex-coloured mesh per finish. */
export class PartSet {
  private readonly parts = new Map<Finish, BufferGeometry[]>()

  add(finish: Finish, color: string, ...geometries: BufferGeometry[]): this {
    const { r, g, b } = new Color(color)
    const bucket = this.parts.get(finish) ?? []
    for (const source of geometries) {
      const geometry = source.index ? source.toNonIndexed() : source
      geometry.deleteAttribute('uv')
      const colors = new Float32Array(geometry.getAttribute('position').count * 3)
      for (let i = 0; i < colors.length; i += 3) colors.set([r, g, b], i)
      geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
      bucket.push(geometry)
    }
    this.parts.set(finish, bucket)
    return this
  }

  build(): FinishedGeometry[] {
    return [...this.parts].map(([finish, geometries]) => ({
      finish,
      geometry: mergeGeometries(geometries),
    }))
  }
}

export const box = (size: Triple, position: Triple): BufferGeometry =>
  new BoxGeometry(...size).translate(...position)

export const roundedBox = (size: Triple, position: Triple, radius: number): BufferGeometry =>
  new RoundedBoxGeometry(...size, 3, radius).translate(...position)

/** A sphere squashed by `scale`, for domes, lenses and tank ends. */
export const dome = (radius: number, position: Triple, scale: Triple = [1, 1, 1]): BufferGeometry =>
  new SphereGeometry(radius, 24, 12).scale(...scale).translate(...position)

interface CylinderOptions {
  radius: number
  endRadius?: number
  length: number
  axis: 'x' | 'y' | 'z'
  position: Triple
  segments?: number
}

export function cylinder(options: CylinderOptions): BufferGeometry {
  const { radius, endRadius = radius, length, axis, position, segments = 20 } = options
  const geometry = new CylinderGeometry(endRadius, radius, length, segments)
  if (axis === 'x') geometry.rotateZ(-Math.PI / 2)
  if (axis === 'z') geometry.rotateX(Math.PI / 2)
  return geometry.translate(...position)
}

/** Revolves [radius, offset] points around the x axis, the way a wheel turns. */
export const turned = (profile: Pair[], segments = 48): BufferGeometry =>
  new LatheGeometry(
    profile.map(([radius, offset]) => new Vector2(radius, offset)),
    segments,
  ).rotateZ(-Math.PI / 2)

export const pipe = (points: Triple[], radius: number, segments = 24): BufferGeometry =>
  new TubeGeometry(
    new CatmullRomCurve3(points.map((point) => new Vector3(...point))),
    segments,
    radius,
    10,
  )

/** A polygon whose corners are cut back by `radius` and curved. */
export function roundedPolygon(points: Pair[], radius: number): Shape {
  const shape = new Shape()
  const corners = points.map(([x, y]) => new Vector2(x, y))
  corners.forEach((corner, i) => {
    const before = corners[(i + corners.length - 1) % corners.length] ?? corner
    const after = corners[(i + 1) % corners.length] ?? corner
    const enter = before.clone().sub(corner).setLength(radius).add(corner)
    const leave = after.clone().sub(corner).setLength(radius).add(corner)
    if (i === 0) shape.moveTo(enter.x, enter.y)
    else shape.lineTo(enter.x, enter.y)
    shape.quadraticCurveTo(corner.x, corner.y, leave.x, leave.y)
  })
  shape.closePath()
  return shape
}

export const rectangle = (a0: number, a1: number, b0: number, b1: number): Pair[] => [
  [a0, b0],
  [a1, b0],
  [a1, b1],
  [a0, b1],
]

/** Moves every corner of a convex outline towards its centre. */
export function shrink(points: Pair[], amount: number): Pair[] {
  const centreX = points.reduce((sum, [x]) => sum + x, 0) / points.length
  const centreY = points.reduce((sum, [, y]) => sum + y, 0) / points.length
  return points.map(([x, y]) => [
    x - Math.sign(x - centreX) * amount,
    y - Math.sign(y - centreY) * amount,
  ])
}

/** Outline of `points` as a thin band, for door seams and window trim. */
export function band(points: Pair[], radius: number, thickness: number): Shape {
  const shape = roundedPolygon(points, radius)
  shape.holes.push(roundedPolygon(shrink(points, thickness), Math.max(0.005, radius - thickness)))
  return shape
}

/** Lays a flat shape onto a body surface. */
export function applied(shape: Shape, place: (a: number, b: number) => Triple): BufferGeometry {
  const geometry = new ShapeGeometry(shape, 6)
  const position = geometry.getAttribute('position')
  for (let i = 0; i < position.count; i += 1) {
    position.setXYZ(i, ...place(position.getX(i), position.getY(i)))
  }
  geometry.computeVertexNormals()
  return geometry
}

function indexedGeometry(positions: number[], indices: number[]): BufferGeometry {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

/** A curved sheet sampled from `place(u, v)`, with u and v from 0 to 1. */
export function sheet(
  place: (u: number, v: number) => Triple,
  columns: number,
  rows: number,
): BufferGeometry {
  const positions: number[] = []
  const indices: number[] = []
  for (let row = 0; row <= rows; row += 1) {
    for (let column = 0; column <= columns; column += 1) {
      positions.push(...place(column / columns, row / rows))
      if (row === rows || column === columns) continue
      const a = row * (columns + 1) + column
      const b = a + columns + 1
      indices.push(a, a + 1, b, a + 1, b + 1, b)
    }
  }
  return indexedGeometry(positions, indices)
}

/** A rounded rectangle at `at` along the loft axis, spanning a0-a1 by b0-b1. */
export interface Ring {
  at: number
  a0: number
  a1: number
  b0: number
  b1: number
  radius: number
}

/** Extra rings that roll the top of a loft over, so it has no sharp edge. */
export function rolledTop(ring: Ring, radius: number): Ring[] {
  return [0.25, 0.5, 0.75, 1].map((step) => {
    const angle = (step * Math.PI) / 2
    const inset = radius * (1 - Math.cos(angle))
    return {
      at: ring.at + radius * Math.sin(angle),
      a0: ring.a0 + inset,
      a1: ring.a1 - inset,
      b0: ring.b0 + inset,
      b1: ring.b1 - inset,
      radius: Math.max(0.01, ring.radius - inset * 0.5),
    }
  })
}

const CORNER_STEPS = 6

function ringPoints({ a0, a1, b0, b1, radius }: Ring): Pair[] {
  const corners: Triple[] = [
    [a1 - radius, b1 - radius, 0],
    [a0 + radius, b1 - radius, 1],
    [a0 + radius, b0 + radius, 2],
    [a1 - radius, b0 + radius, 3],
  ]
  return corners.flatMap(([a, b, quarter]) =>
    Array.from({ length: CORNER_STEPS + 1 }, (_, i): Pair => {
      const angle = (quarter + i / CORNER_STEPS) * (Math.PI / 2)
      return [a + radius * Math.cos(angle), b + radius * Math.sin(angle)]
    }),
  )
}

/**
 * Skins a closed body through `rings`. Along 'y' a ring spans x by z, for cabs;
 * along 'z' it spans x by y, for hoods.
 */
export function loft(rings: Ring[], axis: 'y' | 'z'): BufferGeometry {
  const around = (CORNER_STEPS + 1) * 4
  const positions = rings.flatMap((ring) =>
    ringPoints(ring).flatMap(([a, b]) => (axis === 'y' ? [a, ring.at, b] : [a, b, ring.at])),
  )
  const indices: number[] = []
  const triangle = (a: number, b: number, c: number) =>
    axis === 'y' ? indices.push(a, c, b) : indices.push(a, b, c)
  for (let row = 0; row < rings.length - 1; row += 1) {
    const start = row * around
    for (let i = 0; i < around; i += 1) {
      const next = (i + 1) % around
      triangle(start + i, start + next, start + around + i)
      triangle(start + next, start + around + next, start + around + i)
    }
  }
  for (const isEnd of [false, true]) {
    const ring = rings[isEnd ? rings.length - 1 : 0]
    if (!ring) continue
    const start = positions.length / 3
    for (const [a, b] of ringPoints(ring)) {
      if (axis === 'y') positions.push(a, ring.at, b)
      else positions.push(a, b, ring.at)
    }
    for (let i = 1; i < around - 1; i += 1) {
      if (isEnd) triangle(start, start + i, start + i + 1)
      else triangle(start, start + i + 1, start + i)
    }
  }
  return indexedGeometry(positions, indices)
}

/** Piecewise-linear lookup through [input, output] stops in ascending order. */
export function interpolate(stops: Pair[], at: number): number {
  let previous: Pair | undefined
  for (const stop of stops) {
    if (at <= stop[0]) {
      return previous
        ? MathUtils.mapLinear(at, previous[0], stop[0], previous[1], stop[1])
        : stop[1]
    }
    previous = stop
  }
  return previous?.[1] ?? 0
}
