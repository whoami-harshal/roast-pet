import { css, rand, type Hsl } from './math'
import type { Palette } from './moods'

type Kind = 'steam' | 'zzz' | 'sparkle' | 'drop' | 'text'

interface Particle {
  kind: Kind
  x: number
  y: number
  vx: number
  vy: number
  age: number
  life: number
  size: number
  spin: number
  text?: string
  color?: Hsl
}

/** Small effects drawn on top of the pet: steam, zzz, sparkles, slime drops and little words. */
export class Particles {
  private list: Particle[] = []

  /** Anything moving quickly enough to need full frame rate (drifting zzz don't). */
  get hasFast(): boolean {
    return this.list.some((p) => p.kind !== 'zzz')
  }

  steam(x: number, y: number, side: number): void {
    this.list.push({
      kind: 'steam', x, y, vx: side * rand(10, 30), vy: rand(-70, -45),
      age: 0, life: rand(0.8, 1.2), size: rand(4, 6), spin: 0
    })
  }

  zzz(x: number, y: number): void {
    this.list.push({
      kind: 'zzz', x, y, vx: rand(10, 18), vy: rand(-26, -20),
      age: 0, life: 2.6, size: rand(9, 11), spin: rand(-0.3, 0.1), text: Math.random() < 0.5 ? 'z' : 'Z'
    })
  }

  sparkle(x: number, y: number): void {
    this.list.push({
      kind: 'sparkle', x, y, vx: rand(-25, 25), vy: rand(-50, -20),
      age: 0, life: rand(0.6, 0.9), size: rand(3, 5.5), spin: rand(-4, 4)
    })
  }

  drop(x: number, y: number, vx: number, vy: number, color: Hsl): void {
    this.list.push({ kind: 'drop', x, y, vx, vy, age: 0, life: rand(0.5, 0.8), size: rand(2.5, 4.5), spin: 0, color })
  }

  text(x: number, y: number, text: string): void {
    this.list.push({ kind: 'text', x, y, vx: rand(-10, 10), vy: -38, age: 0, life: 1, size: 12, spin: rand(-0.2, 0.2), text })
  }

  update(dt: number, groundY: number): void {
    for (const p of this.list) {
      p.age += dt
      if (p.kind === 'drop') {
        p.vy += 900 * dt
        if (p.y >= groundY && p.vy > 0) {
          p.y = groundY
          p.vy = 0
          p.vx *= 0.5
        }
      } else if (p.kind === 'zzz') {
        p.vx = 14 + Math.sin(p.age * 2.4) * 12
      } else if (p.kind === 'steam') {
        p.vx *= 1 - dt * 1.5
      } else if (p.kind === 'sparkle') {
        p.vy += 40 * dt
      }
      p.x += p.vx * dt
      p.y += p.vy * dt
    }
    this.list = this.list.filter((p) => p.age < p.life)
  }

  draw(ctx: CanvasRenderingContext2D, palette: Palette): void {
    for (const p of this.list) {
      const t = p.age / p.life
      const fade = t < 0.15 ? t / 0.15 : 1 - (t - 0.15) / 0.85
      ctx.save()
      ctx.translate(p.x, p.y)
      switch (p.kind) {
        case 'steam': {
          const r = p.size * (1 + t * 2.2)
          ctx.fillStyle = `rgba(255, 255, 255, ${0.5 * fade})`
          ctx.beginPath()
          ctx.arc(0, 0, r, 0, Math.PI * 2)
          ctx.arc(r * 0.7, r * 0.3, r * 0.7, 0, Math.PI * 2)
          ctx.fill()
          break
        }
        case 'zzz': {
          ctx.rotate(p.spin)
          ctx.font = `700 ${p.size * (1 + t * 0.8)}px "Segoe UI", system-ui, sans-serif`
          ctx.textAlign = 'center'
          ctx.lineWidth = 3
          ctx.strokeStyle = css(palette.dark, 0.5 * fade)
          ctx.fillStyle = css(palette.light, fade)
          ctx.strokeText(p.text!, 0, 0)
          ctx.fillText(p.text!, 0, 0)
          break
        }
        case 'sparkle': {
          ctx.rotate(p.spin * p.age)
          const s = p.size * (1 - t * 0.4)
          ctx.fillStyle = `rgba(255, 255, 240, ${fade})`
          ctx.beginPath()
          for (let i = 0; i < 4; i++) {
            const a = (i * Math.PI) / 2
            ctx.lineTo(Math.cos(a) * s * 1.6, Math.sin(a) * s * 1.6)
            ctx.lineTo(Math.cos(a + Math.PI / 4) * s * 0.4, Math.sin(a + Math.PI / 4) * s * 0.4)
          }
          ctx.fill()
          break
        }
        case 'drop': {
          ctx.fillStyle = css(p.color!, 0.9 * fade)
          ctx.beginPath()
          ctx.ellipse(0, 0, p.size, p.size * (p.vy === 0 ? 0.5 : 1.1), 0, 0, Math.PI * 2)
          ctx.fill()
          break
        }
        case 'text': {
          ctx.rotate(p.spin)
          ctx.font = `800 ${p.size}px "Segoe UI", system-ui, sans-serif`
          ctx.textAlign = 'center'
          ctx.lineWidth = 3.5
          ctx.strokeStyle = css(palette.dark, 0.8 * fade)
          ctx.fillStyle = `rgba(255, 255, 255, ${fade})`
          ctx.strokeText(p.text!, 0, 0)
          ctx.fillText(p.text!, 0, 0)
          break
        }
      }
      ctx.restore()
    }
  }
}
