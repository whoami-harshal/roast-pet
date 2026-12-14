import type { Accessory } from '@shared/types'

/** Where things are on the body, in body coordinates (origin between the feet, y up is negative). */
export interface BodyGeometry {
  /** Body height and half width. */
  h: number
  rx: number
  /** Centre between the eyes. */
  cx: number
  eyeY: number
  /** Seconds, for the chai steam. */
  time: number
}

const INK = '#2a2233'

/**
 * Evolution accessories, drawn on top of the body so they wobble and squash with it.
 * Order matters: chai and headphones first, then glasses, then the crown on top.
 */
export function drawAccessories(ctx: CanvasRenderingContext2D, items: ReadonlySet<Accessory>, g: BodyGeometry): void {
  if (!items.size) return
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  if (items.has('chai')) drawChai(ctx, g)
  if (items.has('headphones')) drawHeadphones(ctx, g)
  if (items.has('glasses')) drawGlasses(ctx, g)
  if (items.has('crown')) drawCrown(ctx, g)
  ctx.restore()
}

function drawGlasses(ctx: CanvasRenderingContext2D, g: BodyGeometry): void {
  const r = 18.5
  const gap = 21
  for (const side of [-1, 1]) {
    const x = g.cx + side * gap
    // A faint lens tint and a glint.
    ctx.fillStyle = 'rgba(255, 255, 255, 0.10)'
    ctx.beginPath()
    ctx.arc(x, g.eyeY, r, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(x, g.eyeY, r - 4.5, Math.PI * 1.1, Math.PI * 1.35)
    ctx.stroke()
    ctx.strokeStyle = INK
    ctx.lineWidth = 3.2
    ctx.beginPath()
    ctx.arc(x, g.eyeY, r, 0, Math.PI * 2)
    ctx.stroke()
    // Arm going back toward the side of the head.
    ctx.lineWidth = 2.6
    ctx.beginPath()
    ctx.moveTo(x + side * r, g.eyeY - 3)
    ctx.lineTo(side * g.rx * 0.93, g.eyeY - 7)
    ctx.stroke()
  }
  // Bridge.
  ctx.lineWidth = 2.6
  ctx.beginPath()
  ctx.moveTo(g.cx - gap + r - 1, g.eyeY - 4)
  ctx.quadraticCurveTo(g.cx, g.eyeY - 9, g.cx + gap - r + 1, g.eyeY - 4)
  ctx.stroke()
}

function drawHeadphones(ctx: CanvasRenderingContext2D, g: BodyGeometry): void {
  const cy = -g.h * 0.47
  const bandRx = g.rx * 1.0
  const bandRy = g.h * 0.62
  // Band over the head.
  ctx.strokeStyle = '#2d3142'
  ctx.lineWidth = 7
  ctx.beginPath()
  ctx.ellipse(0, cy, bandRx, bandRy, 0, Math.PI * 1.04, Math.PI * 1.96)
  ctx.stroke()
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.ellipse(0, cy, bandRx, bandRy - 2, 0, Math.PI * 1.25, Math.PI * 1.5)
  ctx.stroke()
  // Ear cups.
  for (const side of [-1, 1]) {
    const x = side * g.rx * 0.97
    const grad = ctx.createLinearGradient(x - 9, 0, x + 9, 0)
    grad.addColorStop(0, side < 0 ? '#ff7aa8' : '#3a3f55')
    grad.addColorStop(1, side < 0 ? '#3a3f55' : '#ff7aa8')
    ctx.fillStyle = grad
    roundRect(ctx, x - 9, cy - 16, 18, 32, 8)
    ctx.fill()
    ctx.strokeStyle = '#22252f'
    ctx.lineWidth = 1.6
    ctx.stroke()
  }
}

function drawChai(ctx: CanvasRenderingContext2D, g: BodyGeometry): void {
  // A little cutting-chai glass by its side, with steam.
  const x = g.rx * 0.86
  const bottom = -3
  const top = bottom - 24
  const wTop = 11
  const wBottom = 8
  ctx.beginPath()
  ctx.moveTo(x - wTop, top)
  ctx.lineTo(x + wTop, top)
  ctx.lineTo(x + wBottom, bottom)
  ctx.lineTo(x - wBottom, bottom)
  ctx.closePath()
  ctx.fillStyle = 'rgba(255, 255, 255, 0.55)'
  ctx.fill()
  // The chai.
  ctx.save()
  ctx.clip()
  const chai = ctx.createLinearGradient(0, top, 0, bottom)
  chai.addColorStop(0, '#d9a066')
  chai.addColorStop(1, '#a0622d')
  ctx.fillStyle = chai
  ctx.fillRect(x - wTop, top + 5, wTop * 2, bottom - top)
  ctx.restore()
  ctx.strokeStyle = 'rgba(80, 50, 30, 0.7)'
  ctx.lineWidth = 1.4
  ctx.stroke()
  // Steam, swaying gently (only redrawn when the pet redraws anyway).
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)'
  ctx.lineWidth = 2
  for (const k of [-1, 1]) {
    const sx = x + k * 4
    const sway = Math.sin(g.time * 1.6 + k) * 2.5
    ctx.beginPath()
    ctx.moveTo(sx, top - 3)
    ctx.bezierCurveTo(sx + 4 + sway, top - 8, sx - 4 + sway, top - 13, sx + sway, top - 18)
    ctx.stroke()
  }
}

function drawCrown(ctx: CanvasRenderingContext2D, g: BodyGeometry): void {
  ctx.save()
  ctx.translate(7, -g.h + 7)
  ctx.rotate(0.12)
  const w = 19
  const ht = 20
  ctx.beginPath()
  ctx.moveTo(-w, 0)
  ctx.lineTo(-w, -ht * 0.55)
  ctx.lineTo(-w * 0.5, -ht * 0.25)
  ctx.lineTo(0, -ht)
  ctx.lineTo(w * 0.5, -ht * 0.25)
  ctx.lineTo(w, -ht * 0.55)
  ctx.lineTo(w, 0)
  ctx.closePath()
  const gold = ctx.createLinearGradient(0, -ht, 0, 0)
  gold.addColorStop(0, '#fff1a6')
  gold.addColorStop(0.5, '#ffd23f')
  gold.addColorStop(1, '#e09a00')
  ctx.fillStyle = gold
  ctx.fill()
  ctx.strokeStyle = '#a86b00'
  ctx.lineWidth = 1.5
  ctx.stroke()
  // Gems and tips.
  const gem = (x: number, y: number, r: number, color: string): void => {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  }
  gem(0, -5, 3.2, '#ff4d6d')
  gem(-w * 0.62, -5, 2.4, '#4dabff')
  gem(w * 0.62, -5, 2.4, '#4dabff')
  gem(0, -ht, 2.2, '#fff6c8')
  gem(-w, -ht * 0.55, 1.8, '#fff6c8')
  gem(w, -ht * 0.55, 1.8, '#fff6c8')
  ctx.restore()
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}
