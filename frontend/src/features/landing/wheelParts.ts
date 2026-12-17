import {
  cylinder,
  dome,
  type FinishedGeometry,
  type Pair,
  PartSet,
  turned,
  type Triple,
} from './truckGeometry'

export const WHEEL_RADIUS = 0.51
export const TYRE_WIDTH = 0.29
const DUAL_SPACING = 0.34
const LUGS = 10
const RUBBER = '#1b1c1d'

function tyre(offset: number) {
  const shoulder: Pair[] = [
    [0.285, -0.12],
    [0.33, -0.142],
    [0.42, -0.145],
    [0.475, -0.135],
    [0.5, -0.118],
  ]
  const grooves = [-0.075, -0.025, 0.025, 0.075].flatMap((x): Pair[] => [
    [WHEEL_RADIUS, x - 0.008],
    [WHEEL_RADIUS - 0.018, x - 0.005],
    [WHEEL_RADIUS - 0.018, x + 0.005],
    [WHEEL_RADIUS, x + 0.008],
  ])
  const mirrored = shoulder.map(([radius, x]): Pair => [radius, -x]).reverse()
  return turned([...shoulder, ...grooves, ...mirrored]).translate(offset, 0, 0)
}

function around(count: number, radius: number, x: number): Triple[] {
  return Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * Math.PI * 2
    return [x, Math.cos(angle) * radius, Math.sin(angle) * radius]
  })
}

/** One wheel end with its outer face towards +x, turned round for the left side. */
export function createWheel(kind: 'steer' | 'dual', side: 1 | -1): FinishedGeometry[] {
  const parts = new PartSet()
  const isDual = kind === 'dual'
  const face = isDual ? -0.05 : 0.075
  const hubLength = isDual ? 0.15 : 0.06

  parts.add('matte', RUBBER, tyre(0))
  if (isDual) parts.add('matte', RUBBER, tyre(-DUAL_SPACING))
  parts.add(
    'metal',
    '#d9dde0',
    turned([
      [0.288, 0.118],
      [0.294, 0.134],
      [0.282, 0.138],
      [0.268, 0.122],
      [0.26, 0.09],
      [0.256, face + 0.01],
      [0.24, face - 0.018],
      [0.2, face - 0.012],
      [0.17, face],
      [0.1, face + 0.004],
      [0.001, face + 0.004],
    ]),
  )
  parts.add(
    'matte',
    '#0c0d0e',
    ...around(LUGS, 0.215, face - 0.013).map((position) =>
      cylinder({ radius: 0.026, length: 0.012, axis: 'x', position, segments: 12 }),
    ),
    cylinder({ radius: 0.28, length: 0.02, axis: 'x', position: [-0.1, 0, 0] }),
  )
  parts.add(
    'chrome',
    '#f2f4f5',
    ...around(LUGS, 0.145, face + 0.02).map((position) =>
      cylinder({
        radius: 0.016,
        endRadius: 0.011,
        length: 0.045,
        axis: 'x',
        position,
        segments: 6,
      }),
    ),
    cylinder({
      radius: 0.098,
      endRadius: 0.082,
      length: hubLength,
      axis: 'x',
      position: [face + hubLength / 2, 0, 0],
    }),
    dome(0.08, [face + hubLength, 0, 0], [0.35, 1, 1]),
  )

  const built = parts.build()
  if (side === -1) for (const { geometry } of built) geometry.rotateY(Math.PI)
  return built
}
