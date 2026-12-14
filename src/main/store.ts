import { app } from 'electron'
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { AiSettings, PetMode, PetSize, PetTheme, Personality, QuietHours, Reminder } from '@shared/types'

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
    console.error('Failed to save state', err)
  }
}
