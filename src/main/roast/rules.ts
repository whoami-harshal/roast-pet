import { EventEmitter } from 'node:events'
import type { ActivitySample } from '../activity/tracker'

export type TriggerId =
  | 'distracted_long'
  | 'app_switching'
  | 'late_night'
  | 'welcome_back'
  | 'productive_session'
  | 'repeat_site'
  | 'poked'

export const TRIGGER_IDS: TriggerId[] = [
  'distracted_long',
  'app_switching',
  'late_night',
  'welcome_back',
  'productive_session',
  'repeat_site',
  'poked'
]

/** Values for the {placeholders} in lines. */
export interface TriggerVars {
  app?: string
  minutes?: number
  time?: string
  count?: number
}

export interface Trigger {
  id: TriggerId
  vars: TriggerVars
}

/** When the pet reacts. Tweak these to make it more or less chatty. */
export const RULES = {
  /** Continuous time on distracting apps/sites before a roast (and again every this many minutes). */
  distractedMinutes: 20,
  /** Time away from distractions that ends a distraction streak. */
  distractedResetSeconds: 120,
  /** App switches within the window that count as "switching too much". */
  switchWindowMinutes: 5,
  switchCount: 18,
  switchDistinctApps: 3,
  /** After a switching reaction, don't report switching again for this long (one burst = one trigger). */
  switchQuietMinutes: 15,
  /** "Still up" hours (local time, 24h): from 1:00 until 5:00. */
  lateNightFromHour: 1,
  lateNightUntilHour: 5,
  lateNightEveryMinutes: 60,
  /** A break at least this long gets a welcome back. */
  welcomeBackMinutes: 20,
  /** Productive streak that earns praise when it ends. */
  productiveMinutes: 45,
  /** Non-productive time allowed inside a productive streak (a quick look-up, a song change). */
  productiveBreakSeconds: 180,
  /** Opening the same distracting app/site this many times within the window. */
  repeatWindowMinutes: 30,
  repeatOpens: 4
}

const MAX_STEP_S = 15

/** Formats a local time like "1:10 AM". */
export function clockTime(at: number): string {
  return new Date(at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
}

/**
 * Watches the stream of activity samples and fires a Trigger when something worth reacting
 * to happens. It only decides *what happened*; the Roaster decides whether to say anything
 * (cooldowns, personality, snooze).
 */
export class RulesEngine extends EventEmitter<{ trigger: [Trigger] }> {
  private lastAt = 0
  private lastName: string | null = null

  // Distraction streak.
  private distracted = 0
  private distractedGap = 0
  private distractedNextAt = RULES.distractedMinutes * 60
  private distractedByApp = new Map<string, number>()

  // Productive streak.
  private productive = 0
  private productiveGap = 0
  private productiveByApp = new Map<string, number>()
  private praiseWhenBack: Trigger | null = null

  // App switching and repeat opens.
  private switches: { at: number; name: string }[] = []
  private switchQuietUntil = 0
  private opens = new Map<string, number[]>()

  private lastLateNightAt = 0

  onSample(s: ActivitySample): void {
    const dt = this.lastAt ? Math.min(MAX_STEP_S, Math.max(0, (s.at - this.lastAt) / 1000)) : 0
    this.lastAt = s.at
    const cur = s.away ? null : s.current

    this.trackDistraction(cur, dt)
    this.trackProductive(cur, dt, s.away)
    if (cur) {
      this.trackSwitching(cur.name, cur.category, s.at)
      this.checkLateNight(s.at)
    }
    // Private moments don't break a switch sequence, but don't count as an app either.
    if (cur) this.lastName = cur.name
    else if (!s.isPrivate) this.lastName = null
  }

  /** The user came back after `awaySeconds` (counted from when they were first seen as away). */
  onBack(awaySeconds: number, awayAfterSeconds: number): void {
    const minutes = Math.round((awaySeconds + awayAfterSeconds) / 60)
    if (this.praiseWhenBack) {
      // They finished a long focus session and then left: praise them now that they can see it.
      this.emit('trigger', this.praiseWhenBack)
      this.praiseWhenBack = null
      return
    }
    if (minutes >= RULES.welcomeBackMinutes) this.emit('trigger', { id: 'welcome_back', vars: { minutes } })
  }

  private trackDistraction(cur: ActivitySample['current'], dt: number): void {
    if (cur?.category === 'distracting') {
      this.distracted += dt
      this.distractedGap = 0
      this.distractedByApp.set(cur.name, (this.distractedByApp.get(cur.name) ?? 0) + dt)
      if (this.distracted >= this.distractedNextAt) {
        this.distractedNextAt += RULES.distractedMinutes * 60
        this.emit('trigger', {
          id: 'distracted_long',
          vars: { app: topApp(this.distractedByApp) ?? cur.name, minutes: Math.round(this.distracted / 60) }
        })
      }
      return
    }
    this.distractedGap += dt
    if (this.distractedGap >= RULES.distractedResetSeconds) {
      this.distracted = 0
      this.distractedNextAt = RULES.distractedMinutes * 60
      this.distractedByApp.clear()
    }
  }

  private trackProductive(cur: ActivitySample['current'], dt: number, away: boolean): void {
    if (cur?.category === 'productive') {
      this.productive += dt
      this.productiveGap = 0
      this.productiveByApp.set(cur.name, (this.productiveByApp.get(cur.name) ?? 0) + dt)
      return
    }
    if (this.productive === 0) return
    this.productiveGap += dt
    // Leaving the computer ends the session at once; anything else gets a short grace period.
    if (!away && this.productiveGap < RULES.productiveBreakSeconds) return

    const minutes = Math.round(this.productive / 60)
    if (minutes >= RULES.productiveMinutes) {
      const praise: Trigger = { id: 'productive_session', vars: { minutes, app: topApp(this.productiveByApp) } }
      if (away) this.praiseWhenBack = praise
      else this.emit('trigger', praise)
    }
    this.productive = 0
    this.productiveGap = 0
    this.productiveByApp.clear()
  }

  private trackSwitching(name: string, category: string, at: number): void {
    if (this.lastName === null || this.lastName === name) return

    const windowMs = RULES.switchWindowMinutes * 60_000
    this.switches.push({ at, name })
    this.switches = this.switches.filter((s) => at - s.at <= windowMs)
    const distinct = new Set(this.switches.map((s) => s.name)).size
    if (this.switches.length >= RULES.switchCount && distinct >= RULES.switchDistinctApps && at >= this.switchQuietUntil) {
      this.emit('trigger', { id: 'app_switching', vars: { count: this.switches.length } })
      this.switches = []
      this.switchQuietUntil = at + RULES.switchQuietMinutes * 60_000
    }

    if (category !== 'distracting') return
    const repeatMs = RULES.repeatWindowMinutes * 60_000
    const opens = (this.opens.get(name) ?? []).filter((t) => at - t <= repeatMs)
    opens.push(at)
    if (opens.length >= RULES.repeatOpens) {
      this.emit('trigger', { id: 'repeat_site', vars: { app: name, count: opens.length } })
      this.opens.delete(name)
    } else {
      this.opens.set(name, opens)
    }
  }

  private checkLateNight(at: number): void {
    const hour = new Date(at).getHours()
    if (hour < RULES.lateNightFromHour || hour >= RULES.lateNightUntilHour) return
    if (at - this.lastLateNightAt < RULES.lateNightEveryMinutes * 60_000) return
    this.lastLateNightAt = at
    this.emit('trigger', { id: 'late_night', vars: { time: clockTime(at) } })
  }
}

function topApp(byApp: Map<string, number>): string | undefined {
  let best: string | undefined
  let most = -1
  for (const [name, seconds] of byApp) {
    if (seconds > most) {
      most = seconds
      best = name
    }
  }
  return best
}
