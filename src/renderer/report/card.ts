import type { Category, Mood, PetTheme, ReportData } from '@shared/types'
import { BlobPet } from '../pet/blob/blob-pet'

/** Instagram story size. */
export const CARD_W = 1080
export const CARD_H = 1920
const PAD = 84

const FONT = "'Segoe UI Variable Display', 'Segoe UI', system-ui, -apple-system, 'Segoe UI Emoji', 'Apple Color Emoji', sans-serif"
const COLORS: Record<Category, string> = { productive: '#5fdc9c', distracting: '#ff6b81', neutral: '#8b8ba7' }
const THEME_COLORS: Record<PetTheme, [string, string]> = {
  sky: ['#a6dcff', '#4f97f5'],
  mint: ['#b5f5d8', '#3cc48f'],
  grape: ['#e7d4ff', '#a56cf0'],
  peach: ['#ffd9bd', '#ff8a5c'],
  bubblegum: ['#ffd3ea', '#f472b6'],
  sunny: ['#fff0b8', '#ffbf2e']
}

function duration(seconds: number): string {
  const m = Math.round(seconds / 60)
  if (m < 60) return `${m}m`
  return `${Math.floor(m / 60)}h ${m % 60}m`
}

const font = (size: number, weight = 600, italic = false): string => `${italic ? 'italic ' : ''}${weight} ${size}px ${FONT}`

/** Splits text into lines that fit maxWidth (at most maxLines; the last one gets an ellipsis). */
function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const words = text.split(/\s+/)
  const lines: string[] = []
  let line = ''
  for (const word of words) {
    const test = line ? `${line} ${word}` : word
    if (ctx.measureText(test).width <= maxWidth || !line) line = test
    else {
      lines.push(line)
      line = word
    }
  }
  if (line) lines.push(line)
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines)
    let last = kept[maxLines - 1]
    while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) last = last.slice(0, -1)
    kept[maxLines - 1] = `${last.trimEnd()}…`
    return kept
  }
  return lines
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
}

/** The pet, drawn by the real BlobPet code, in the user's colours and accessories. */
function renderPet(data: ReportData, mood: Mood): HTMLCanvasElement {
  const k = 3
  const canvas = document.createElement('canvas')
  canvas.width = 300 * k
  canvas.height = 300 * k
  const pet = new BlobPet()
  pet.resize(300, 300)
  pet.setAppearance(1, data.theme)
  pet.setAccessories(data.accessories)
  pet.setMood(mood)
  // Let the colours and face settle; land if it happens to be mid-bounce.
  for (let i = 0; i < 150; i++) pet.update(1 / 60)
  for (let i = 0; i < 200 && pet.isBusy; i++) pet.update(1 / 60)
  const ctx = canvas.getContext('2d')!
  ctx.scale(k, k)
  pet.draw(ctx)
  return canvas
}

function moodFor(score: number | null): Mood {
  if (score === null) return 'sleepy'
  if (score >= 70) return 'happy'
  if (score >= 40) return 'judging'
  return 'laughing'
}

export function drawCard(canvas: HTMLCanvasElement, data: ReportData): void {
  canvas.width = CARD_W
  canvas.height = CARD_H
  const ctx = canvas.getContext('2d')!
  const [c1, c2] = THEME_COLORS[data.theme] ?? THEME_COLORS.sky
  const inner = CARD_W - PAD * 2

  // ---------- Background ----------
  const bg = ctx.createLinearGradient(0, 0, 0, CARD_H)
  bg.addColorStop(0, '#17142c')
  bg.addColorStop(1, '#0a0a12')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, CARD_W, CARD_H)
  const orb = (x: number, y: number, r: number, color: string, alpha: number): void => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, color)
    g.addColorStop(1, 'transparent')
    ctx.globalAlpha = alpha
    ctx.fillStyle = g
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
    ctx.globalAlpha = 1
  }
  orb(CARD_W * 0.85, 330, 620, c2, 0.42)
  orb(CARD_W * 0.1, 1450, 700, '#b18cff', 0.22)
  orb(CARD_W * 0.6, 1900, 520, '#7ee8c7', 0.14)

  // ---------- Header ----------
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = '#b8b8d0'
  ctx.font = font(30, 800)
  ctx.letterSpacing = '8px'
  ctx.fillText('ROAST REPORT', PAD, 128)
  ctx.letterSpacing = '0px'
  const date = new Date(`${data.day}T12:00:00`).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' })
  ctx.font = font(30, 600)
  ctx.textAlign = 'right'
  ctx.fillStyle = '#8f8fae'
  ctx.fillText(date, CARD_W - PAD, 128)
  ctx.textAlign = 'left'
  if (data.userName) {
    ctx.font = font(46, 700)
    ctx.fillStyle = '#ececf5'
    ctx.fillText(`for ${data.userName}`, PAD, 190)
  }

  // ---------- The pet ----------
  const pet = renderPet(data, moodFor(data.score))
  // The pet stands at the bottom of its 300×300 box; take the lower part (with room for a crown or a hop).
  const srcY = 150 * 3
  const srcH = 150 * 3
  const scale = 0.95
  const dw = pet.width * scale
  const dh = srcH * scale
  ctx.drawImage(pet, 0, srcY, pet.width, srcH, (CARD_W - dw) / 2, 176, dw, dh)

  // ---------- Title ----------
  let y = 656
  ctx.textAlign = 'center'
  ctx.font = font(28, 800)
  ctx.letterSpacing = '6px'
  ctx.fillStyle = '#8f8fae'
  ctx.fillText("TODAY'S TITLE", CARD_W / 2, y)
  ctx.letterSpacing = '0px'
  ctx.font = font(84, 850)
  const titleLines = wrap(ctx, data.title, inner, 2)
  const tg = ctx.createLinearGradient(PAD, 0, CARD_W - PAD, 0)
  tg.addColorStop(0, '#7ee8c7')
  tg.addColorStop(0.55, c1 === '#a6dcff' ? '#7aa7ff' : c2)
  tg.addColorStop(1, '#ffb3d9')
  ctx.fillStyle = tg
  y += 90
  for (const line of titleLines) {
    ctx.fillText(line, CARD_W / 2, y)
    y += 92
  }
  ctx.textAlign = 'left'

  // ---------- Score ----------
  const R = 112
  const ringX = PAD + R + 14
  const ringY = y - 44 + R
  ctx.lineCap = 'round'
  ctx.lineWidth = 26
  ctx.strokeStyle = 'rgba(255,255,255,0.08)'
  ctx.beginPath()
  ctx.arc(ringX, ringY, R, 0, Math.PI * 2)
  ctx.stroke()
  if (data.score !== null) {
    const rg = ctx.createLinearGradient(ringX - R, ringY - R, ringX + R, ringY + R)
    rg.addColorStop(0, '#7ee8c7')
    rg.addColorStop(1, data.score >= 50 ? '#7aa7ff' : '#ff6b81')
    ctx.strokeStyle = rg
    ctx.beginPath()
    ctx.arc(ringX, ringY, R, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * Math.max(2, data.score)) / 100)
    ctx.stroke()
  }
  ctx.textAlign = 'center'
  ctx.fillStyle = '#ffffff'
  ctx.font = font(88, 850)
  ctx.fillText(data.score === null ? '–' : String(data.score), ringX, ringY + 26)
  ctx.font = font(24, 700)
  ctx.fillStyle = '#8f8fae'
  ctx.fillText('/ 100', ringX, ringY + 64)
  ctx.textAlign = 'left'

  const tx = ringX + R + 64
  ctx.fillStyle = '#8f8fae'
  ctx.font = font(30, 700)
  ctx.fillText('Productivity score', tx, ringY - 62)
  ctx.fillStyle = '#ffffff'
  ctx.font = font(54, 800)
  for (const [i, line] of wrap(ctx, data.scoreLabel, CARD_W - PAD - tx, 2).entries()) ctx.fillText(line, tx, ringY + 2 + i * 60)
  ctx.fillStyle = '#c8c8de'
  ctx.font = font(32, 600)
  ctx.fillText(`${duration(data.totalSeconds)} on screen`, tx, ringY + 100)

  // ---------- Breakdown ----------
  y = ringY + R + 52
  const cats: Category[] = ['productive', 'distracting', 'neutral']
  const total = Math.max(1, cats.reduce((sum, c) => sum + data.byCategory[c], 0))
  ctx.save()
  roundRect(ctx, PAD, y, inner, 26, 13)
  ctx.clip()
  ctx.fillStyle = 'rgba(255,255,255,0.08)'
  ctx.fillRect(PAD, y, inner, 26)
  let x = PAD
  for (const c of cats) {
    const w = (data.byCategory[c] / total) * inner
    ctx.fillStyle = COLORS[c]
    ctx.fillRect(x, y, w, 26)
    x += w
  }
  ctx.restore()
  y += 62
  x = PAD
  ctx.font = font(30, 600)
  for (const c of cats) {
    ctx.fillStyle = COLORS[c]
    ctx.beginPath()
    ctx.arc(x + 10, y - 10, 10, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#d8d8ea'
    const label = `${c[0].toUpperCase()}${c.slice(1)} ${duration(data.byCategory[c])}`
    ctx.fillText(label, x + 30, y)
    x += ctx.measureText(label).width + 70
  }

  // ---------- Top apps ----------
  y += 68
  const max = Math.max(1, ...data.top.map((t) => t.seconds))
  ctx.font = font(34, 700)
  for (const t of data.top.slice(0, 3)) {
    ctx.fillStyle = '#ececf5'
    const name = wrap(ctx, t.name, 330, 1)[0]
    ctx.fillText(name, PAD, y + 12)
    const bx = PAD + 360
    const bw = inner - 360 - 140
    roundRect(ctx, bx, y - 12, bw, 22, 11)
    ctx.fillStyle = 'rgba(255,255,255,0.07)'
    ctx.fill()
    roundRect(ctx, bx, y - 12, Math.max(22, (t.seconds / max) * bw), 22, 11)
    ctx.fillStyle = COLORS[t.category]
    ctx.fill()
    ctx.textAlign = 'right'
    ctx.fillStyle = '#c8c8de'
    ctx.fillText(duration(t.seconds), CARD_W - PAD, y + 12)
    ctx.textAlign = 'left'
    y += 54
  }
  if (!data.top.length) {
    ctx.fillStyle = '#8f8fae'
    ctx.fillText('Nothing tracked yet today.', PAD, y + 12)
    y += 62
  }

  // ---------- Best roast ----------
  // Fit into the space left above the footer.
  const footerTop = CARD_H - (data.achievementsToday.length ? 186 : 130)
  y += 4
  const quote = data.bestRoast ?? 'No roasts today. Suspicious. 🤨'
  ctx.font = font(38, 600, true)
  const room = Math.max(1, Math.min(3, Math.floor((footerTop - y - 96) / 48)))
  const qLines = wrap(ctx, `“${quote}”`, inner - 80, room)
  const boxH = 92 + qLines.length * 48
  roundRect(ctx, PAD, y, inner, boxH, 34)
  ctx.fillStyle = 'rgba(255,255,255,0.07)'
  ctx.fill()
  ctx.strokeStyle = 'rgba(255,255,255,0.10)'
  ctx.lineWidth = 2
  ctx.stroke()
  ctx.fillStyle = '#8f8fae'
  ctx.font = font(26, 800)
  ctx.letterSpacing = '5px'
  ctx.fillText('ROAST OF THE DAY', PAD + 40, y + 52)
  ctx.letterSpacing = '0px'
  ctx.fillStyle = '#ffffff'
  ctx.font = font(38, 600, true)
  qLines.forEach((line, i) => ctx.fillText(line, PAD + 40, y + 102 + i * 48))
  y += boxH

  // ---------- Footer ----------
  const fy = CARD_H - 70
  if (data.achievementsToday.length) {
    ctx.font = font(28, 700)
    ctx.fillStyle = '#8f8fae'
    const label = 'Unlocked today'
    ctx.fillText(label, PAD, fy - 66)
    ctx.font = font(34, 600)
    ctx.fillStyle = '#ececf5'
    const badges = data.achievementsToday
      .slice(0, 4)
      .map((a) => `${a.emoji} ${a.title}`)
      .join('   ')
    ctx.fillText(wrap(ctx, badges, inner - 250, 1)[0], PAD + 230, fy - 66)
  }
  ctx.font = font(32, 700)
  ctx.fillStyle = '#ececf5'
  const levelText = `Lv ${data.level} · ${data.stage}`
  ctx.fillText(levelText, PAD, fy)
  if (data.streak > 0) ctx.fillText(`🔥 ${data.streak}-day streak`, PAD + ctx.measureText(levelText).width + 40, fy)
  ctx.textAlign = 'right'
  ctx.fillStyle = '#8f8fae'
  ctx.font = font(30, 700)
  ctx.fillText(`${data.petName} · Roast Pet`, CARD_W - PAD, fy)
  ctx.textAlign = 'left'
}
