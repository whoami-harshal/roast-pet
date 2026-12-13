import type { Mood } from '@shared/types'
import type { Hsl } from './math'

export interface Palette {
  light: Hsl
  mid: Hsl
  dark: Hsl
  glow: Hsl
}

/** Every number here is blended smoothly when the mood changes. */
export interface FaceParams {
  /** Upper eyelid: 0 open, 1 closed. */
  lidTop: number
  /** Lower eyelid pushed up (smiling or squinting eyes): 0..1. */
  lidBottom: number
  /** Tilts the upper lids so the inner corners drop (angry): 0..1. */
  lidTilt: number
  /** Brow height offset in px (negative = raised). */
  browY: number
  /** Brows slanting down toward the nose (angry, positive) or drooping outward (sad, negative). */
  browTilt: number
  /** Raises the right brow and lowers the left one (the "really?" look). */
  browAsym: number
  /** -1 frown .. 1 big smile. */
  mouthCurve: number
  /** 0 closed .. 1 wide open. */
  mouthOpen: number
  /** Half-width of the mouth in px. */
  mouthWidth: number
  /** Lifts one corner of the mouth (smirk). */
  mouthSkew: number
  /** Cheek blush strength 0..1. */
  blush: number
  /** Eye size multiplier. */
  eyeScale: number
  /** Shape of closed eyes: 1 happy "^", -1 sleepy "u". */
  closedArc: number
}

export interface MoodStyle {
  palette: Palette
  face: FaceParams
  /** Strength of the glow around the body, 0..1. */
  glow: number
  /** Breaths per second. */
  breathRate: number
  /** How much breathing squashes the body. */
  breathDepth: number
  /** Overall size multiplier (angry puffs up). */
  puff: number
  /** Side-to-side shake amplitude in px. */
  shake: number
}

const c = (h: number, s: number, l: number): Hsl => ({ h, s, l })

export const MOODS: Record<Mood, MoodStyle> = {
  idle: {
    palette: { light: c(200, 100, 88), mid: c(208, 95, 66), dark: c(222, 78, 44), glow: c(205, 100, 66) },
    face: {
      lidTop: 0.06, lidBottom: 0, lidTilt: 0, browY: 0, browTilt: 0, browAsym: 0,
      mouthCurve: 0.45, mouthOpen: 0, mouthWidth: 10, mouthSkew: 0, blush: 0.3, eyeScale: 1, closedArc: -0.3
    },
    glow: 0.7, breathRate: 0.3, breathDepth: 0.025, puff: 1, shake: 0
  },
  happy: {
    palette: { light: c(130, 90, 86), mid: c(142, 66, 55), dark: c(158, 70, 30), glow: c(130, 85, 60) },
    face: {
      lidTop: 0, lidBottom: 0.24, lidTilt: 0, browY: -4, browTilt: -0.15, browAsym: 0,
      mouthCurve: 1, mouthOpen: 0.45, mouthWidth: 13, mouthSkew: 0, blush: 0.75, eyeScale: 1.04, closedArc: 1
    },
    glow: 1, breathRate: 0.45, breathDepth: 0.03, puff: 1, shake: 0
  },
  judging: {
    palette: { light: c(276, 92, 88), mid: c(272, 64, 63), dark: c(262, 56, 38), glow: c(280, 80, 68) },
    face: {
      lidTop: 0.5, lidBottom: 0.24, lidTilt: 0, browY: 1, browTilt: 0, browAsym: 1,
      mouthCurve: -0.15, mouthOpen: 0, mouthWidth: 8, mouthSkew: 0.85, blush: 0, eyeScale: 0.95, closedArc: -0.3
    },
    glow: 0.65, breathRate: 0.25, breathDepth: 0.02, puff: 1, shake: 0
  },
  laughing: {
    palette: { light: c(50, 100, 86), mid: c(42, 96, 60), dark: c(28, 88, 44), glow: c(45, 100, 62) },
    face: {
      lidTop: 1, lidBottom: 0, lidTilt: 0, browY: -5, browTilt: -0.2, browAsym: 0,
      mouthCurve: 1, mouthOpen: 1, mouthWidth: 14, mouthSkew: 0, blush: 0.9, eyeScale: 1, closedArc: 1
    },
    glow: 1, breathRate: 0.6, breathDepth: 0.03, puff: 1, shake: 2.2
  },
  angry: {
    palette: { light: c(6, 100, 86), mid: c(0, 86, 60), dark: c(352, 76, 37), glow: c(0, 100, 60) },
    face: {
      lidTop: 0.3, lidBottom: 0.1, lidTilt: 1, browY: 3, browTilt: 1, browAsym: 0,
      mouthCurve: -0.9, mouthOpen: 0.3, mouthWidth: 11, mouthSkew: 0, blush: 0, eyeScale: 0.92, closedArc: -0.3
    },
    glow: 1, breathRate: 0.7, breathDepth: 0.035, puff: 1.08, shake: 0.8
  },
  sleepy: {
    palette: { light: c(222, 38, 72), mid: c(226, 30, 50), dark: c(232, 36, 30), glow: c(225, 45, 52) },
    face: {
      lidTop: 0.74, lidBottom: 0.05, lidTilt: 0, browY: 2, browTilt: -0.4, browAsym: 0,
      mouthCurve: 0, mouthOpen: 0.22, mouthWidth: 4.5, mouthSkew: 0, blush: 0.15, eyeScale: 0.95, closedArc: -1
    },
    glow: 0.25, breathRate: 0.16, breathDepth: 0.04, puff: 1, shake: 0
  }
}

/** Surprised "wheee" face while being carried around. */
export const DRAGGED_FACE: Partial<FaceParams> = {
  lidTop: 0, lidBottom: 0, lidTilt: 0, browY: -6, browTilt: -0.2, browAsym: 0,
  mouthCurve: 0, mouthOpen: 0.5, mouthWidth: 5.5, mouthSkew: 0, eyeScale: 1.14
}

export const FACE_KEYS = Object.keys(MOODS.idle.face) as (keyof FaceParams)[]
