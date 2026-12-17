import {
  applied,
  box,
  cylinder,
  type FinishedGeometry,
  loft,
  type Pair,
  PartSet,
  type Ring,
  roundedBox,
  roundedPolygon,
  sheet,
  type Triple,
} from './truckGeometry'

export const TRAILER_AXLES = [-11.75, -13.05]

const HALF_WIDTH = 1.3
const FLOOR = 1.2
const ROOF = 4.1
const FRONT = 0.95
const REAR = -15.15
const LENGTH = FRONT - REAR
const MIDDLE = (FRONT + REAR) / 2
const WALL_CENTRE = (ROOF + FLOOR) / 2
const SIDE_POSTS = 26
const TAPE_PITCH = 0.54

const WHITE = '#e9ebe9'
const POST = '#d3d7d5'
const GREEN = '#00674f'
const ALUMINIUM = '#c3c8cb'
const BLACK = '#141617'
const RED_LAMP = '#c3110f'
const AMBER = '#ff9d1a'
const TAPE_RED = '#b3140f'
const TAPE_WHITE = '#f4f5f3'

const SIDES = [-1, 1] as const
type Side = (typeof SIDES)[number]

function addBody(parts: PartSet) {
  const ring = (z: number): Ring => ({
    at: z,
    a0: -HALF_WIDTH + 0.01,
    a1: HALF_WIDTH - 0.01,
    b0: FLOOR,
    b1: ROOF,
    radius: 0.035,
  })
  parts.add('panel', WHITE, loft([ring(REAR), ring(FRONT)], 'z'))
  parts.add(
    'panel',
    POST,
    ...[-0.8, -0.4, 0, 0.4, 0.8].map((x) => box([0.03, 2.6, 0.012], [x, 2.7, FRONT + 0.004])),
  )
  parts.add('matte', BLACK, roundedBox([0.5, 0.2, 0.05], [0, 1.85, FRONT + 0.02], 0.02))
  parts.add(
    'metal',
    ALUMINIUM,
    box([HALF_WIDTH * 2 - 0.06, 0.1, 0.05], [0, ROOF - 0.05, FRONT]),
    box([HALF_WIDTH * 2 - 0.06, 0.14, 0.07], [0, ROOF - 0.07, REAR + 0.02]),
    box([HALF_WIDTH * 2 - 0.06, 0.2, 0.07], [0, FLOOR + 0.1, REAR + 0.02]),
  )
}

/** Stripes that lean forward, as [start, end] distances along the wall. */
function slantedStripe(start: number, end: number): Pair[] {
  const lean = 1.4
  return [
    [start, 1.42],
    [end, 1.42],
    [end - lean, 3.98],
    [start - lean, 3.98],
  ]
}

function addSide(parts: PartSet, side: Side) {
  const onWall = (z: number, y: number): Triple => [side * (HALF_WIDTH - 0.007), y, z]
  parts.add(
    'panel',
    GREEN,
    ...[slantedStripe(-12.4, -9.1), slantedStripe(-8.8, -8.35), slantedStripe(-8.05, -7.9)].map(
      (stripe) => applied(roundedPolygon(stripe, 0.01), onWall),
    ),
  )
  parts.add(
    'metal',
    ALUMINIUM,
    box([0.05, 0.1, LENGTH + 0.02], [side * (HALF_WIDTH - 0.018), ROOF - 0.05, MIDDLE]),
    box([0.05, 0.2, LENGTH + 0.02], [side * (HALF_WIDTH - 0.014), FLOOR + 0.1, MIDDLE]),
    roundedBox(
      [0.09, ROOF - FLOOR, 0.09],
      [side * (HALF_WIDTH - 0.035), WALL_CENTRE, FRONT - 0.03],
      0.035,
    ),
    box([0.09, ROOF - FLOOR, 0.07], [side * (HALF_WIDTH - 0.04), WALL_CENTRE, REAR + 0.02]),
  )
  for (let i = 1; i < SIDE_POSTS; i += 1) {
    const z = FRONT - (i / SIDE_POSTS) * LENGTH
    parts.add('panel', POST, box([0.01, 2.6, 0.026], [side * (HALF_WIDTH - 0.012), 2.7, z]))
  }
  for (let z = FRONT - 0.4; z > REAR + 0.5; z -= TAPE_PITCH) {
    const x = side * (HALF_WIDTH + 0.013)
    parts.add('panel', TAPE_RED, box([0.004, 0.05, 0.32], [x, FLOOR + 0.1, z]))
    parts.add('panel', TAPE_WHITE, box([0.004, 0.05, 0.2], [x, FLOOR + 0.1, z - 0.26]))
  }
  const markers: [number, string][] = [
    [FRONT - 0.15, AMBER],
    [MIDDLE, AMBER],
    [REAR + 0.15, RED_LAMP],
  ]
  for (const [z, color] of markers) {
    parts.add(
      'lamp',
      color,
      roundedBox([0.03, 0.045, 0.11], [side * (HALF_WIDTH + 0.012), FLOOR + 0.17, z], 0.012),
      roundedBox([0.03, 0.04, 0.09], [side * (HALF_WIDTH + 0.01), ROOF - 0.05, z], 0.012),
    )
  }
  const skirt = sheet(
    (u, v) => {
      const tuck = 0.32 * (1 - Math.min(1, u * 5)) ** 2
      const bottom = 0.36 + 0.28 * (1 - Math.min(1, u * 7)) ** 2
      return [
        side * (HALF_WIDTH - 0.06 - tuck - v * 0.03),
        FLOOR - v * (FLOOR - bottom),
        -3.4 - u * 7.2,
      ]
    },
    36,
    3,
  )
  parts.add('matte', '#c9cbc7', skirt)
  parts.add(
    'matte',
    '#25282a',
    ...[-5.2, -7, -8.8].map((z) => box([0.006, 0.78, 0.012], [side * (HALF_WIDTH - 0.07), 0.8, z])),
  )
}

function addRear(parts: PartSet) {
  const z = REAR - 0.006
  const top = ROOF - 0.16
  const bottom = FLOOR + 0.22
  const centre = (top + bottom) / 2
  parts.add('matte', BLACK, box([0.018, top - bottom, 0.02], [0, centre, z]))
  for (const side of SIDES) {
    for (const x of [0.28, 0.86]) {
      parts.add(
        'metal',
        ALUMINIUM,
        cylinder({
          radius: 0.018,
          length: top - bottom,
          axis: 'y',
          position: [side * x, centre, z - 0.04],
          segments: 10,
        }),
        ...[1.8, 2.7, 3.6].map((y) => box([0.09, 0.05, 0.05], [side * x, y, z - 0.025])),
        box([0.3, 0.04, 0.025], [side * (x + 0.12), 2.05, z - 0.06]),
      )
    }
    parts.add(
      'metal',
      ALUMINIUM,
      ...[1.6, 2.3, 3, 3.7].map((y) => box([0.14, 0.08, 0.03], [side * 1.2, y, z - 0.015])),
      box([0.07, 0.62, 0.07], [side * 0.6, 0.88, REAR + 0.1]),
    )
    parts.add(
      'lamp',
      RED_LAMP,
      ...[0.82, 0.98, 1.14].map((x) =>
        cylinder({
          radius: 0.052,
          length: 0.03,
          axis: 'z',
          position: [side * x, FLOOR + 0.1, REAR - 0.03],
        }),
      ),
    )
    parts.add('matte', BLACK, box([0.62, 0.72, 0.02], [side * 0.97, 0.56, -13.95]))
  }
  parts.add(
    'lamp',
    RED_LAMP,
    ...[-0.16, 0, 0.16].map((x) =>
      roundedBox([0.09, 0.04, 0.03], [x, ROOF - 0.07, REAR - 0.025], 0.012),
    ),
  )
  parts.add('metal', ALUMINIUM, box([2.4, 0.11, 0.1], [0, 0.56, REAR + 0.08]))
  for (let i = -4; i <= 4; i += 1) {
    parts.add(
      'panel',
      i % 2 ? TAPE_WHITE : TAPE_RED,
      box([0.26, 0.05, 0.004], [i * 0.26, 0.56, REAR + 0.028]),
    )
  }
}

function addUndercarriage(parts: PartSet) {
  parts.add(
    'matte',
    BLACK,
    ...SIDES.flatMap((side) => [
      box([0.1, 0.2, 5], [side * 0.5, 1.04, -12.6]),
      box([0.12, 0.85, 0.12], [side * 0.8, 0.75, -2.5]),
      box([0.28, 0.04, 0.28], [side * 0.8, 0.3, -2.5]),
    ]),
    box([1.6, 0.08, 0.08], [0, 0.75, -2.5]),
    box([2.3, 0.05, LENGTH - 0.3], [0, FLOOR - 0.03, MIDDLE]),
    ...TRAILER_AXLES.map((z) =>
      cylinder({ radius: 0.07, length: 2, axis: 'x', position: [0, 0.51, z] }),
    ),
    ...Array.from({ length: 20 }, (_, i) =>
      box([2.4, 0.1, 0.05], [0, 1.12, FRONT - 1.2 - i * 0.7]),
    ),
  )
}

/** A 16 m dry van in metres: z runs forward from the kingpin. */
export function createTrailer(): FinishedGeometry[] {
  const parts = new PartSet()
  addBody(parts)
  for (const side of SIDES) addSide(parts, side)
  addRear(parts)
  addUndercarriage(parts)
  return parts.build()
}
