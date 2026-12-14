import type { Mood } from '@shared/types'

/** Base pitch of the talking blip per mood (Hz): grumpy low, giddy high. */
const PITCH: Record<Mood, number> = {
  idle: 560,
  happy: 660,
  judging: 470,
  laughing: 720,
  angry: 380,
  sleepy: 320,
  sad: 300
}

/** Little sound effects: [start Hz, end Hz, seconds, delay] per note. Quiet on purpose. */
export type Effect = 'pop' | 'boing' | 'squish' | 'tada' | 'sad'
const EFFECTS: Record<Effect, { type: OscillatorType; gain: number; notes: [number, number, number, number][] }> = {
  pop: { type: 'sine', gain: 0.07, notes: [[380, 920, 0.11, 0]] },
  boing: { type: 'triangle', gain: 0.05, notes: [[320, 560, 0.08, 0], [560, 360, 0.1, 0.08]] },
  squish: { type: 'sine', gain: 0.06, notes: [[240, 110, 0.13, 0]] },
  tada: { type: 'triangle', gain: 0.045, notes: [[660, 660, 0.07, 0], [830, 830, 0.07, 0.08], [990, 1000, 0.16, 0.16]] },
  sad: { type: 'sine', gain: 0.04, notes: [[440, 400, 0.22, 0], [392, 300, 0.4, 0.24]] }
}

/**
 * Soft synthesized "blip" sounds for speech. Generated with Web Audio, so there are no sound
 * files. The audio device is released when quiet, so it costs nothing between sentences.
 */
export class Blipper {
  enabled = true
  private ctx: AudioContext | null = null
  private suspendTimer: ReturnType<typeof setTimeout> | null = null

  /** A short sound effect (appear, click, drop, celebrate, sad). */
  effect(kind: Effect): void {
    const fx = EFFECTS[kind]
    const ctx = this.context()
    if (!ctx) return
    for (const [from, to, dur, delay] of fx.notes) {
      const t = ctx.currentTime + 0.005 + delay
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = fx.type
      osc.frequency.setValueAtTime(from, t)
      osc.frequency.exponentialRampToValueAtTime(to, t + dur)
      gain.gain.setValueAtTime(0.0001, t)
      gain.gain.exponentialRampToValueAtTime(fx.gain, t + 0.01)
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur)
      osc.connect(gain).connect(ctx.destination)
      osc.start(t)
      osc.stop(t + dur + 0.02)
    }
    this.sleepSoon(2500)
  }

  /** The audio context, woken up (null if muted or no audio device). */
  private context(): AudioContext | null {
    if (!this.enabled) return null
    try {
      this.ctx ??= new AudioContext()
      if (this.ctx.state === 'suspended') void this.ctx.resume()
      return this.ctx
    } catch {
      return null
    }
  }

  /** Let the audio thread sleep once we've been quiet for a bit. */
  private sleepSoon(ms: number): void {
    if (this.suspendTimer) clearTimeout(this.suspendTimer)
    this.suspendTimer = setTimeout(() => void this.ctx?.suspend(), ms)
  }

  blip(mood: Mood): void {
    const ctx = this.context()
    if (!ctx) return
    try {

      const t = ctx.currentTime + 0.005
      const f = PITCH[mood] * (0.92 + Math.random() * 0.16)
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(f, t)
      osc.frequency.exponentialRampToValueAtTime(f * 1.22, t + 0.045)
      gain.gain.setValueAtTime(0.0001, t)
      gain.gain.exponentialRampToValueAtTime(0.055, t + 0.006)
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.065)
      osc.connect(gain).connect(ctx.destination)
      osc.start(t)
      osc.stop(t + 0.07)

      this.sleepSoon(1500)
    } catch {
      // No audio device or audio blocked: speech works fine without sound.
    }
  }
}
