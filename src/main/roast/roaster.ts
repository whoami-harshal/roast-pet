import { PERSONALITIES, type Mood, type Personality } from '@shared/types'
import { loadState } from '../store'
import { fillLine, moodFor, pickLine, type LineLibrary } from './lines'
import library from './lines.json'
import type { Trigger, TriggerId } from './rules'

const LINES = library as unknown as LineLibrary

export const DEFAULT_ROAST_COOLDOWN_MIN = 15
/** Nice things (praise, welcome back) have their own, shorter cooldown. */
const NICE_COOLDOWN_MIN = 10
/** Never two reactions closer than this, whatever they are (except pokes). */
const MIN_GAP_MS = 90_000
const POKE_COOLDOWN_MS = 4000

const NICE: TriggerId[] = ['welcome_back', 'productive_session']

export interface Reaction {
  at: number
  trigger: TriggerId
  personality: Personality
  text: string
}

type Say = (text: string, mood: Mood, afterMood?: Mood) => void

/**
 * Decides whether to speak when a trigger fires, then picks and says a line.
 * Rate limits: max one roast per cooldown (default 15 min), nice things at most every 10 min,
 * and at least 90 s between any two reactions. Pokes (the user clicking the pet) only have a
 * tiny cooldown because the user asked for them.
 */
export class Roaster {
  private lastRoastAt = 0
  private lastNiceAt = 0
  private lastAnyAt = 0
  private lastPokeAt = 0
  private pausedUntil = 0
  private readonly recent = new Map<TriggerId, string[]>()
  /** Today's reactions, newest last (for the daily report in Step 9). */
  readonly history: Reaction[] = []

  constructor(private readonly say: Say) {}

  /** Stay quiet until the given time (snooze, quiet hours). */
  pauseUntil(at: number): void {
    this.pausedUntil = at
  }

  /** React to a trigger. `force` skips cooldowns and pauses (for testing). Returns true if it spoke. */
  react(trigger: Trigger, force = false): boolean {
    const now = Date.now()
    if (!force && !this.allowed(trigger.id, now)) return false

    const personality = this.personality()
    const lines = LINES[trigger.id]?.[personality]
    if (!lines?.length) return false
    const recent = this.recent.get(trigger.id) ?? []
    this.recent.set(trigger.id, recent)
    const text = fillLine(pickLine(lines, recent), trigger.vars)
    const { mood, afterMood } = moodFor(trigger.id, personality)
    this.say(text, mood, afterMood)

    if (trigger.id === 'poked') this.lastPokeAt = now
    else {
      this.lastAnyAt = now
      if (NICE.includes(trigger.id)) this.lastNiceAt = now
      else this.lastRoastAt = now
    }
    this.remember({ at: now, trigger: trigger.id, personality, text })
    return true
  }

  private allowed(id: TriggerId, now: number): boolean {
    if (id === 'poked') return now - this.lastPokeAt >= POKE_COOLDOWN_MS
    if (now < this.pausedUntil) return false
    if (now - this.lastAnyAt < MIN_GAP_MS) return false
    if (NICE.includes(id)) return now - this.lastNiceAt >= NICE_COOLDOWN_MIN * 60_000
    const cooldown = loadState().roastCooldownMinutes ?? DEFAULT_ROAST_COOLDOWN_MIN
    return now - this.lastRoastAt >= cooldown * 60_000
  }

  private personality(): Personality {
    const chosen = loadState().personality ?? 'mix'
    if (chosen !== 'mix') return chosen
    return PERSONALITIES[Math.floor(Math.random() * PERSONALITIES.length)].id
  }

  private remember(reaction: Reaction): void {
    const today = new Date().toDateString()
    while (this.history.length && new Date(this.history[0].at).toDateString() !== today) this.history.shift()
    this.history.push(reaction)
    if (this.history.length > 200) this.history.shift()
  }
}
