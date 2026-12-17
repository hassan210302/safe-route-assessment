import { CatmullRomCurve3, ExtrudeGeometry, Vector3 } from 'three'
import {
  applied,
  band,
  box,
  cylinder,
  dome,
  type FinishedGeometry,
  interpolate,
  loft,
  type Pair,
  PartSet,
  pipe,
  rectangle,
  type Ring,
  rolledTop,
  roundedBox,
  roundedPolygon,
  sheet,
  shrink,
  type Triple,
} from './truckGeometry'

export const FRONT_AXLE = 5.9
export const DRIVE_AXLES = [0.67, -0.67]

const PAINT = '#930d0b'
const CHROME = '#ffffff'
const ALUMINIUM = '#c9ced1'
const BLACK = '#121415'
const SEAM = '#240506'
const GLASS = '#10171b'
const AMBER = '#ffa41f'
const HEADLIGHT = '#fff6e2'

const SIDES = [-1, 1] as const
type Side = (typeof SIDES)[number]

const CAB_WIDTH: Pair[] = [
  [0.95, 1.08],
  [2.05, 1.08],
  [3, 0.98],
]
const CAB_FRONT: Pair[] = [
  [0.95, 4.98],
  [2.05, 4.98],
  [3, 4.5],
]
const HOOD_WIDTH: Pair[] = [
  [4.7, 0.95],
  [5.5, 0.87],
  [6.3, 0.75],
  [6.86, 0.68],
]
const HOOD_TOP: Pair[] = [
  [4.7, 2.12],
  [5.5, 2.09],
  [6.3, 2.03],
  [6.86, 1.95],
]
const SLEEPER_WIDTH = 1.24

const onCabFront =
  (lift: number) =>
  (x: number, y: number): Triple => [x, y, interpolate(CAB_FRONT, y) + lift]

const onCabSide =
  (side: Side, lift: number) =>
  (z: number, y: number): Triple => [side * (interpolate(CAB_WIDTH, y) + lift), y, z]

const onSleeper =
  (side: Side, lift: number) =>
  (z: number, y: number): Triple => [side * (SLEEPER_WIDTH + lift), y, z]

function addCabShell(parts: PartSet) {
  const ring = (y: number): Ring => {
    const width = interpolate(CAB_WIDTH, y)
    return { at: y, a0: -width, a1: width, b0: 3.3, b1: interpolate(CAB_FRONT, y), radius: 0.15 }
  }
  const visor = sheet(
    (u, v) => {
      const across = u * 2 - 1
      return [
        across * 0.97,
        3.06 - v * 0.15 - v * v * 0.04,
        4.5 + v * 0.3 - Math.abs(across) ** 6 * 0.1,
      ]
    },
    24,
    5,
  )
  const body = loft(
    [...[0.95, 1, 1.98, 2.05, 2.12, 2.93, 3].map(ring), ...rolledTop(ring(3), 0.13)],
    'y',
  )
  parts.add('paint', PAINT, body, visor)

  for (const x of [-0.72, -0.36, 0, 0.36, 0.72]) {
    parts.add('chrome', CHROME, roundedBox([0.13, 0.04, 0.16], [x, 3.12, 4.38], 0.015))
    parts.add('lamp', AMBER, roundedBox([0.1, 0.06, 0.12], [x, 3.15, 4.39], 0.028))
  }
  for (const side of SIDES) {
    const x = side * 0.54
    parts.add(
      'chrome',
      CHROME,
      cylinder({ radius: 0.022, length: 0.5, axis: 'z', position: [x, 3.22, 4.2] }),
      cylinder({
        radius: 0.022,
        endRadius: 0.07,
        length: 0.16,
        axis: 'z',
        position: [x, 3.22, 4.5],
      }),
      box([0.03, 0.1, 0.05], [x, 3.16, 4.12]),
    )
  }
}

function addCabSide(parts: PartSet, side: Side) {
  const windscreen: Pair[] = [
    [side * 0.022, 2.14],
    [side * 0.9, 2.14],
    [side * 0.82, 2.92],
    [side * 0.022, 2.92],
  ]
  const doorWindow: Pair[] = [
    [3.58, 2.16],
    [4.76, 2.16],
    [4.42, 2.86],
    [3.58, 2.86],
  ]
  parts.add(
    'glass',
    GLASS,
    applied(roundedPolygon(shrink(windscreen, 0.02), 0.05), onCabFront(0.012)),
    applied(roundedPolygon(shrink(doorWindow, 0.025), 0.06), onCabSide(side, 0.011)),
  )
  parts.add(
    'matte',
    BLACK,
    applied(roundedPolygon(windscreen, 0.06), onCabFront(0.006)),
    applied(roundedPolygon(doorWindow, 0.07), onCabSide(side, 0.005)),
    applied(roundedPolygon(rectangle(4.33, 4.355, 2.17, 2.85), 0.004), onCabSide(side, 0.014)),
    pipe(
      [
        [side * 0.16, 2.1, 5.02],
        [side * 0.42, 2.28, 4.92],
        [side * 0.7, 2.5, 4.79],
      ],
      0.011,
      8,
    ),
  )
  parts.add(
    'matte',
    SEAM,
    applied(band(rectangle(3.48, 4.84, 1.02, 2.1), 0.08, 0.012), onCabSide(side, 0.004)),
  )
  parts.add(
    'chrome',
    CHROME,
    roundedBox([0.045, 0.05, 0.24], [side * 1.11, 1.96, 3.68], 0.018),
    box([0.012, 0.018, 1.34], [side * 1.084, 1.52, 4.16]),
    pipe(
      [
        [side * 1.1, 1.3, 3.4],
        [side * 1.2, 1.36, 3.5],
        [side * 1.2, 1.8, 3.5],
        [side * 1.09, 1.86, 3.5],
      ],
      0.016,
    ),
  )
}

function addSleeper(parts: PartSet) {
  const body = (y: number): Ring => ({
    at: y,
    a0: -SLEEPER_WIDTH,
    a1: SLEEPER_WIDTH,
    b0: 1.65,
    b1: 3.46,
    radius: 0.1,
  })
  const fairing = (step: number): Ring => {
    const width = SLEEPER_WIDTH - 0.16 * step ** 3
    return {
      at: 3.06 + step * 0.86,
      a0: -width,
      a1: width,
      b0: 1.65,
      b1: 4.12 - 1.05 * step ** 2.1,
      radius: 0.1 + step * 0.22,
    }
  }
  parts.add(
    'paint',
    PAINT,
    loft([0.98, 1.02, 2.9, 3.05].map(body), 'y'),
    loft(
      [...[0, 0.04, 0.2, 0.4, 0.6, 0.8, 0.92, 1].map(fairing), ...rolledTop(fairing(1), 0.1)],
      'y',
    ),
  )
  const window = rectangle(2.35, 3.1, 2.25, 2.75)
  for (const side of SIDES) {
    parts.add(
      'matte',
      SEAM,
      applied(band(rectangle(1.85, 2.75, 1.12, 1.9), 0.06, 0.012), onSleeper(side, 0.003)),
      applied(roundedPolygon(rectangle(1.66, 3.45, 3.045, 3.06), 0.005), onSleeper(side, 0.003)),
    )
    parts.add(
      'glass',
      GLASS,
      applied(roundedPolygon(shrink(window, 0.01), 0.11), onSleeper(side, 0.009)),
    )
    parts.add(
      'chrome',
      CHROME,
      applied(band(window, 0.12, 0.018), onSleeper(side, 0.012)),
      box([0.014, 0.02, 1.76], [side * (SLEEPER_WIDTH + 0.004), 2.04, 2.55]),
      box([0.02, 0.1, 1.76], [side * (SLEEPER_WIDTH + 0.002), 1.03, 2.55]),
      roundedBox([0.03, 0.05, 0.12], [side * (SLEEPER_WIDTH + 0.01), 1.5, 2.66], 0.012),
    )
    for (const z of [1.9, 2.25, 2.6, 2.95, 3.3]) {
      parts.add('lamp', AMBER, dome(0.022, [side * (SLEEPER_WIDTH + 0.014), 1.03, z]))
    }
  }
}

function addHood(parts: PartSet) {
  const ring = (z: number): Ring => {
    const width = interpolate(HOOD_WIDTH, z)
    return { at: z, a0: -width, a1: width, b0: 0.95, b1: interpolate(HOOD_TOP, z), radius: 0.26 }
  }
  const spine = sheet(
    (u, v) => {
      const z = 4.98 + v * 1.9
      return [(u - 0.5) * 0.035, interpolate(HOOD_TOP, z) + 0.012 - Math.abs(u - 0.5) * 0.02, z]
    },
    4,
    12,
  )
  parts.add('paint', PAINT, loft([4.7, 5.1, 5.5, 5.9, 6.3, 6.6, 6.86].map(ring), 'z'))
  parts.add('chrome', CHROME, spine)

  for (const side of SIDES) {
    const onHood = (z: number, y: number): Triple => [
      side * (interpolate(HOOD_WIDTH, z) + 0.008),
      y,
      z,
    ]
    const cleanerX = side * 1.06
    for (let i = 0; i < 6; i += 1) {
      const y = 1.47 + i * 0.052
      parts.add(
        'matte',
        SEAM,
        applied(roundedPolygon(rectangle(5.34, 5.72, y, y + 0.022), 0.008), onHood),
      )
    }
    parts.add(
      'chrome',
      CHROME,
      applied(roundedPolygon(rectangle(5.2, 6.84, 1.8, 1.818), 0.005), onHood),
      cylinder({
        radius: 0.17,
        length: 0.66,
        axis: 'y',
        position: [cleanerX, 1.68, 5.14],
        segments: 32,
      }),
      dome(0.17, [cleanerX, 2.01, 5.14], [1, 0.4, 1]),
      dome(0.17, [cleanerX, 1.35, 5.14], [1, 0.4, 1]),
    )
    parts.add(
      'matte',
      BLACK,
      ...[1.45, 1.9].map((y) =>
        cylinder({
          radius: 0.174,
          length: 0.025,
          axis: 'y',
          position: [cleanerX, y, 5.14],
          segments: 32,
        }),
      ),
    )
  }
}

function addGrille(parts: PartSet) {
  const shell = new ExtrudeGeometry(band(rectangle(-0.7, 0.7, 0.74, 2), 0.2, 0.085), {
    depth: 0.1,
    bevelSize: 0.02,
    bevelThickness: 0.025,
    bevelSegments: 4,
    curveSegments: 10,
  }).translate(0, 0, 6.84)
  parts.add('matte', '#08090a', box([1.24, 1.1, 0.02], [0, 1.38, 6.87]))
  parts.add(
    'chrome',
    CHROME,
    shell,
    ...[1.2, 1.66].map((y) => box([1.22, 0.016, 0.02], [0, y, 6.935])),
    ...Array.from({ length: 19 }, (_, i) =>
      roundedBox([0.02, i % 18 === 0 ? 0.87 : 0.97, 0.05], [(i - 9) * 0.063, 1.43, 6.92], 0.008),
    ),
  )
}

const FENDER_PATH = new CatmullRomCurve3(
  (
    [
      [0.76, 6.9],
      [1.14, 6.87],
      [1.31, 6.64],
      [1.37, 6.3],
      [1.38, 5.95],
      [1.33, 5.55],
      [1.16, 5.18],
      [0.92, 4.88],
      [0.78, 4.6],
    ] as Pair[]
  ).map(([y, z]) => new Vector3(0, y, z)),
)
const FENDER_SECTION = new CatmullRomCurve3(
  (
    [
      [0.73, 0.03],
      [0.84, 0.05],
      [0.98, 0.055],
      [1.14, 0.035],
      [1.24, -0.02],
      [1.285, -0.1],
      [1.29, -0.18],
    ] as Pair[]
  ).map(([x, lift]) => new Vector3(x, lift, 0)),
)

function createFender(side: Side) {
  const centre = new Vector3()
  const tangent = new Vector3()
  const across = new Vector3()
  return sheet(
    (u, v) => {
      FENDER_PATH.getPointAt(u, centre)
      FENDER_PATH.getTangentAt(u, tangent)
      FENDER_SECTION.getPointAt(v, across)
      return [side * across.x, centre.y - tangent.z * across.y, centre.z + tangent.y * across.y]
    },
    44,
    14,
  )
}

function addFenders(parts: PartSet) {
  for (const side of SIDES) {
    parts.add('paint', PAINT, createFender(side))
    parts.add(
      'chrome',
      CHROME,
      roundedBox([0.5, 0.25, 0.3], [side * 0.99, 1.45, 6.73], 0.07),
      cylinder({ radius: 0.03, length: 0.2, axis: 'y', position: [side * 0.95, 1.3, 6.68] }),
    )
    parts.add('matte', '#1d2022', roundedBox([0.45, 0.2, 0.02], [side * 0.99, 1.45, 6.878], 0.009))
    for (const x of [0.885, 1.095]) {
      parts.add(
        'chrome',
        CHROME,
        cylinder({
          radius: 0.086,
          length: 0.02,
          axis: 'z',
          position: [side * x, 1.45, 6.888],
          segments: 28,
        }),
      )
      parts.add('lamp', HEADLIGHT, dome(0.07, [side * x, 1.45, 6.895], [1, 1, 0.3]))
    }
    parts.add('lamp', AMBER, roundedBox([0.03, 0.1, 0.16], [side * 1.24, 1.45, 6.74], 0.012))
  }
}

function addBumper(parts: PartSet) {
  const profile = new CatmullRomCurve3(
    (
      [
        [0.83, -0.12],
        [0.85, -0.03],
        [0.8, 0.03],
        [0.6, 0.05],
        [0.42, 0.025],
        [0.36, -0.04],
      ] as Pair[]
    ).map(([y, z]) => new Vector3(0, y, z)),
  )
  const point = new Vector3()
  const frontAt = (x: number) => 7.08 - 0.34 * (Math.max(0, Math.abs(x) - 0.72) / 0.57) ** 2
  parts.add(
    'chrome',
    CHROME,
    sheet(
      (u, v) => {
        const x = (u * 2 - 1) * 1.29
        profile.getPointAt(v, point)
        return [x, point.y, frontAt(x) + point.z]
      },
      40,
      16,
    ),
  )
  parts.add('matte', BLACK, roundedBox([0.56, 0.17, 0.02], [0, 0.6, 7.13], 0.009))
  parts.add('panel', '#d8dcda', roundedBox([0.31, 0.15, 0.01], [0, 0.6, 7.145], 0.004))
  for (const side of SIDES) {
    parts.add('matte', BLACK, roundedBox([0.28, 0.15, 0.04], [side * 0.6, 0.6, 7.12], 0.018))
    parts.add(
      'lamp',
      '#f3e7c4',
      ...[0.54, 0.66].map((x) =>
        cylinder({ radius: 0.048, length: 0.02, axis: 'z', position: [side * x, 0.6, 7.14] }),
      ),
    )
  }
}

function addMirrors(parts: PartSet) {
  for (const side of SIDES) {
    const x = side * 1.45
    parts.add(
      'chrome',
      CHROME,
      roundedBox([0.23, 0.56, 0.12], [x, 2.5, 4.72], 0.055),
      roundedBox([0.21, 0.2, 0.11], [x, 2.08, 4.72], 0.05),
      ...[2.76, 2.2].map((y) =>
        pipe(
          [
            [side * 1.02, y, 4.6],
            [side * 1.2, y + 0.02, 4.68],
            [x, y, 4.72],
          ],
          0.014,
          8,
        ),
      ),
      cylinder({ radius: 0.014, length: 0.9, axis: 'y', position: [x, 2.39, 4.72] }),
    )
    parts.add(
      'glass',
      '#39464d',
      roundedBox([0.18, 0.48, 0.01], [x, 2.5, 4.655], 0.004),
      roundedBox([0.17, 0.15, 0.01], [x, 2.08, 4.66], 0.004),
    )
  }
}

function addTank(parts: PartSet, side: Side) {
  const x = side * 0.92
  parts.add(
    'metal',
    ALUMINIUM,
    cylinder({ radius: 0.32, length: 1.62, axis: 'z', position: [x, 0.63, 2.5], segments: 36 }),
    ...[1.69, 3.31].map((z) => dome(0.32, [x, 0.63, z], [1, 1, 0.2])),
    roundedBox([0.3, 0.035, 1.1], [side * 1.12, 0.42, 3.98], 0.012),
    roundedBox([0.26, 0.035, 1.1], [side * 1.11, 0.71, 3.98], 0.012),
    box([0.36, 0.03, 1.12], [side * 1.02, 0.915, 3.98]),
  )
  parts.add(
    'chrome',
    CHROME,
    ...[1.95, 2.5, 3.05].map((z) =>
      cylinder({ radius: 0.328, length: 0.05, axis: 'z', position: [x, 0.63, z], segments: 36 }),
    ),
  )
  parts.add('matte', BLACK, roundedBox([0.42, 0.5, 1.12], [side * 0.98, 0.65, 3.98], 0.04))
}

function addExhaust(parts: PartSet, side: Side) {
  const x = side * 1.08
  parts.add(
    'chrome',
    CHROME,
    cylinder({ radius: 0.115, length: 1.5, axis: 'y', position: [x, 1.95, 1.5], segments: 28 }),
    pipe(
      [
        [x, 2.65, 1.5],
        [x, 3.4, 1.5],
        [x, 3.95, 1.49],
        [x, 4.12, 1.4],
      ],
      0.075,
    ),
  )
  parts.add(
    'matte',
    '#2a2522',
    pipe(
      [
        [x, 1.25, 1.5],
        [side * 1.02, 0.95, 1.5],
        [side * 0.7, 0.85, 1.52],
      ],
      0.07,
    ),
    ...Array.from({ length: 9 }, (_, i) =>
      cylinder({
        radius: 0.1165,
        length: 0.012,
        axis: 'y',
        position: [x, 1.5 + i * 0.1, 1.5],
        segments: 28,
      }),
    ),
  )
}

function addChassis(parts: PartSet) {
  for (const side of SIDES) {
    addTank(parts, side)
    addExhaust(parts, side)
    parts.add(
      'matte',
      '#1a1c1d',
      ...DRIVE_AXLES.map((axle) =>
        sheet(
          (u, v) => {
            const angle = Math.PI * (0.2 + u * 0.6)
            const x = side * (0.64 + v * 0.65)
            return [x, 0.51 + Math.sin(angle) * 0.6, axle + Math.cos(angle) * 0.6]
          },
          20,
          2,
        ),
      ),
    )
    parts.add(
      'matte',
      BLACK,
      box([0.09, 0.28, 8.2], [side * 0.43, 0.88, 2.75]),
      box([0.62, 0.62, 0.02], [side * 0.97, 0.52, -1.42]),
    )
    parts.add('chrome', CHROME, box([0.62, 0.05, 0.03], [side * 0.97, 0.22, -1.425]))
  }

  parts.add(
    'matte',
    BLACK,
    cylinder({ radius: 0.5, length: 0.08, axis: 'y', position: [0, 1.12, 0], segments: 28 }),
    ...[FRONT_AXLE, ...DRIVE_AXLES].map((z) =>
      cylinder({ radius: 0.08, length: 2, axis: 'x', position: [0, 0.51, z] }),
    ),
    ...DRIVE_AXLES.map((z) => dome(0.22, [0, 0.51, z])),
    box([0.9, 0.5, 1.6], [0, 0.95, 5.9]),
    box([1.9, 0.25, 1.4], [0, 0.9, 4.1]),
  )
  parts.add('metal', ALUMINIUM, box([1.5, 0.03, 0.55], [0, 1.05, 1.32]))

  const airLines: [number, string][] = [
    [-0.16, '#9c1b17'],
    [0, '#16181a'],
    [0.16, '#1c3f86'],
  ]
  for (const [x, color] of airLines) {
    const line = pipe(
      [
        [x, 1.95, 1.64],
        [x, 1.45, 1.45],
        [x, 1.4, 1.2],
        [x, 1.85, 0.97],
      ],
      0.016,
    )
    parts.add('matte', color, line)
  }
}

/** Tractor body in metres: x across, y up, z forward from the fifth wheel. */
export function createTractor(): FinishedGeometry[] {
  const parts = new PartSet()
  addCabShell(parts)
  for (const side of SIDES) addCabSide(parts, side)
  addSleeper(parts)
  addHood(parts)
  addGrille(parts)
  addFenders(parts)
  addBumper(parts)
  addMirrors(parts)
  addChassis(parts)
  return parts.build()
}
