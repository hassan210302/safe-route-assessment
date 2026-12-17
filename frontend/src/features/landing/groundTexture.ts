import { CanvasTexture, MathUtils, SRGBColorSpace } from 'three'
import { GROUND_SIZE } from './terrain'
import type { Plant } from './treePlacement'

const TEXTURE_SIZE = 2048
const PIXELS_PER_METRE = TEXTURE_SIZE / GROUND_SIZE
/** Ground offset of a shadow per metre of height, opposite the scene's sun. */
const SHADOW_PER_METRE = { x: -26 / 38, z: -18 / 38 }
const SHADOW_LAYERS = 4
const PATCH_COLORS = ['#6d7c4b', '#939a64', '#7a8a50', '#a09c6a']

const random = MathUtils.seededRandom

function drawPatches(context: CanvasRenderingContext2D) {
  for (let i = 0; i < 1500; i += 1) {
    const x = random() * GROUND_SIZE
    const z = random() * GROUND_SIZE
    const radius = 3 + random() * 14
    const color = PATCH_COLORS[i % PATCH_COLORS.length]
    const gradient = context.createRadialGradient(x, z, 0, x, z, radius)
    gradient.addColorStop(0, `${color}55`)
    gradient.addColorStop(1, `${color}00`)
    context.fillStyle = gradient
    context.fillRect(x - radius, z - radius, radius * 2, radius * 2)
  }
}

/** Nested outlines from wide to narrow build up a soft-edged silhouette. */
function drawShadow(context: CanvasRenderingContext2D, plant: Plant) {
  const isConifer = plant.species !== 'broadleaf' && plant.species !== 'shrub'
  const height = plant.scale * (plant.species === 'shrub' ? 0.8 : isConifer ? 10 : 5)
  const radius = plant.scale * (plant.species === 'shrub' ? 0.9 : isConifer ? 1.9 : 2.5)
  const x = plant.x + GROUND_SIZE / 2
  const z = plant.z + GROUND_SIZE / 2
  const angle = Math.atan2(SHADOW_PER_METRE.z, SHADOW_PER_METRE.x)
  const length = height * Math.hypot(SHADOW_PER_METRE.x, SHADOW_PER_METRE.z)

  for (let layer = 0; layer < SHADOW_LAYERS; layer += 1) {
    const width = radius * (1.2 - layer * 0.2)
    context.beginPath()
    if (isConifer) {
      const side = Math.PI / 2
      context.arc(x, z, width, angle + side, angle - side)
      context.lineTo(
        x + Math.cos(angle) * length * (1.05 - layer * 0.08),
        z + Math.sin(angle) * length * (1.05 - layer * 0.08),
      )
    } else {
      const offset = length * 0.6
      context.ellipse(
        x + Math.cos(angle) * offset,
        z + Math.sin(angle) * offset,
        width + offset * 0.6,
        width,
        angle,
        0,
        Math.PI * 2,
      )
    }
    context.fill()
  }
}

/** Bakes meadow mottling and tree shadows, so both follow the hills at no extra draw cost. */
export function createGroundTexture(plants: Plant[]): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = TEXTURE_SIZE
  canvas.height = TEXTURE_SIZE
  const context = canvas.getContext('2d')
  if (context) {
    context.scale(PIXELS_PER_METRE, PIXELS_PER_METRE)
    context.fillStyle = '#7f8c5a'
    context.fillRect(0, 0, GROUND_SIZE, GROUND_SIZE)
    random(5)
    drawPatches(context)
    context.fillStyle = 'rgba(28, 40, 34, 0.2)'
    for (const plant of plants) drawShadow(context, plant)
  }
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 8
  return texture
}
