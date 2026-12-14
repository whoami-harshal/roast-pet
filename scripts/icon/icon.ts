/**
 * Draws the app icon (1024x1024) with the real BlobPet code, so the icon always matches the pet.
 * Run with `npm run icon`, which writes resources/icon.png (electron-builder makes .ico/.icns from it).
 */
import { BlobPet } from '../../src/renderer/pet/blob/blob-pet'

const SIZE = 1024

// The pet blinks, hops and sparkles at random. A seeded random makes the icon the same every time.
const SEED = Number(location.hash.slice(1)) || 1
let state = SEED
Math.random = () => {
  state = (state * 1664525 + 1013904223) % 4294967296
  return state / 4294967296
}

/** The pet on a transparent canvas with room for its glow, plus where its body is (for sizing). */
function renderPet(): { canvas: HTMLCanvasElement; body: { x: number; y: number; w: number; h: number } } {
  const k = 6
  const margin = 150 // the glow reaches past the pet's 300x300 window: give it room to fade out
  const c = document.createElement('canvas')
  c.width = (300 + margin * 2) * k
  c.height = (300 + margin * 2) * k
  const pet = new BlobPet()
  pet.resize(300, 300)
  pet.setMood('happy')
  for (let i = 0; i < 240; i++) pet.update(1 / 60)
  for (let i = 0; i < 300 && pet.isBusy; i++) pet.update(1 / 60)
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.scale(k, k)
  ctx.translate(margin, margin)
  pet.draw(ctx)

  // The body = the solid pixels (the glow and shadow are faint).
  const { data } = ctx.getImageData(0, 0, c.width, c.height)
  let x0 = c.width
  let y0 = c.height
  let x1 = 0
  let y1 = 0
  for (let y = 0; y < c.height; y++) {
    for (let x = 0; x < c.width; x++) {
      if (data[(y * c.width + x) * 4 + 3] > 200) {
        x0 = Math.min(x0, x)
        x1 = Math.max(x1, x)
        y0 = Math.min(y0, y)
        y1 = Math.max(y1, y)
      }
    }
  }
  return { canvas: c, body: { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 } }
}

function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
}

function drawIcon(canvas: HTMLCanvasElement): void {
  canvas.width = SIZE
  canvas.height = SIZE
  const ctx = canvas.getContext('2d')!

  // Tile: the macOS grid puts an 824 px rounded square in the 1024 canvas; Windows is fine with it too.
  const inset = 100
  const tile = SIZE - inset * 2
  const radius = tile * 0.225

  // Soft drop shadow under the tile (a gradient, not shadowBlur, to match the pet's own style).
  const shadow = ctx.createRadialGradient(SIZE / 2, SIZE / 2 + 40, tile * 0.3, SIZE / 2, SIZE / 2 + 40, tile * 0.62)
  shadow.addColorStop(0, 'rgba(0,0,0,0.35)')
  shadow.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = shadow
  ctx.fillRect(0, 0, SIZE, SIZE)

  ctx.save()
  roundedRect(ctx, inset, inset, tile, tile, radius)
  ctx.clip()
  const bg = ctx.createLinearGradient(0, inset, 0, inset + tile)
  bg.addColorStop(0, '#2a2250')
  bg.addColorStop(1, '#120f24')
  ctx.fillStyle = bg
  ctx.fillRect(inset, inset, tile, tile)
  // A warm glow behind the pet.
  const glow = ctx.createRadialGradient(SIZE / 2, SIZE * 0.56, 0, SIZE / 2, SIZE * 0.56, tile * 0.55)
  glow.addColorStop(0, 'rgba(120, 200, 255, 0.45)')
  glow.addColorStop(1, 'rgba(120, 200, 255, 0)')
  ctx.fillStyle = glow
  ctx.fillRect(inset, inset, tile, tile)

  // The pet, as big as fits with some air around it.
  const { canvas: pet, body } = renderPet()
  const scale = Math.min((tile * 0.6) / body.w, (tile * 0.56) / body.h)
  // Body centred horizontally, its bottom at 80% of the tile.
  const x = SIZE / 2 - (body.x + body.w / 2) * scale
  const y = inset + tile * 0.8 - (body.y + body.h) * scale
  ctx.drawImage(pet, x, y, pet.width * scale, pet.height * scale)
  ctx.restore()

  // A thin highlight on the tile's edge.
  roundedRect(ctx, inset + 2, inset + 2, tile - 4, tile - 4, radius - 2)
  ctx.strokeStyle = 'rgba(255,255,255,0.10)'
  ctx.lineWidth = 4
  ctx.stroke()
}

const canvas = document.getElementById('icon') as HTMLCanvasElement
drawIcon(canvas)
;(window as unknown as { iconPng: string }).iconPng = canvas.toDataURL('image/png')
