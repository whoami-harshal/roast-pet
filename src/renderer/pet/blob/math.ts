export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v))
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t
export const rand = (lo: number, hi: number): number => lo + Math.random() * (hi - lo)

/** Frame-rate independent smoothing: the fraction to move toward a target this frame. */
export const approach = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt)

export const easeInOutCubic = (t: number): number =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2

/** A damped spring. Underdamped settings give the jelly overshoot. */
export class Spring {
  velocity = 0
  target: number

  constructor(
    public value: number,
    public stiffness: number,
    public damping: number
  ) {
    this.target = value
  }

  step(dt: number): void {
    const accel = this.stiffness * (this.target - this.value) - this.damping * this.velocity
    this.velocity += accel * dt
    this.value += this.velocity * dt
  }

  get moving(): boolean {
    return Math.abs(this.velocity) > 0.002 || Math.abs(this.target - this.value) > 0.002
  }
}

export interface Hsl {
  h: number
  s: number
  l: number
}

/** Blends two colours, turning the hue the short way round the colour wheel. */
export function lerpHsl(a: Hsl, b: Hsl, t: number): Hsl {
  const dh = ((b.h - a.h + 540) % 360) - 180
  return { h: (a.h + dh * t + 360) % 360, s: lerp(a.s, b.s, t), l: lerp(a.l, b.l, t) }
}

export const css = (c: Hsl, alpha = 1): string =>
  `hsla(${c.h.toFixed(1)}, ${c.s.toFixed(1)}%, ${c.l.toFixed(1)}%, ${alpha.toFixed(3)})`
