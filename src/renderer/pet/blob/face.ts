import { clamp, css } from './math'
import type { FaceParams, Palette } from './moods'

export interface FaceLayout {
  /** Centre between the eyes, in body coordinates. */
  cx: number
  eyeY: number
  /** Where the pupils point, each -1..1. */
  lookX: number
  lookY: number
  /** Extra eyelid closing from blinking, 0..1. */
  blink: number
}

const EYE_GAP = 21
const EYE_RX = 14.5
const EYE_RY = 17.5
const PUPIL_R = 8.6
const INK = (p: Palette): string => css({ h: p.dark.h, s: p.dark.s * 0.6, l: 12 }, 0.95)

export function drawFace(ctx: CanvasRenderingContext2D, f: FaceParams, at: FaceLayout, palette: Palette): void {
  for (const side of [-1, 1]) drawBlush(ctx, f, at, side)
  for (const side of [-1, 1]) drawEye(ctx, f, at, palette, side)
  for (const side of [-1, 1]) drawBrow(ctx, f, at, palette, side)
  drawMouth(ctx, f, at, palette)
}

function drawEye(ctx: CanvasRenderingContext2D, f: FaceParams, at: FaceLayout, palette: Palette, side: number): void {
  const ex = at.cx + side * EYE_GAP
  const ey = at.eyeY
  const rx = EYE_RX * f.eyeScale
  const ry = EYE_RY * f.eyeScale
  const closed = clamp(f.lidTop + at.blink, 0, 1)

  if (closed > 0.9) {
    // Closed eyes: a happy "^" or a sleepy curve.
    ctx.save()
    ctx.strokeStyle = INK(palette)
    ctx.lineWidth = 3.2
    ctx.lineCap = 'round'
    ctx.beginPath()
    if (f.closedArc > 0) {
      ctx.moveTo(ex - rx * 0.8, ey + 3)
      ctx.quadraticCurveTo(ex, ey - 11 * f.closedArc, ex + rx * 0.8, ey + 3)
    } else {
      ctx.moveTo(ex - rx * 0.8, ey)
      ctx.quadraticCurveTo(ex, ey - 6 * f.closedArc, ex + rx * 0.8, ey)
    }
    ctx.stroke()
    ctx.restore()
    return
  }

  ctx.save()
  const eye = new Path2D()
  eye.ellipse(ex, ey, rx, ry, 0, 0, Math.PI * 2)
  ctx.clip(eye)

  // White of the eye with a soft inner shade.
  const white = ctx.createRadialGradient(ex - rx * 0.2, ey - ry * 0.3, 1, ex, ey, ry * 1.1)
  white.addColorStop(0, '#ffffff')
  white.addColorStop(1, '#dfe6f5')
  ctx.fillStyle = white
  ctx.fill(eye)

  // Pupil, with a ring of the mood colour and two catch-lights.
  const px = ex + at.lookX * (rx - PUPIL_R - 1.5)
  const py = ey + at.lookY * (ry - PUPIL_R - 1.5)
  const pr = PUPIL_R * f.eyeScale
  ctx.fillStyle = css(palette.dark, 1)
  ctx.beginPath()
  ctx.arc(px, py, pr, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = INK(palette)
  ctx.beginPath()
  ctx.arc(px, py, pr * 0.72, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = 'rgba(255, 255, 255, 0.95)'
  ctx.beginPath()
  ctx.arc(px - pr * 0.35, py - pr * 0.38, pr * 0.34, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = 'rgba(255, 255, 255, 0.7)'
  ctx.beginPath()
  ctx.arc(px + pr * 0.35, py + pr * 0.3, pr * 0.14, 0, Math.PI * 2)
  ctx.fill()

  // Eyelids, coloured like the body so they read as skin.
  const lid = css(palette.mid, 1)
  const lidEdge = css(palette.dark, 0.9)
  const inner = -side // the inner corner is toward the nose
  if (closed > 0.01) {
    const yLid = ey - ry + 2 * ry * closed
    const tilt = f.lidTilt * ry * 0.55
    const yInner = yLid + tilt * 0.5
    const yOuter = yLid - tilt * 0.5
    const xInner = ex + inner * rx
    const xOuter = ex - inner * rx
    ctx.fillStyle = lid
    ctx.beginPath()
    ctx.moveTo(xOuter - 2, ey - ry - 2)
    ctx.lineTo(xInner + 2 * inner, ey - ry - 2)
    ctx.lineTo(xInner + 2 * inner, yInner)
    ctx.quadraticCurveTo(ex, (yInner + yOuter) / 2 + 2, xOuter - 2 * inner, yOuter)
    ctx.closePath()
    ctx.fill()
    ctx.strokeStyle = lidEdge
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(xInner, yInner)
    ctx.quadraticCurveTo(ex, (yInner + yOuter) / 2 + 2, xOuter, yOuter)
    ctx.stroke()
  }
  if (f.lidBottom > 0.01) {
    const yLid = ey + ry - 2 * ry * f.lidBottom * 0.8
    ctx.fillStyle = lid
    ctx.beginPath()
    ctx.moveTo(ex - rx - 2, ey + ry + 2)
    ctx.lineTo(ex - rx - 2, yLid + 4)
    ctx.quadraticCurveTo(ex, yLid - 6, ex + rx + 2, yLid + 4)
    ctx.lineTo(ex + rx + 2, ey + ry + 2)
    ctx.closePath()
    ctx.fill()
  }
  ctx.restore()

  // Thin outline gives the eye definition against light body colours.
  ctx.strokeStyle = css(palette.dark, 0.35)
  ctx.lineWidth = 1.2
  ctx.stroke(eye)
}

function drawBrow(ctx: CanvasRenderingContext2D, f: FaceParams, at: FaceLayout, palette: Palette, side: number): void {
  const ex = at.cx + side * EYE_GAP
  const raise = side > 0 ? -f.browAsym * 7 : f.browAsym * 2
  const by = at.eyeY - EYE_RY * f.eyeScale - 7 + f.browY + raise
  // Positive browTilt drops the inner ends (angry); negative drops the outer ends (sad).
  let angle = side < 0 ? f.browTilt * 0.42 : -f.browTilt * 0.42
  if (side > 0) angle -= f.browAsym * 0.22
  ctx.save()
  ctx.translate(ex + side * 1, by)
  ctx.rotate(angle)
  ctx.strokeStyle = css(palette.dark, 0.85)
  ctx.lineWidth = 3.6
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(-8, 1.5)
  ctx.quadraticCurveTo(0, -2.5, 8, 1.5)
  ctx.stroke()
  ctx.restore()
}

function drawMouth(ctx: CanvasRenderingContext2D, f: FaceParams, at: FaceLayout, palette: Palette): void {
  const mx = at.cx + at.lookX * 2
  const my = at.eyeY + 25 + at.lookY * 1.5
  const w = f.mouthWidth
  const skew = f.mouthSkew * 5
  const curve = f.mouthCurve * 7
  const ink = INK(palette)
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  if (f.mouthOpen < 0.06) {
    ctx.strokeStyle = ink
    ctx.lineWidth = 2.8
    ctx.beginPath()
    ctx.moveTo(mx - w, my)
    ctx.quadraticCurveTo(mx, my + curve, mx + w, my - skew)
    ctx.stroke()
  } else {
    const open = f.mouthOpen * 15
    // Smiles open downward (a "D" on its side); frowns arch upward with a flatter bottom lip.
    const top = curve >= 0 ? my + curve * 0.4 - open * 0.15 : my + curve - open * 0.5
    const bottom = curve >= 0 ? my + curve + open : my + open * 0.25
    const mouth = new Path2D()
    mouth.moveTo(mx - w, my)
    mouth.quadraticCurveTo(mx, top, mx + w, my - skew)
    mouth.quadraticCurveTo(mx, bottom, mx - w, my)
    mouth.closePath()
    ctx.fillStyle = css({ h: palette.dark.h, s: 60, l: 18 }, 1)
    ctx.fill(mouth)
    if (f.mouthOpen > 0.3) {
      ctx.save()
      ctx.clip(mouth)
      ctx.fillStyle = 'hsl(350, 85%, 68%)'
      ctx.beginPath()
      ctx.ellipse(mx, my + curve * 0.6 + open * 0.75, w * 0.55, open * 0.4, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }
    ctx.strokeStyle = ink
    ctx.lineWidth = 2.4
    ctx.stroke(mouth)
  }
  ctx.restore()
}

function drawBlush(ctx: CanvasRenderingContext2D, f: FaceParams, at: FaceLayout, side: number): void {
  if (f.blush < 0.02) return
  ctx.fillStyle = `hsla(345, 95%, 72%, ${0.45 * f.blush})`
  ctx.beginPath()
  ctx.ellipse(at.cx + side * (EYE_GAP + 9), at.eyeY + 17, 8, 4.5, 0, 0, Math.PI * 2)
  ctx.fill()
}
