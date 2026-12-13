import { EventEmitter } from 'node:events'
import { powerMonitor } from 'electron'
import type { Category } from '@shared/types'
import { classify, type Activity, type WindowInfo } from './classify'
import { getActivityConfig } from './config'
import { addUsage, closeActivityDb } from './db'
import { macPermissions } from './mac-permissions'

const SAMPLE_EVERY_MS = 5000
/** No mouse/keyboard for this long means the user is away (pet gets sleepy, time stops counting). */
export const AWAY_AFTER_S = 180
/** Watching a video without touching anything still counts, up to this long. */
const MEDIA_IDLE_LIMIT_S = 45 * 60
/** Never count more than this per sample (covers sleep/resume and slow samples). */
const MAX_SAMPLE_S = 15

/** One look at what the user is doing. Kept in memory only; the rules engine (Step 6) uses these. */
export interface ActivitySample {
  at: number
  /** null when nothing is recorded: no window, the pet itself, or a private (blocklisted) moment. */
  current: { name: string; kind: 'app' | 'site'; category: Category } | null
  isPrivate: boolean
  idleSeconds: number
  away: boolean
  /** Seconds added to today's totals for this sample. */
  counted: number
}

export interface TrackerEvents {
  sample: [ActivitySample]
  away: []
  back: [awaySeconds: number]
}

type ActiveWindowFn = (options?: { accessibilityPermission?: boolean; screenRecordingPermission?: boolean }) => Promise<
  { title: string; owner: { name: string; path: string }; url?: string } | undefined
>

/**
 * Looks at the active window every 5 seconds and adds the time to today's totals.
 * Window titles are only used in memory to work out the app/site, and are never stored.
 */
export class ActivityTracker extends EventEmitter<TrackerEvents> {
  private timer: NodeJS.Timeout | null = null
  private lastSampleAt = Date.now()
  private away = false
  private awaySince = 0
  private locked = false
  private activeWindow: ActiveWindowFn | null = null
  private failures = 0

  async start(): Promise<void> {
    if (this.timer) return
    try {
      // get-windows is an ES module; load it on demand.
      this.activeWindow = (await import('get-windows')).activeWindow as ActiveWindowFn
    } catch (err) {
      console.error('Activity tracking unavailable: could not load get-windows', err)
    }
    powerMonitor.on('lock-screen', () => (this.locked = true))
    powerMonitor.on('unlock-screen', () => (this.locked = false))
    powerMonitor.on('resume', () => (this.lastSampleAt = Date.now()))
    this.lastSampleAt = Date.now()
    this.timer = setInterval(() => void this.sample(), SAMPLE_EVERY_MS)
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
    closeActivityDb()
  }

  private async sample(): Promise<void> {
    const now = Date.now()
    const elapsed = Math.min(MAX_SAMPLE_S, Math.max(0, (now - this.lastSampleAt) / 1000))
    this.lastSampleAt = now

    const idleSeconds = powerMonitor.getSystemIdleTime()
    const away = this.locked || idleSeconds >= AWAY_AFTER_S
    this.updateAway(away, now)

    const activity = this.locked ? null : await this.readActivity()
    const current = activity && activity.kind !== 'private' ? activity : null

    // Count the time if the user is here, or if they're watching a video hands-off.
    const watching = current?.media === true && idleSeconds < MEDIA_IDLE_LIMIT_S && !this.locked
    const counted = current && (!away || watching) ? elapsed : 0
    if (current && counted > 0) addUsage(current, counted)

    this.emit('sample', {
      at: now,
      current: current ? { name: current.name, kind: current.kind, category: current.category } : null,
      isPrivate: activity?.kind === 'private',
      idleSeconds,
      away: away && !watching,
      counted
    })
  }

  private async readActivity(): Promise<Activity | null> {
    if (!this.activeWindow) return null
    try {
      const perms = macPermissions()
      const win = await this.activeWindow({
        // On macOS, only ask for what the user has already granted, so the OS doesn't pop up
        // permission prompts every 5 seconds. (We explain how to grant them separately.)
        screenRecordingPermission: perms.screenRecording,
        accessibilityPermission: perms.accessibility
      })
      this.failures = 0
      const info: WindowInfo | undefined = win
        ? { title: win.title, ownerName: win.owner.name, ownerPath: win.owner.path, url: win.url }
        : undefined
      return classify(info, getActivityConfig(), process.execPath)
    } catch (err) {
      if (this.failures++ === 0) console.error('Could not read the active window', err)
      return null
    }
  }

  private updateAway(away: boolean, now: number): void {
    if (away === this.away) return
    this.away = away
    if (away) {
      this.awaySince = now
      this.emit('away')
    } else {
      this.emit('back', Math.round((now - this.awaySince) / 1000))
    }
  }
}
