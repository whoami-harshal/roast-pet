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

/**
 * Soft synthesized "blip" sounds for speech. Generated with Web Audio, so there are no sound
 * files. The audio device is released when quiet, so it costs nothing between sentences.
 */
export class Blipper {
  enabled = true
  private ctx: AudioContext | null = null
  private suspendTimer: ReturnType<typeof setTimeout> | null = null

  blip(mood: Mood): void {
    if (!this.enabled) return
    try {
      this.ctx ??= new AudioContext()
      const ctx = this.ctx
      if (ctx.state === 'suspended') void ctx.resume()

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

      // Let the audio thread sleep once we've been quiet for a bit.
      if (this.suspendTimer) clearTimeout(this.suspendTimer)
      this.suspendTimer = setTimeout(() => void this.ctx?.suspend(), 1500)
    } catch {
      // No audio device or audio blocked: speech works fine without sound.
    }
  }
}
