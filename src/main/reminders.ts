import { randomUUID } from 'node:crypto'
import type { Reminder } from '@shared/types'
import { loadState, updateState } from './store'

const CHECK_EVERY_MS = 30_000
const SNOOZE_MS = 10 * 60_000
/** A one-time reminder that was shown but not answered comes back after this long. */
const NAG_AFTER_MS = 10 * 60_000
const MAX_REMINDERS = 50

export interface ReminderHost {
  /** May the pet speak now? (not hidden, not snoozed, user at the computer) */
  canDeliver: (r: Reminder) => boolean
  deliver: (r: Reminder) => void
}

const timeToday = (hhmm: string, from: Date): number => {
  const [h, m] = hhmm.split(':').map(Number)
  const d = new Date(from)
  d.setHours(h, m, 0, 0)
  return d.getTime()
}

/** When a reminder is due next, counting from `now`. */
function nextOccurrence(r: Reminder, now: number): number {
  switch (r.repeat) {
    case 'once':
      return r.at ?? now
    case 'interval':
      return now + Math.max(5, r.everyMinutes ?? 60) * 60_000
    case 'daily': {
      const today = timeToday(r.time ?? '09:00', new Date(now))
      return today > now ? today : today + 24 * 60 * 60_000
    }
  }
}

/** Check and clean a reminder list from the settings window (never trust the renderer). */
function sanitize(list: Reminder[], previous: Reminder[]): Reminder[] {
  const now = Date.now()
  const out: Reminder[] = []
  for (const r of list.slice(0, MAX_REMINDERS)) {
    const text = String(r.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 120)
    if (!text || !['once', 'interval', 'daily'].includes(r.repeat)) continue
    const clean: Reminder = {
      id: typeof r.id === 'string' && r.id ? r.id.slice(0, 64) : randomUUID(),
      text,
      repeat: r.repeat,
      enabled: r.enabled !== false,
      nextAt: 0
    }
    if (r.repeat === 'once') {
      if (typeof r.at !== 'number' || !Number.isFinite(r.at)) continue
      clean.at = r.at
    } else if (r.repeat === 'interval') {
      clean.everyMinutes = Math.round(Math.min(24 * 60, Math.max(5, Number(r.everyMinutes) || 60)))
    } else {
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(r.time ?? '')) continue
      clean.time = r.time
    }
    // Keep the schedule of reminders that didn't change; restart the ones that did.
    const old = previous.find((p) => p.id === clean.id)
    const same =
      old && old.repeat === clean.repeat && old.at === clean.at && old.everyMinutes === clean.everyMinutes && old.time === clean.time
    clean.nextAt = same && old.nextAt ? old.nextAt : nextOccurrence(clean, now)
    out.push(clean)
  }
  return out
}

/**
 * Delivers the user's reminders. Checks twice a minute (a trivial amount of work). A reminder
 * that comes due while the pet can't speak (hidden, snoozed, user away) waits until it can.
 */
export class Reminders {
  private timer: ReturnType<typeof setInterval> | null = null

  constructor(private readonly host: ReminderHost) {}

  list(): Reminder[] {
    return loadState().reminders ?? []
  }

  save(list: Reminder[]): Reminder[] {
    const clean = sanitize(Array.isArray(list) ? list : [], this.list())
    updateState({ reminders: clean })
    return clean
  }

  start(): void {
    this.timer ??= setInterval(() => this.check(), CHECK_EVERY_MS)
    setTimeout(() => this.check(), 5000)
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
  }

  /** Deliver at most one due reminder per check, so they don't pile up in the bubble. */
  check(): void {
    const now = Date.now()
    const due = this.list()
      .filter((r) => r.enabled && r.nextAt <= now)
      .sort((a, b) => a.nextAt - b.nextAt)[0]
    if (!due || !this.host.canDeliver(due)) return
    // Schedule the next time first: once-reminders nag until answered, repeating ones move on.
    this.update(due.id, (r) => ({ ...r, nextAt: r.repeat === 'once' ? now + NAG_AFTER_MS : nextOccurrence(r, now) }))
    this.host.deliver(due)
  }

  /** The user answered a reminder bubble. Returns the reminder, if it still exists. */
  answer(id: string, action: 'done' | 'snooze'): Reminder | undefined {
    const now = Date.now()
    return this.update(id, (r) => {
      if (action === 'snooze') return { ...r, nextAt: now + SNOOZE_MS }
      if (r.repeat === 'once') return { ...r, enabled: false }
      return r // repeating: already scheduled for next time
    })
  }

  private update(id: string, change: (r: Reminder) => Reminder): Reminder | undefined {
    let found: Reminder | undefined
    const list = this.list().map((r) => (r.id === id ? (found = change(r)) : r))
    if (found) updateState({ reminders: list })
    return found
  }
}
