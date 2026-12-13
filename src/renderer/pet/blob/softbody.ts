import { clamp } from './math'

export interface Point {
  x: number
  y: number
}

/**
 * The jelly outline: a ring of points, each held to its rest position by a spring and
 * tied to its neighbours, so a push in one place ripples round the body and settles.
 *
 * Coordinates are relative to the anchor: the middle of the pet's bottom edge, with y pointing
 * up as negative numbers (canvas convention).
 */
export class SoftBody {
  readonly n: number
  readonly width: number
  readonly height: number
  private readonly rest: Point[] = []
  private readonly normals: Point[] = []
  private readonly dx: Float32Array
  private readonly dy: Float32Array
  private readonly vx: Float32Array
  private readonly vy: Float32Array
  /** How much each point lags behind when dragged: 0 at the grab point, 1 far from it. */
  private readonly lagWeight: Float32Array
  private lagX = 0
  private lagY = 0

  private static readonly STIFFNESS = 240
  private static readonly DAMPING = 9
  private static readonly COUPLING = 150

  constructor(n: number, rx: number, ry: number) {
    this.n = n
    this.dx = new Float32Array(n)
    this.dy = new Float32Array(n)
    this.vx = new Float32Array(n)
    this.vy = new Float32Array(n)
    this.lagWeight = new Float32Array(n).fill(1)

    // A gumdrop: round on top, wider and flatter at the bottom where it sits.
    const raw: Point[] = []
    for (let i = 0; i < n; i++) {
      const t = (i / n) * Math.PI * 2 - Math.PI / 2
      let x = Math.cos(t) * rx
      let y = Math.sin(t) * ry
      const flatStart = ry * 0.45
      if (y > flatStart) y = flatStart + (y - flatStart) * 0.3
      x *= 1 + 0.08 * Math.max(0, Math.sin(t))
      raw.push({ x, y })
    }
    const maxY = Math.max(...raw.map((p) => p.y))
    const minY = Math.min(...raw.map((p) => p.y))
    this.height = maxY - minY
    this.width = Math.max(...raw.map((p) => p.x)) * 2
    for (const p of raw) this.rest.push({ x: p.x, y: p.y - maxY })

    const cy = -this.height / 2
    for (const p of this.rest) {
      const len = Math.hypot(p.x, p.y - cy) || 1
      this.normals.push({ x: p.x / len, y: (p.y - cy) / len })
    }
  }

  /** Grabbed at (x, y) in body coordinates: points near the grab follow the cursor, far ones lag. */
  grab(x: number, y: number): void {
    const reach = this.width
    for (let i = 0; i < this.n; i++) {
      const d = Math.hypot(this.rest[i].x - x, this.rest[i].y - y)
      this.lagWeight[i] = Math.pow(clamp(d / reach, 0, 1), 0.8)
    }
  }

  release(): void {
    this.lagWeight.fill(1)
    this.lagX = 0
    this.lagY = 0
  }

  /** Where the body is being pulled while dragged (opposite to the motion, plus a little sag). */
  setLag(x: number, y: number): void {
    this.lagX = x
    this.lagY = y
  }

  /** Pushes points along their normals. `around` + `spread` limit the push to one side. */
  pushRadial(speed: number, around?: Point, spread = 0.6): void {
    for (let i = 0; i < this.n; i++) {
      let w = 1
      if (around) {
        const d = Math.hypot(this.rest[i].x - around.x, this.rest[i].y - around.y) / this.width
        w = Math.exp(-(d * d) / (spread * spread))
      }
      this.vx[i] += this.normals[i].x * speed * w
      this.vy[i] += this.normals[i].y * speed * w
    }
  }

  step(dt: number): void {
    const { STIFFNESS: k, DAMPING: c, COUPLING: kn } = SoftBody
    const n = this.n
    for (let i = 0; i < n; i++) {
      const p = (i + n - 1) % n
      const q = (i + 1) % n
      const tx = this.lagX * this.lagWeight[i]
      const ty = this.lagY * this.lagWeight[i]
      const ax = k * (tx - this.dx[i]) - c * this.vx[i] + kn * (this.dx[p] + this.dx[q] - 2 * this.dx[i])
      const ay = k * (ty - this.dy[i]) - c * this.vy[i] + kn * (this.dy[p] + this.dy[q] - 2 * this.dy[i])
      this.vx[i] += ax * dt
      this.vy[i] += ay * dt
    }
    for (let i = 0; i < n; i++) {
      this.dx[i] += this.vx[i] * dt
      this.dy[i] += this.vy[i] * dt
    }
  }

  /** How far from rest the body is; near zero means it has stopped wobbling. */
  energy(): number {
    let e = 0
    for (let i = 0; i < this.n; i++) {
      const ex = this.dx[i] - this.lagX * this.lagWeight[i]
      const ey = this.dy[i] - this.lagY * this.lagWeight[i]
      e += this.vx[i] ** 2 + this.vy[i] ** 2 + ex * ex + ey * ey
    }
    return e / this.n
  }

  /** Average displacement; the face rides along with it so it feels attached to the jelly. */
  core(): Point {
    let x = 0
    let y = 0
    for (let i = 0; i < this.n; i++) {
      x += this.dx[i]
      y += this.dy[i]
    }
    return { x: (x / this.n) * 0.8, y: (y / this.n) * 0.8 }
  }

  /** The current outline, with a slow organic ripple of `wobble` px on top of the physics. */
  outline(time: number, wobble: number): Point[] {
    const pts: Point[] = []
    for (let i = 0; i < this.n; i++) {
      const a = (i / this.n) * Math.PI * 2
      const ripple = wobble * (0.6 * Math.sin(3 * a + time * 1.3) + 0.4 * Math.sin(5 * a - time * 1.9))
      // Keep the flat bottom planted: no ripple where the body touches the ground.
      const planted = this.rest[i].y > -4 ? 0.15 : 1
      pts.push({
        x: this.rest[i].x + this.dx[i] + this.normals[i].x * ripple * planted,
        y: this.rest[i].y + this.dy[i] + this.normals[i].y * ripple * planted
      })
    }
    return pts
  }
}

/** A smooth closed curve through the points (quadratic curves between midpoints). */
export function smoothPath(pts: Point[]): Path2D {
  const path = new Path2D()
  const n = pts.length
  const mid = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
  const start = mid(pts[n - 1], pts[0])
  path.moveTo(start.x, start.y)
  for (let i = 0; i < n; i++) {
    const p = pts[i]
    const m = mid(p, pts[(i + 1) % n])
    path.quadraticCurveTo(p.x, p.y, m.x, m.y)
  }
  path.closePath()
  return path
}
