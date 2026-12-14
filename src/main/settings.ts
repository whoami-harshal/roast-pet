import { app } from 'electron'
import {
  DEFAULT_SETTINGS,
  PERSONALITIES,
  type PetMode,
  type PetSize,
  type PetTheme,
  type QuietHours,
  type Settings,
  type SettingsPatch,
  type SettingsView
} from '@shared/types'
import { getAiSettings, getClaudeApiKey, updateAiSettings } from './ai/settings'
import { applyAppearance, setSound, soundOn } from './pet-window'
import { loadState, updateState } from './store'

const MODES: PetMode[] = ['roast', 'reminder', 'coach', 'mixed']
const SIZES: PetSize[] = ['small', 'medium', 'large']
const THEMES: PetTheme[] = ['sky', 'mint', 'grape', 'peach', 'bubblegum', 'sunny']
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/

/** Launch on startup only makes sense for the installed app (in dev it would start a bare Electron). */
const loginItemsAvailable = (): boolean => app.isPackaged && process.platform !== 'linux'

type SettingsListener = (patch: SettingsPatch) => void
const listeners: SettingsListener[] = []
/** Lets main react to settings it owns (do not disturb, update checks) after they were saved. */
export function onSettingsChanged(fn: SettingsListener): void {
  listeners.push(fn)
}

export function getSettings(): Settings {
  const s = loadState()
  return {
    mode: s.mode ?? DEFAULT_SETTINGS.mode,
    personality: s.personality ?? DEFAULT_SETTINGS.personality,
    roastCooldownMinutes: s.roastCooldownMinutes ?? DEFAULT_SETTINGS.roastCooldownMinutes,
    soundOn: soundOn(),
    quietHours: { ...DEFAULT_SETTINGS.quietHours, ...s.quietHours },
    petSize: s.petSize ?? DEFAULT_SETTINGS.petSize,
    petTheme: s.petTheme ?? DEFAULT_SETTINGS.petTheme,
    launchOnStartup: loginItemsAvailable() ? app.getLoginItemSettings().openAtLogin : (s.launchOnStartup ?? false),
    petName: s.petName || DEFAULT_SETTINGS.petName,
    userName: s.userName ?? DEFAULT_SETTINGS.userName,
    reportEnabled: s.reportEnabled ?? DEFAULT_SETTINGS.reportEnabled,
    reportTime: s.reportTime ?? DEFAULT_SETTINGS.reportTime,
    dndFullscreen: s.dndFullscreen ?? DEFAULT_SETTINGS.dndFullscreen,
    autoUpdate: s.autoUpdate ?? DEFAULT_SETTINGS.autoUpdate,
    ai: getAiSettings()
  }
}

export function getSettingsView(): SettingsView {
  return {
    ...getSettings(),
    claudeKeySaved: getClaudeApiKey() !== null,
    launchOnStartupAvailable: loginItemsAvailable(),
    updatesAvailable: app.isPackaged,
    version: app.getVersion()
  }
}

/**
 * Apply a change from the settings window. Values are checked here (never trust the renderer),
 * and side effects happen right away: sound, the pet's look, the OS login item.
 */
export function updateSettings(patch: SettingsPatch): SettingsView {
  if (patch.mode !== undefined && MODES.includes(patch.mode)) updateState({ mode: patch.mode })
  if (patch.personality !== undefined) {
    const ok = patch.personality === 'mix' || PERSONALITIES.some((p) => p.id === patch.personality)
    if (ok) updateState({ personality: patch.personality })
  }
  if (typeof patch.roastCooldownMinutes === 'number') {
    updateState({ roastCooldownMinutes: Math.round(Math.min(120, Math.max(5, patch.roastCooldownMinutes))) })
  }
  if (typeof patch.soundOn === 'boolean') setSound(patch.soundOn)
  if (patch.quietHours) {
    const q: QuietHours = { ...getSettings().quietHours }
    if (typeof patch.quietHours.enabled === 'boolean') q.enabled = patch.quietHours.enabled
    if (patch.quietHours.from && TIME.test(patch.quietHours.from)) q.from = patch.quietHours.from
    if (patch.quietHours.to && TIME.test(patch.quietHours.to)) q.to = patch.quietHours.to
    updateState({ quietHours: q })
  }
  let look = false
  if (patch.petSize && SIZES.includes(patch.petSize)) {
    updateState({ petSize: patch.petSize })
    look = true
  }
  if (patch.petTheme && THEMES.includes(patch.petTheme)) {
    updateState({ petTheme: patch.petTheme })
    look = true
  }
  if (look) applyAppearance()
  if (typeof patch.launchOnStartup === 'boolean') {
    updateState({ launchOnStartup: patch.launchOnStartup })
    if (loginItemsAvailable()) app.setLoginItemSettings({ openAtLogin: patch.launchOnStartup })
  }
  if (typeof patch.petName === 'string') updateState({ petName: cleanName(patch.petName) || DEFAULT_SETTINGS.petName })
  if (typeof patch.userName === 'string') updateState({ userName: cleanName(patch.userName) })
  if (typeof patch.reportEnabled === 'boolean') updateState({ reportEnabled: patch.reportEnabled })
  if (patch.reportTime && TIME.test(patch.reportTime)) updateState({ reportTime: patch.reportTime })
  if (typeof patch.dndFullscreen === 'boolean') updateState({ dndFullscreen: patch.dndFullscreen })
  if (typeof patch.autoUpdate === 'boolean') updateState({ autoUpdate: patch.autoUpdate })
  if (patch.ai) {
    const ai = { ...patch.ai }
    // Cloud AI needs a key; without one, keep the previous provider.
    if (ai.provider === 'claude' && !getClaudeApiKey()) delete ai.provider
    if (ai.provider && !['off', 'ollama', 'claude'].includes(ai.provider)) delete ai.provider
    if (ai.language && !['english', 'hinglish', 'hindi'].includes(ai.language)) delete ai.language
    if (ai.intensity && !['mild', 'medium', 'spicy'].includes(ai.intensity)) delete ai.intensity
    if (ai.ollamaModel !== undefined) ai.ollamaModel = String(ai.ollamaModel).trim().slice(0, 100)
    if (ai.claudeModel !== undefined && !/^claude-[a-z0-9-]+$/.test(ai.claudeModel)) delete ai.claudeModel
    updateAiSettings(ai)
  }
  for (const fn of listeners) fn(patch)
  return getSettingsView()
}

/** Names: one line, no control characters, at most 24 characters. */
export function cleanName(name: string): string {
  return name
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
    .slice(0, 24)
}

export const minutesOf = (hhmm: string): number => {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + m
}

/** Is it quiet hours right now? Handles ranges past midnight (e.g. 23:00 to 08:00). */
export function inQuietHours(at = new Date()): boolean {
  const q = getSettings().quietHours
  if (!q.enabled) return false
  const now = at.getHours() * 60 + at.getMinutes()
  const from = minutesOf(q.from)
  const to = minutesOf(q.to)
  if (from === to) return false
  return from < to ? now >= from && now < to : now >= from || now < to
}

/** Snoozed from the tray? */
export function snoozedUntil(): number {
  const until = loadState().snoozeUntil ?? 0
  return until > Date.now() ? until : 0
}
