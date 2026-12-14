import { PERSONALITIES, type Mood, type Personality, type PetMode } from '@shared/types'
import { loadState } from '../store'
import { fillLine, moodFor, pickLine, type LineLibrary } from './lines'
import library from './lines.json'
import { clockTime, type Trigger, type TriggerId, type TriggerVars } from './rules'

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
  source: 'ai' | 'library'
}

export interface RoasterDeps {
  say: (text: string, mood: Mood, afterMood?: Mood) => void
  /** Show or hide the pet's thinking animation. */
  thinking: (on: boolean) => void
  /** Ask the AI for a line (null = use a pre-written one). Optional: without it, library only. */
  generate?: (
    trigger: TriggerId,
    vars: TriggerVars,
    personality: Personality,
    time: string,
    thinking: (on: boolean) => void,
    coach: boolean
  ) => Promise<string | null>
  /** The pet's mode from settings (default 'mixed'). */
  mode?: () => PetMode
  /** Extra reasons to stay quiet: quiet hours, pet hidden, snoozed. */
  mayInterrupt?: () => boolean
  /** Called with every line said (for the daily report). */
  onSaid?: (reaction: Reaction) => void
}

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
  /** A line is being written (AI can take a few seconds); new triggers are dropped meanwhile. */
  private busy = false
  private readonly recent = new Map<TriggerId, string[]>()
  /** Today's reactions, newest last (for the daily report in Step 9). */
  readonly history: Reaction[] = []

  constructor(private readonly deps: RoasterDeps) {}

  /** Stay quiet until the given time (snooze, quiet hours). */
  pauseUntil(at: number): void {
    this.pausedUntil = at
  }

  /**
   * React to a trigger. `force` skips cooldowns and pauses (for testing). Returns true if the
   * pet is going to say something (an AI line may take a few seconds to arrive).
   */
  react(trigger: Trigger, force = false): boolean {
    const now = Date.now()
    if (this.busy) return false
    if (!force && !this.allowed(trigger.id, now)) return false

    const coach = this.mode() === 'coach'
    // Focus coach: kind nudges instead of roasts (wholesome lines, a coach persona for AI).
    const personality = coach ? 'wholesome' : this.personality()
    // Count the reaction now, so triggers arriving while the AI writes don't pile up.
    if (trigger.id === 'poked') this.lastPokeAt = now
    else {
      this.lastAnyAt = now
      if (NICE.includes(trigger.id)) this.lastNiceAt = now
      else this.lastRoastAt = now
    }
    this.busy = true
    void this.speak(trigger, personality, now, coach).finally(() => (this.busy = false))
    return true
  }

  /** Say a line for a trigger right now, ignoring cooldowns and mode (settings "Try it" button). */
  async test(trigger: Trigger): Promise<Reaction | null> {
    if (this.busy) return null
    this.busy = true
    try {
      const coach = this.mode() === 'coach'
      return await this.speak(trigger, coach ? 'wholesome' : this.personality(), Date.now(), coach)
    } finally {
      this.busy = false
    }
  }

  /**
   * Say something that isn't a roast (easter egg, achievement, level up) if the pet may talk now.
   * It shares the 90 s gap with roasts so the pet never chatters. `always` skips the gap and mode
   * (for things the user just did, like shaking the pet), but still respects hidden/snoozed/quiet.
   */
  saySpecial(text: string, mood: Mood, afterMood?: Mood, always = false): boolean {
    const now = Date.now()
    if (this.busy || now < this.pausedUntil) return false
    if (this.deps.mayInterrupt && !this.deps.mayInterrupt()) return false
    if (!always && (this.mode() === 'reminder' || now - this.lastAnyAt < MIN_GAP_MS)) return false
    this.lastAnyAt = now
    this.deps.say(text, mood, afterMood)
    return true
  }

  /** Forget today's reactions (with "delete all data"). */
  clearHistory(): void {
    this.history.length = 0
  }

  private async speak(trigger: Trigger, personality: Personality, at: number, coach: boolean): Promise<Reaction | null> {
    let text: string | null = null
    let source: Reaction['source'] = 'ai'
    try {
      text = (await this.deps.generate?.(trigger.id, trigger.vars, personality, clockTime(at), this.deps.thinking, coach)) ??
        null
    } catch {
      text = null // never let an AI problem cost the user their roast
    }
    if (!text) {
      source = 'library'
      text = this.libraryLine(trigger, personality)
    }
    if (!text) return null
    const { mood, afterMood } = moodFor(trigger.id, personality)
    this.deps.say(text, mood, afterMood)
    const reaction: Reaction = { at, trigger: trigger.id, personality, text, source }
    this.remember(reaction)
    return reaction
  }

  private libraryLine(trigger: Trigger, personality: Personality): string | null {
    const lines = LINES[trigger.id]?.[personality]
    if (!lines?.length) return null
    const recent = this.recent.get(trigger.id) ?? []
    this.recent.set(trigger.id, recent)
    return fillLine(pickLine(lines, recent), trigger.vars)
  }

  private allowed(id: TriggerId, now: number): boolean {
    if (id === 'poked') return now - this.lastPokeAt >= POKE_COOLDOWN_MS
    if (now < this.pausedUntil) return false
    if (this.deps.mayInterrupt && !this.deps.mayInterrupt()) return false
    // Reminder buddy: no unprompted comments at all, only reminders (and replies to pokes).
    if (this.mode() === 'reminder') return false
    if (now - this.lastAnyAt < MIN_GAP_MS) return false
    if (NICE.includes(id)) return now - this.lastNiceAt >= NICE_COOLDOWN_MIN * 60_000
    const cooldown = loadState().roastCooldownMinutes ?? DEFAULT_ROAST_COOLDOWN_MIN
    return now - this.lastRoastAt >= cooldown * 60_000
  }

  private mode(): PetMode {
    return this.deps.mode?.() ?? 'mixed'
  }

  /** The personality to use now. With 'mix' it's random; gentle intensity leaves out the savage one. */
  personality(): Personality {
    const chosen = loadState().personality ?? 'mix'
    if (chosen !== 'mix') return chosen
    const gentle = (loadState().ai?.intensity ?? 'medium') === 'mild'
    const pool = PERSONALITIES.filter((p) => !(gentle && p.id === 'savage'))
    return pool[Math.floor(Math.random() * pool.length)].id
  }

  private remember(reaction: Reaction): void {
    const today = new Date().toDateString()
    while (this.history.length && new Date(this.history[0].at).toDateString() !== today) this.history.shift()
    this.history.push(reaction)
    if (this.history.length > 200) this.history.shift()
    this.deps.onSaid?.(reaction)
  }
}
