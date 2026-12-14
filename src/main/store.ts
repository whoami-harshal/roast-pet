import { app } from 'electron'
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Accessory, AiSettings, PetMode, PetSize, PetTheme, Personality, QuietHours, Reminder } from '@shared/types'
import { log } from './log'

/** XP, streak and achievements (see main/progress). */
export interface ProgressState {
  xp: number
  /** Productive seconds not yet turned into XP. */
  xpSeconds: number
  streak: { count: number; best: number; lastDay: string }
  /** Achievement id -> unlocked at (ms). */
  achievements: Record<string, number>
  /** Lifetime counters for achievements. */
  pokes: number
  remindersDone: number
  /** Accessories the user took off. */
  hidden: Accessory[]
}

/** Lines the pet said today (for "best roast of the day" on the report). */
export interface SaidLine {
  text: string
  trigger: string
  source: 'ai' | 'library'
}

/** Small app state persisted as JSON in the userData folder. Never leaves the device. */
export interface AppState {
  petPosition?: { x: number; y: number }
  /** Speech blips and other sounds. Defaults to on. */
  soundOn?: boolean
  /** Who the pet is. 'mix' picks a different personality each time. */
  personality?: Personality | 'mix'
  /** Minimum minutes between roasts. */
  roastCooldownMinutes?: number
  mode?: PetMode
  quietHours?: QuietHours
  petSize?: PetSize
  petTheme?: PetTheme
  /** The user's wish; the OS login item is only set in the installed app. */
  launchOnStartup?: boolean
  /** Pet hidden from the tray menu. */
  petHidden?: boolean
  /** Snoozed (no roasts, reminders wait) until this time (ms). */
  snoozeUntil?: number
  reminders?: Reminder[]
  /** AI roast settings (missing fields use DEFAULT_AI_SETTINGS). */
  ai?: Partial<AiSettings>
  /** The user's cloud API key, encrypted with the OS keychain (safeStorage), base64. */
  claudeKeyEncrypted?: string
  /** Finished the first-launch onboarding (egg hatching). */
  onboarded?: boolean
  /** When the pet hatched (ms): its birthday. */
  hatchedAt?: number
  petName?: string
  userName?: string
  reportEnabled?: boolean
  reportTime?: string
  dndFullscreen?: boolean
  autoUpdate?: boolean
  /** Day (YYYY-MM-DD) the report was last shown automatically. */
  lastReportDay?: string
  progress?: ProgressState
  /** Today's lines, for the report. Cleared each day. */
  saidToday?: { day: string; lines: SaidLine[] }
  /** Easter eggs already shown, key -> day (each at most once a day). */
  eggsShown?: Record<string, string>
  /** Date string of the last time the macOS permission help was shown (at most once a day). */
  macPermissionHelpShown?: string
}

const file = (): string => join(app.getPath('userData'), 'state.json')

let cache: AppState | null = null

export function loadState(): AppState {
  if (cache) return cache
  try {
    cache = existsSync(file()) ? (JSON.parse(readFileSync(file(), 'utf8')) as AppState) : {}
  } catch {
    cache = {} // Corrupt file: start fresh rather than crash.
  }
  return cache
}

export function updateState(patch: Partial<AppState>): void {
  cache = { ...loadState(), ...patch }
  try {
    // Write to a temp file then rename, so a crash mid-write can't corrupt the state.
    const tmp = `${file()}.tmp`
    writeFileSync(tmp, JSON.stringify(cache, null, 2))
    renameSync(tmp, file())
  } catch (err) {
    log.error('Failed to save state', err)
  }
}
