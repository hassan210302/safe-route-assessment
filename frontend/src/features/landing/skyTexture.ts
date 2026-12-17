import { CanvasTexture, EquirectangularReflectionMapping, MathUtils, SRGBColorSpace } from 'three'

export const HAZE = '#c6d3d8'

const WIDTH = 2048
const HEIGHT = 1024
const HORIZON = HEIGHT / 2

const random = MathUtils.seededRandom

function drawClouds(context: CanvasRenderingContext2D) {
  random(71)
  for (let cloud = 0; cloud < 22; cloud += 1) {
    const x = random() * WIDTH
    const rise = 14 + random() ** 1.3 * 260
    const spread = 30 + rise * 0.45
    for (let puff = 0; puff < 16; puff += 1) {
      const radius = spread * (0.12 + random() * 0.26)
      const puffX = x + (random() - 0.5) * spread * 2.4
      const puffY = HORIZON - rise - random() * spread * 0.22
      for (const wrap of [-WIDTH, 0, WIDTH]) {
        const centre = puffX + wrap
        const gradient = context.createRadialGradient(centre, puffY, 0, centre, puffY, radius)
        gradient.addColorStop(0, 'rgb(255 253 248 / 0.16)')
        gradient.addColorStop(1, 'rgb(255 253 248 / 0)')
        context.fillStyle = gradient
        context.fillRect(centre - radius, puffY - radius, radius * 2, radius * 2)
      }
    }
  }
}

function drawGround(context: CanvasRenderingContext2D) {
  const ground = context.createLinearGradient(0, HORIZON, 0, HEIGHT)
  ground.addColorStop(0, '#9a9d8c')
  ground.addColorStop(0.1, '#6f7267')
  ground.addColorStop(0.45, '#4b4d4c')
  ground.addColorStop(1, '#26282a')
  context.fillStyle = ground
  context.fillRect(0, HORIZON, WIDTH, HORIZON)
  context.fillStyle = '#4d5c45'
  context.beginPath()
  context.moveTo(0, HORIZON + 10)
  for (let x = 0; x <= WIDTH; x += 16) {
    const angle = (x / WIDTH) * Math.PI * 2
    context.lineTo(x, HORIZON - 16 - 9 * Math.sin(angle * 3) - 5 * Math.sin(angle * 7 + 1))
  }
  context.lineTo(WIDTH, HORIZON + 10)
  context.fill()
}

/** Paints an equirectangular sky. `withGround` adds the hills and land that chrome reflects. */
export function createSkyTexture(withGround: boolean): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = WIDTH
  canvas.height = HEIGHT
  const context = canvas.getContext('2d')
  if (context) {
    const sky = context.createLinearGradient(0, 0, 0, HORIZON)
    sky.addColorStop(0, '#3f78b4')
    sky.addColorStop(0.55, '#5f97cc')
    sky.addColorStop(0.84, '#86b2d6')
    sky.addColorStop(0.93, '#a9c8dc')
    sky.addColorStop(0.985, HAZE)
    sky.addColorStop(1, HAZE)
    context.fillStyle = HAZE
    context.fillRect(0, HORIZON, WIDTH, HORIZON)
    context.fillStyle = sky
    context.fillRect(0, 0, WIDTH, HORIZON)
    drawClouds(context)
    if (withGround) drawGround(context)
  }
  const texture = new CanvasTexture(canvas)
  texture.mapping = EquirectangularReflectionMapping
  texture.colorSpace = SRGBColorSpace
  return texture
}
