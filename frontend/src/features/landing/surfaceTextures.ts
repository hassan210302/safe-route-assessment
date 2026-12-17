import { CanvasTexture, Color, MathUtils, RepeatWrapping, SRGBColorSpace } from 'three'

const SIZE = 256
const random = MathUtils.seededRandom

interface GrainOptions {
  seed: number
  color: string
  /** Largest brightness change of a single speck, from 0 to 1. */
  contrast: number
  /** Extra brightness across the width, for worn wheel tracks. */
  wear?: (u: number) => number
}

/** A tiling speckled surface: asphalt aggregate, gravel or turf. */
export function createGrainTexture({ seed, color, contrast, wear }: GrainOptions): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = SIZE
  canvas.height = SIZE
  const context = canvas.getContext('2d')
  if (context) {
    random(seed)
    const base = new Color(color).convertLinearToSRGB()
    const image = context.createImageData(SIZE, SIZE)
    for (let i = 0; i < SIZE * SIZE; i += 1) {
      const speck = (random() - 0.5) * (random() < 0.03 ? 2 : 1) * contrast
      const level = 255 * (1 + speck + (wear?.((i % SIZE) / SIZE) ?? 0))
      image.data.set([base.r * level, base.g * level, base.b * level, 255], i * 4)
    }
    context.putImageData(image, 0, 0)
  }
  const texture = new CanvasTexture(canvas)
  texture.wrapS = RepeatWrapping
  texture.wrapT = RepeatWrapping
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

const track = (u: number, centre: number) => Math.exp(-(((u - centre) / 0.045) ** 2))

/** Tyres polish two paler tracks into each lane and leave a darker strip between them. */
export function laneWear(u: number): number {
  const lane = u < 0.5 ? u : u - 0.5
  return 0.07 * (track(lane, 0.14) + track(lane, 0.36)) - 0.05 * track(lane, 0.25)
}
