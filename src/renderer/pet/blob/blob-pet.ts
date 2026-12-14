import type { Accessory, Mood, PetTheme } from '@shared/types'
import { drawAccessories } from './accessories'
import { drawFace } from './face'
import { approach, clamp, css, easeInOutCubic, lerp, lerpHsl, rand, Spring } from './math'
import { DRAGGED_FACE, FACE_KEYS, MOODS, THEMES, type FaceParams, type Palette } from './moods'
import { Particles } from './particles'
import { SoftBody, smoothPath, type Point } from './softbody'

const GRAVITY = 1500 // px/s²
const PHYSICS_STEP = 1 / 120
const GROUND_PADDING = 14 // space under the pet for its shadow
const HOP_SPEED = 300 // walking hop: ~30px high, 0.4s in the air
const HOP_LENGTH = 34
const GIGGLES = ['hehe', 'hihi', 'teehee', '>w<', 'hehehe']

interface Walk {
  remaining: number
  dir: number
  phase: 'crouch' | 'air' | 'rest'
  timer: number
  speed: number
  onMove: (dx: number) => void
  onDone: () => void
}

/** Eyes drifting by a hair aren't worth extra frames. */
const lookMoving = (s: Spring): boolean => Math.abs(s.velocity) > 0.05 || Math.abs(s.target - s.value) > 0.04

const clonePalette = (p: Palette): Palette => ({ light: { ...p.light }, mid: { ...p.mid }, dark: { ...p.dark }, glow: { ...p.glow } })

/**
 * The Roast Pet: a jelly blob drawn entirely on a canvas.
 *
 * Coordinates passed in and out are window (CSS pixel) coordinates. The pet stands at the
 * bottom centre of the window; the space above is for hops, particles and speech bubbles.
 *
 * Control it with setMood(); everything else (blinking, breathing, wobbling) runs by itself.
 */
export class BlobPet {
  private width = 300
  private height = 300
  private readonly body = new SoftBody(30, 60, 54)
  private readonly particles = new Particles()
  private time = 0

  // Mood: `mood` is what shows now; it falls back to `baseMood` when a timed mood runs out.
  private baseMood: Mood = 'idle'
  private mood: Mood = 'idle'
  private moodUntil = 0

  // Current (blended) look. These ease toward the mood's targets every frame.
  private palette: Palette = clonePalette(MOODS.idle.palette)
  private face: FaceParams = { ...MOODS.idle.face }
  private glow = MOODS.idle.glow
  private breathRate = MOODS.idle.breathRate
  private breathDepth = MOODS.idle.breathDepth
  private puff = 1
  private shake = 0
  private settled = false

  // Motion.
  private readonly squash = new Spring(0, 210, 10) // + flatter, - taller
  private readonly tilt = new Spring(0, 90, 11)
  private readonly lookX = new Spring(0, 110, 15)
  private readonly lookY = new Spring(0, 110, 15)
  private lift = 0 // height above the ground
  private liftV = 0
  private breathPhase = 0
  private blink = 0
  private blinkT = -1
  private nextBlink = rand(2, 5)
  private spinT = -1
  private spinAngle = 0
  private giggleT = 0
  private dizzyT = 0
  private bounceTimer = 0
  private particleClock = 0
  private steamSide = 1
  private talk = 0 // mouth flap while speaking, decays to 0
  private thinkingT = -1 // seconds spent thinking, -1 = not thinking
  private sizeK = 1 // pet size setting; the whole pet is scaled around its feet
  private accessories = new Set<Accessory>()
  private attention = true // the cursor is near: breathe a little more smoothly
  private danceLeft = 0 // hops left in a dance
  private danceSide = 1

  // Interaction.
  private hovered = false
  private held = false
  private dragging = false
  private dragVX = 0
  private dragVY = 0
  private walk: Walk | null = null

  // ---------- Public API ----------

  /** Show a mood. With holdMs it lasts that long, then the pet returns to its base mood. */
  setMood(mood: Mood, holdMs?: number): void {
    this.mood = mood
    this.moodUntil = holdMs ? performance.now() + holdMs : 0
    this.settled = false
  }

  /** The mood the pet rests in when nothing else is going on (idle, or sleepy when you're away). */
  setBaseMood(mood: Mood): void {
    this.baseMood = mood
    if (!this.moodUntil) this.mood = mood
    this.settled = false
  }

  getMood(): Mood {
    return this.mood
  }

  /** End a timed mood early and go back to the base mood. */
  clearMood(): void {
    this.moodUntil = 0
    this.mood = this.baseMood
    this.settled = false
  }

  /** Size (1 = normal) and resting colour theme from the settings. */
  setAppearance(scale: number, theme: PetTheme): void {
    this.sizeK = clamp(scale, 0.5, 1.5)
    MOODS.idle.palette = THEMES[theme] ?? THEMES.sky
    this.settled = false
  }

  /** Whether the user is probably looking at the pet (cursor nearby). Only changes the calm frame rate. */
  setAttention(near: boolean): void {
    this.attention = near
  }

  /** Evolution accessories to wear. */
  setAccessories(items: Accessory[]): void {
    this.accessories = new Set(items)
    this.settled = false
  }

  /** Level up / achievement: a big happy jump in a burst of sparkles. */
  celebrate(): void {
    this.setMood('happy', 2500)
    this.lift = Math.max(this.lift, 0.01)
    this.liftV = 420
    this.squash.velocity -= 4
    const top = this.groundY - this.body.height
    for (let i = 0; i < 14; i++) this.particles.sparkle(this.width / 2 + rand(-70, 70), top + rand(-30, 40))
    this.particles.text(this.width / 2 + rand(-30, 30), top - 10, '★')
    this.settled = false
  }

  /** Shown again after being hidden: a small pop and a blink. */
  appear(): void {
    this.squash.velocity -= 5
    this.hop(240)
    this.blinkNow()
    this.settled = false
  }

  /** Hop from side to side a few times (music!). */
  dance(hops = 6): void {
    this.danceLeft = hops
    this.settled = false
  }

  /** Dizzy eyes for a while (after being shaken). */
  makeDizzy(seconds = 2.6): void {
    this.dizzyT = seconds
    this.squash.velocity += 5
    this.settled = false
  }

  /** First appearance: drops in from above, splat, and a shower of eggshell and sparkles. */
  hatch(): void {
    this.lift = 190
    this.liftV = 0
    this.settled = false
    const top = this.groundY - 230
    for (let i = 0; i < 10; i++) {
      this.particles.drop(this.width / 2 + rand(-30, 30), top + rand(0, 20), rand(-160, 160), rand(-200, -60), { h: 45, s: 70, l: 93 })
      this.particles.sparkle(this.width / 2 + rand(-60, 60), top + rand(-20, 50))
    }
  }

  /** Window point -> unscaled pet space (inverse of the size transform in draw). */
  private unscale(x: number, y: number): Point {
    const cx = this.width / 2
    const gy = this.groundY
    return { x: cx + (x - cx) / this.sizeK, y: gy + (y - gy) / this.sizeK }
  }

  /** Pondering while an AI line is written: the eyes look up and glance from side to side. */
  setThinking(on: boolean): void {
    if (on === this.thinkingT >= 0) return
    this.thinkingT = on ? 0 : -1
    if (!on) {
      this.lookX.target = 0
      this.lookY.target = 0
    }
    this.settled = false
  }

  /** Flap the mouth once (called as speech text appears). */
  speakPulse(): void {
    this.talk = 1
  }

  /** The outline colour of the mood the pet is in (or fading into), for matching UI like the bubble. */
  accentColor(): string {
    return css(MOODS[this.mood].palette.dark, 1)
  }

  /** Where the top of the pet's head is when resting, in window coordinates. */
  restingHeadY(): number {
    return this.groundY - this.body.height * this.puff * this.sizeK
  }

  resize(width: number, height: number): void {
    this.width = width
    this.height = height
  }

  /** Point the eyes at a spot (window coordinates; may be far outside the window). */
  lookAt(wx: number, wy: number): void {
    if (this.walk || this.dizzyT > 0 || this.thinkingT >= 0) return
    const { x, y } = this.unscale(wx, wy)
    const e = this.eyeCenter()
    const dx = x - e.x
    const dy = y - e.y
    const d = Math.hypot(dx, dy)
    const f = clamp(d / 160, 0, 1)
    const tx = d < 1 ? 0 : (dx / d) * f
    const ty = d < 1 ? 0 : (dy / d) * f
    // Far away, small cursor moves barely change where the eyes point. Move them only once the
    // direction has changed noticeably (like real eye saccades): far fewer frames to draw.
    const step = d > 220 ? 0.14 : 0.03
    if (Math.hypot(tx - this.lookX.target, ty - this.lookY.target) < step) return
    this.lookX.target = tx
    this.lookY.target = ty
  }

  hitTest(wx: number, wy: number): boolean {
    const { x, y } = this.unscale(wx, wy)
    const s = this.scales()
    const lx = (x - this.width / 2) / s.x
    const ly = (y - (this.groundY - this.lift)) / s.y
    const rx = this.body.width / 2 + 6
    const ry = this.body.height / 2 + 6
    return (lx / rx) ** 2 + ((ly + this.body.height / 2) / ry) ** 2 <= 1
  }

  setHovered(hovered: boolean): void {
    if (hovered && !this.hovered && !this.held) this.body.pushRadial(18)
    this.hovered = hovered
    this.settled = false
  }

  /** Single click: giggle and bounce. */
  poke(wx: number, wy: number): void {
    const { x, y } = this.unscale(wx, wy)
    this.giggleT = 0.9
    this.hop(260)
    this.body.pushRadial(-70, this.toBody(x, y), 0.5)
    this.particles.text(x, y - 18, GIGGLES[Math.floor(Math.random() * GIGGLES.length)])
    for (let i = 0; i < 3; i++) this.particles.sparkle(x + rand(-20, 20), y - rand(0, 20))
  }

  /** Double click: a full spin, then a moment of dizziness. */
  spin(): void {
    if (this.spinT >= 0) return
    this.spinT = 0
    this.giggleT = 0
    this.hop(320)
  }

  /** Mouse button pressed on the pet (may become a click or a drag). */
  press(wx: number, wy: number): void {
    const { x, y } = this.unscale(wx, wy)
    this.cancelWalk()
    this.held = true
    const p = this.toBody(x, y)
    this.body.grab(p.x, p.y)
    this.squash.velocity += 1.5
  }

  /** Being carried; (vx, vy) is the cursor velocity on screen in px/s. */
  dragMove(vx: number, vy: number): void {
    if (!this.held) return
    this.dragging = true
    this.dragVX = vx
    this.dragVY = vy
    this.lift = 0
    this.liftV = 0
    this.settled = false
  }

  /** Let go after a drag: splat, then reform. */
  drop(): void {
    const wasDragging = this.dragging
    this.release()
    if (!wasDragging) return
    this.squash.velocity += 9
    this.body.pushRadial(90)
    const top = this.groundY - this.body.height * 0.4
    for (let i = 0; i < 7; i++) {
      const side = i % 2 ? 1 : -1
      this.particles.drop(
        this.width / 2 + side * rand(20, 50),
        top + rand(0, 20),
        side * rand(60, 170),
        rand(-280, -120),
        this.palette.mid
      )
    }
  }

  /** Let go without having dragged (a click). */
  release(): void {
    this.held = false
    this.dragging = false
    this.dragVX = 0
    this.dragVY = 0
    this.body.release()
    this.settled = false
  }

  /** Hop along the bottom of the screen. onMove(dx) is called as the pet travels; move the window by dx. */
  walkBy(distance: number, dir: number, onMove: (dx: number) => void, onDone: () => void): void {
    if (this.held || this.walk) return onDone()
    this.walk = { remaining: distance, dir: Math.sign(dir) || 1, phase: 'crouch', timer: 0.14, speed: 0, onMove, onDone }
    this.squash.velocity += 2.5
  }

  cancelWalk(): void {
    const w = this.walk
    if (!w) return
    this.walk = null
    this.tilt.target = 0
    w.onDone()
  }

  get isWalking(): boolean {
    return this.walk !== null
  }

  /** True while busy with something the pet shouldn't be interrupted in (for autonomous behaviour). */
  get isBusy(): boolean {
    return this.held || this.walk !== null || this.spinT >= 0 || this.giggleT > 0 || this.lift > 0
  }

  /** A little hop in place (used when waking up or for fun). */
  hop(power: number): void {
    if (this.lift > 0 || this.liftV !== 0 || this.held) return
    this.liftV = power
    this.squash.velocity -= power * 0.012
  }

  /** A quick blink, e.g. when settling after a walk. */
  blinkNow(): void {
    if (this.blinkT < 0) this.blinkT = 0
  }

  /**
   * How many frames per second the pet needs right now. Every frame costs CPU and GPU (the
   * transparent window is recomposited each time), so only fast motion gets 60 fps.
   */
  frameRate(): number {
    const physics =
      this.held ||
      this.walk !== null ||
      this.spinT >= 0 ||
      this.lift > 0 ||
      this.liftV !== 0 ||
      this.giggleT > 0 ||
      this.dizzyT > 0 ||
      this.danceLeft > 0 ||
      this.mood === 'happy' ||
      this.squash.moving ||
      this.tilt.moving ||
      this.body.energy() > 0.02
    if (physics) return 60

    const gentle =
      !this.settled ||
      this.talk > 0 ||
      this.blinkT >= 0 ||
      this.shake > 0.05 ||
      this.particles.hasFast ||
      lookMoving(this.lookX) ||
      lookMoving(this.lookY)
    if (gentle) return 30

    // Only breathing and the slow ripple. Every frame of a transparent window costs several ms
    // of CPU, so calm breathing runs at a few frames per second (it is slow and subtle anyway).
    // Even fewer while the user works elsewhere on screen and isn't looking at the pet.
    if (this.mood === 'sleepy') return 3
    return this.attention ? 5 : 3
  }

  // ---------- Simulation ----------

  update(dt: number): void {
    this.time += dt
    if (this.moodUntil && performance.now() >= this.moodUntil) {
      this.moodUntil = 0
      this.mood = this.baseMood
      this.settled = false
    }

    this.updateDizzyLook()
    this.updateThinking(dt)
    this.updateFace(dt)
    this.updateBlink(dt)
    this.updateTimers(dt)
    this.updateWalk(dt)
    this.updateDrag(dt)
    this.spawnParticles(dt)

    this.breathPhase += dt * this.breathRate

    for (let left = dt; left > 1e-6; left -= PHYSICS_STEP) {
      const h = Math.min(PHYSICS_STEP, left)
      this.body.step(h)
      this.squash.step(h)
      this.tilt.step(h)
      this.lookX.step(h)
      this.lookY.step(h)
      this.stepHop(h)
    }

    this.particles.update(dt, this.groundY)
  }

  private updateDizzyLook(): void {
    if (this.dizzyT > 0) {
      this.lookX.target = Math.cos(this.time * 10) * 0.75
      this.lookY.target = Math.sin(this.time * 10) * 0.75
    }
  }

  private updateThinking(dt: number): void {
    if (this.thinkingT < 0) return
    this.thinkingT += dt
    // Look up, switching sides every 1.4 s ("hmm... hmm..."). Only the switches need frames.
    const side = Math.floor(this.thinkingT / 1.4) % 2 === 0 ? 1 : -1
    this.lookX.target = side * 0.5
    this.lookY.target = -0.8
  }

  private updateFace(dt: number): void {
    const effective: Mood = this.giggleT > 0 ? 'laughing' : this.mood
    const style = MOODS[effective]
    const target: FaceParams = { ...style.face }
    if (this.dragging) Object.assign(target, DRAGGED_FACE)
    else if (this.hovered && !this.held && effective !== 'laughing' && effective !== 'sleepy') {
      target.eyeScale += 0.06
      target.browY -= 2.5
      target.lidTop = Math.max(0, target.lidTop - 0.15)
    }

    if (this.talk > 0) {
      // Talking: the mouth opens and closes with the text.
      this.talk = Math.max(0, this.talk - dt * 7)
      target.mouthOpen = Math.max(target.mouthOpen, 0.12 + this.talk * 0.5)
      target.mouthWidth = Math.max(target.mouthWidth, 7)
    }

    const k = approach(this.talk > 0 ? 18 : 9, dt)
    let change = 0
    for (const key of FACE_KEYS) {
      const next = lerp(this.face[key], target[key], k)
      change = Math.max(change, Math.abs(next - this.face[key]))
      this.face[key] = next
    }

    const kc = approach(5, dt)
    const pal = MOODS[this.mood].palette
    for (const key of ['light', 'mid', 'dark', 'glow'] as const) {
      const before = this.palette[key]
      const next = lerpHsl(before, pal[key], kc)
      change = Math.max(change, Math.abs(next.l - before.l), Math.abs(next.h - before.h) / 10)
      this.palette[key] = next
    }

    this.glow = lerp(this.glow, MOODS[this.mood].glow, kc)
    this.breathRate = lerp(this.breathRate, style.breathRate, kc)
    this.breathDepth = lerp(this.breathDepth, style.breathDepth, kc)
    this.puff = lerp(this.puff, style.puff, approach(6, dt))
    this.shake = lerp(this.shake, style.shake, approach(10, dt))
    this.settled = change < 0.004
  }

  private updateBlink(dt: number): void {
    this.nextBlink -= dt
    if (this.blinkT < 0 && this.nextBlink <= 0) {
      this.blinkT = 0
      this.nextBlink = this.mood === 'sleepy' ? rand(3, 6) : Math.random() < 0.15 ? 0.3 : rand(2.2, 5.5)
    }
    if (this.blinkT >= 0) {
      this.blinkT += dt
      const p = this.blinkT / (this.mood === 'sleepy' ? 0.4 : 0.17)
      this.blink = p < 0.5 ? p * 2 : Math.max(0, 2 - p * 2)
      if (p >= 1) {
        this.blinkT = -1
        this.blink = 0
      }
    }
  }

  private updateTimers(dt: number): void {
    if (this.giggleT > 0) this.giggleT = Math.max(0, this.giggleT - dt)
    if (this.dizzyT > 0) {
      this.dizzyT = Math.max(0, this.dizzyT - dt)
      if (this.dizzyT === 0) {
        this.lookX.target = 0
        this.lookY.target = 0
      }
    }

    if (this.spinT >= 0) {
      this.spinT += dt / 0.8
      this.spinAngle = easeInOutCubic(Math.min(1, this.spinT)) * Math.PI * 2
      if (this.spinT >= 1) {
        this.spinT = -1
        this.spinAngle = 0
        this.dizzyT = 1.3
        this.squash.velocity += 4
      }
    }

    const grounded = this.lift === 0 && this.liftV === 0
    // Dancing: hop and lean left, right, left...
    if (this.danceLeft > 0 && grounded && !this.held && !this.walk) {
      this.danceLeft--
      this.danceSide = -this.danceSide
      this.tilt.target = this.danceLeft > 0 ? this.danceSide * 0.2 : 0
      if (this.danceLeft > 0) this.hop(rand(220, 260))
    }
    // Happy: little bounces on the spot.
    if (this.mood === 'happy' && grounded && !this.held && !this.walk) {
      this.bounceTimer -= dt
      if (this.bounceTimer <= 0) {
        this.hop(rand(190, 250))
        this.bounceTimer = rand(0.45, 0.8)
      }
    }
  }

  private updateWalk(dt: number): void {
    const w = this.walk
    if (!w) return
    this.lookX.target = w.dir * 0.8
    this.lookY.target = 0.1
    const grounded = this.lift === 0 && this.liftV === 0
    switch (w.phase) {
      case 'crouch':
        w.timer -= dt
        if (w.timer <= 0) {
          w.phase = 'air'
          const airTime = (2 * HOP_SPEED) / GRAVITY
          w.speed = Math.min(w.remaining, HOP_LENGTH) / airTime
          this.hop(HOP_SPEED)
          this.tilt.target = w.dir * 0.09
        }
        break
      case 'air':
        if (grounded) {
          w.phase = 'rest'
          w.timer = 0.16
          this.tilt.target = 0
        } else {
          const dx = Math.min(w.remaining, w.speed * dt)
          w.remaining -= dx
          if (dx > 0) w.onMove(dx * w.dir)
        }
        break
      case 'rest':
        w.timer -= dt
        if (w.timer > 0) break
        if (w.remaining <= 1) {
          // Arrived: sit down with a contented squish.
          this.walk = null
          this.lookX.target = 0
          this.lookY.target = 0
          this.squash.velocity += 3
          this.blinkNow()
          w.onDone()
        } else {
          w.phase = 'crouch'
          w.timer = 0.1
          this.squash.velocity += 2
        }
        break
    }
  }

  private updateDrag(dt: number): void {
    if (!this.held) {
      this.squash.target = 0
      if (!this.walk) this.tilt.target = 0
      return
    }
    // Cursor velocity fades if no new pointer events arrive (the cursor stopped).
    const fade = Math.exp(-dt * 10)
    this.dragVX *= fade
    this.dragVY *= fade
    this.body.setLag(
      clamp(-this.dragVX * 0.03, -30, 30),
      clamp(-this.dragVY * 0.03, -30, 30) + (this.dragging ? 7 : 0)
    )
    this.squash.target = this.dragging ? -0.07 : 0
    this.tilt.target = this.dragging ? clamp(-this.dragVX * 0.0006, -0.35, 0.35) : 0
  }

  private spawnParticles(dt: number): void {
    this.particleClock += dt
    const s = this.scales()
    const top = this.groundY - this.lift - this.body.height * s.y
    const cx = this.width / 2
    const halfW = (this.body.width / 2) * s.x
    switch (this.mood) {
      case 'angry':
        if (this.particleClock >= 0.11) {
          this.particleClock = 0
          this.steamSide = -this.steamSide
          this.particles.steam(cx + this.steamSide * halfW * 0.55, top + 14, this.steamSide)
        }
        break
      case 'sleepy':
        if (this.particleClock >= 1.8) {
          this.particleClock = 0
          this.particles.zzz(cx + halfW * 0.45, top - 2)
        }
        break
      case 'sad':
        if (this.particleClock >= 2.4) {
          this.particleClock = 0
          const side = Math.random() < 0.5 ? -1 : 1
          const eyeY = this.groundY - this.lift - this.body.height * 0.5 * s.y
          this.particles.drop(cx + side * 24 * s.x, eyeY + 12, side * rand(5, 15), rand(10, 30), { h: 205, s: 90, l: 78 })
        }
        break
      case 'happy':
      case 'laughing':
        if (this.particleClock >= (this.mood === 'happy' ? 0.6 : 0.35)) {
          this.particleClock = 0
          this.particles.sparkle(cx + rand(-halfW, halfW), top + rand(-10, 20))
        }
        break
      default:
        this.particleClock = 0
    }
  }

  private stepHop(h: number): void {
    if (this.lift <= 0 && this.liftV === 0) return
    this.liftV -= GRAVITY * h
    this.lift += this.liftV * h
    if (this.lift <= 0) {
      const impact = -this.liftV
      this.lift = 0
      this.liftV = 0
      this.squash.velocity += impact * 0.02
      this.body.pushRadial(impact * 0.05)
    }
  }

  // ---------- Geometry ----------

  private get groundY(): number {
    return this.height - GROUND_PADDING
  }

  private scales(): { x: number; y: number } {
    const breath = Math.sin(this.breathPhase * Math.PI * 2) * this.breathDepth
    // Clamped: many kicks in a row (spammed clicks or commands) must never flip the body inside out.
    const sq = clamp(this.squash.value + breath, -0.45, 0.45)
    return { x: (1 + sq * 0.9) * this.puff, y: (1 - sq) * this.puff }
  }

  private eyeCenter(): Point {
    return { x: this.width / 2, y: this.groundY - this.lift - this.body.height * 0.5 * this.puff }
  }

  /** Window point -> body coordinates (ignoring rotation; good enough for grabs and pokes). */
  private toBody(x: number, y: number): Point {
    const s = this.scales()
    return { x: (x - this.width / 2) / s.x, y: (y - (this.groundY - this.lift)) / s.y }
  }

  // ---------- Drawing ----------

  draw(ctx: CanvasRenderingContext2D): void {
    ctx.clearRect(0, 0, this.width, this.height)
    ctx.save()
    if (this.sizeK !== 1) {
      // Pet size setting: scale everything around the point between its feet.
      ctx.translate(this.width / 2, this.groundY)
      ctx.scale(this.sizeK, this.sizeK)
      ctx.translate(-this.width / 2, -this.groundY)
    }
    this.drawScene(ctx)
    ctx.restore()
  }

  private drawScene(ctx: CanvasRenderingContext2D): void {
    const s = this.scales()
    const shakeX = this.shake > 0.01 ? Math.sin(this.time * 40) * this.shake + Math.sin(this.time * 23) * this.shake * 0.4 : 0
    const ax = this.width / 2 + shakeX
    const gy = this.groundY
    const h = this.body.height

    // Contact shadow: shrinks and fades as the pet leaves the ground.
    const near = clamp(1 - this.lift / 90, 0.3, 1)
    ctx.fillStyle = css(this.palette.dark, 0.3 * near)
    ctx.beginPath()
    ctx.ellipse(ax, gy + 1, this.body.width * 0.46 * s.x * near, 6 * near, 0, 0, Math.PI * 2)
    ctx.fill()

    ctx.save()
    ctx.translate(ax, gy - this.lift)
    ctx.rotate(this.tilt.value)
    if (this.spinAngle) {
      ctx.translate(0, (-h / 2) * s.y)
      ctx.rotate(this.spinAngle)
      ctx.translate(0, (h / 2) * s.y)
    }
    ctx.scale(s.x, s.y)

    const path = smoothPath(this.body.outline(this.time, 1.1))
    this.drawBody(ctx, path)

    const core = this.body.core()
    const faceAt = {
      cx: core.x + this.lookX.value * 4,
      eyeY: -h * 0.5 + core.y + this.lookY.value * 3,
      lookX: this.lookX.value,
      lookY: this.lookY.value,
      blink: this.blink
    }
    drawFace(ctx, this.face, faceAt, this.palette)
    drawAccessories(ctx, this.accessories, { h, rx: this.body.width / 2, cx: faceAt.cx, eyeY: faceAt.eyeY, time: this.time })
    ctx.restore()

    this.particles.draw(ctx, this.palette)
  }

  private drawBody(ctx: CanvasRenderingContext2D, path: Path2D): void {
    const { light, mid, dark, glow } = this.palette
    const h = this.body.height
    const rx = this.body.width / 2

    // Outer glow: a soft gradient halo (much cheaper than a canvas shadow blur every frame).
    const halo = ctx.createRadialGradient(0, -h * 0.45, rx * 0.5, 0, -h * 0.45, rx * 1.45)
    halo.addColorStop(0, css(glow, 0.5 * this.glow))
    halo.addColorStop(0.55, css(glow, 0.16 * this.glow))
    halo.addColorStop(1, css(glow, 0))
    ctx.fillStyle = halo
    ctx.beginPath()
    ctx.ellipse(0, -h * 0.45, rx * 1.45, h * 0.95, 0, 0, Math.PI * 2)
    ctx.fill()

    // Body: lit from the top left, slightly see-through.
    const g = ctx.createRadialGradient(-rx * 0.35, -h * 0.78, 3, 0, -h * 0.42, rx * 1.3)
    g.addColorStop(0, css(light, 0.97))
    g.addColorStop(0.5, css(mid, 0.93))
    g.addColorStop(1, css(dark, 0.96))
    ctx.fillStyle = g
    ctx.fill(path)

    ctx.save()
    ctx.clip(path)
    // Light glowing through the jelly near the bottom.
    const sub = ctx.createRadialGradient(0, -h * 0.12, 2, 0, -h * 0.12, rx * 0.95)
    sub.addColorStop(0, css(light, 0.38))
    sub.addColorStop(1, css(light, 0))
    ctx.fillStyle = sub
    ctx.fillRect(-rx * 1.5, -h * 1.5, rx * 3, h * 2)
    // Soft inner rim.
    ctx.lineWidth = 7
    ctx.strokeStyle = css(light, 0.25)
    ctx.stroke(path)
    ctx.restore()

    ctx.lineWidth = 1.3
    ctx.strokeStyle = css(dark, 0.4)
    ctx.stroke(path)

    // Glossy highlights.
    ctx.save()
    ctx.translate(-rx * 0.45, -h * 0.8)
    ctx.rotate(-0.6)
    ctx.scale(1, 0.45)
    const gloss = ctx.createRadialGradient(0, 0, 0, 0, 0, rx * 0.34)
    gloss.addColorStop(0, 'rgba(255, 255, 255, 0.85)')
    gloss.addColorStop(1, 'rgba(255, 255, 255, 0)')
    ctx.fillStyle = gloss
    ctx.beginPath()
    ctx.arc(0, 0, rx * 0.34, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()

    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)'
    ctx.beginPath()
    ctx.arc(-rx * 0.68, -h * 0.6, 2.2, 0, Math.PI * 2)
    ctx.fill()

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)'
    ctx.lineWidth = 2.5
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.ellipse(0, -h * 0.5, rx * 0.8, h * 0.42, 0, Math.PI * 0.08, Math.PI * 0.36)
    ctx.stroke()
  }
}
