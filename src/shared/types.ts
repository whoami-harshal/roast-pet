// Types shared between the main process, preload and renderers.

/** The pet's emotional state. Drives colour, face and animation. */
export type Mood = 'idle' | 'happy' | 'judging' | 'laughing' | 'angry' | 'sleepy' | 'sad'

/**
 * Size of the transparent pet window, in device-independent pixels.
 * The pet sits near the bottom; the space above it is reserved for speech bubbles.
 * The window is click-through everywhere except over the pet itself.
 */
export const PET_WINDOW = { width: 300, height: 300 } as const

/** IPC channel names, kept in one place so main and preload never drift apart. */
export const IPC = {
  openSettings: 'app:open-settings',
  getAppInfo: 'app:get-info',
  petSetInteractive: 'pet:set-interactive',
  petDragStart: 'pet:drag-start',
  petDragEnd: 'pet:drag-end',
  petContextMenu: 'pet:context-menu',
  petCursor: 'pet:cursor',
  petCommand: 'pet:command',
  petGetPlacement: 'pet:get-placement',
  petMoveTo: 'pet:move-to',
  petMoveEnd: 'pet:move-end',
  petPoked: 'pet:poked',
  activityTodaySummary: 'activity:today-summary',
  petReminderAction: 'pet:reminder-action',
  settingsGet: 'settings:get',
  settingsUpdate: 'settings:update',
  settingsSetApiKey: 'settings:set-api-key',
  aiOllamaStatus: 'ai:ollama-status',
  aiTest: 'ai:test',
  activityConfigGet: 'activity-config:get',
  activityConfigSave: 'activity-config:save',
  remindersGet: 'reminders:get',
  remindersSave: 'reminders:save',
  dataOverview: 'data:overview',
  dataDeleteAll: 'data:delete-all',
  progressGet: 'progress:get',
  progressSetWorn: 'progress:set-worn',
  reportGet: 'report:get',
  reportOpen: 'report:open',
  reportSave: 'report:save',
  reportCopy: 'report:copy',
  onboardingFinish: 'onboarding:finish',
  showFolder: 'app:show-folder'
} as const

/** Global cursor position, relative to the pet window's top-left corner (may be outside it). */
export interface CursorPoint {
  x: number
  y: number
}

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

/** Where the pet window is, and the usable area of the screen it is on (excludes taskbar/dock). */
export interface PetPlacement {
  window: Rect
  workArea: Rect
}

/** Instructions from the main process to the pet. */
export type PetCommand =
  | { type: 'mood'; mood: Mood; holdMs?: number }
  | { type: 'userIdle'; idle: boolean }
  | { type: 'walk' }
  /** Speak in a bubble. mood shows while talking; afterMood briefly after (e.g. laughing after a roast). */
  | { type: 'say'; text: string; mood?: Mood; afterMood?: Mood }
  | { type: 'sound'; enabled: boolean }
  /** Show (or stop) the "thinking" animation while an AI line is being written. */
  | { type: 'thinking'; on: boolean }
  /** Pet size multiplier and colour theme. */
  | { type: 'appearance'; scale: number; theme: PetTheme }
  /** A reminder bubble with "Done" and "Snooze" buttons. */
  | { type: 'reminder'; id: string; text: string; mood?: Mood }
  /** Accessories the pet wears (unlocked by levelling up and not taken off in settings). */
  | { type: 'accessories'; items: Accessory[] }
  /** Jump for joy with a burst of sparkles (level up, achievement). */
  | { type: 'celebrate' }
  /** A little hop dance (music). */
  | { type: 'dance' }
  /** Dizzy eyes for a moment (after being shaken). */
  | { type: 'dizzy' }
  /** First appearance: drops in from above after hatching. */
  | { type: 'hatch' }
  /** Shown again (tray or after do-not-disturb): a little pop. */
  | { type: 'appear' }

// ---------- Roasting ----------

export type Personality = 'savage' | 'wholesome' | 'desi_mom' | 'gym_bro' | 'professor'

export const PERSONALITIES: { id: Personality; label: string }[] = [
  { id: 'savage', label: 'Savage' },
  { id: 'wholesome', label: 'Wholesome' },
  { id: 'desi_mom', label: 'Desi Mom' },
  { id: 'gym_bro', label: 'Gym Bro' },
  { id: 'professor', label: 'Disappointed Professor' }
]

// ---------- Settings ----------

/** What the pet is for: roasting, reminders only, gentle focus coaching, or all of it. */
export type PetMode = 'roast' | 'reminder' | 'coach' | 'mixed'
export type PetSize = 'small' | 'medium' | 'large'
export type PetTheme = 'sky' | 'mint' | 'grape' | 'peach' | 'bubblegum' | 'sunny'

export const PET_SCALE: Record<PetSize, number> = { small: 0.8, medium: 1, large: 1.18 }

/** No roasts (and no repeating reminders) between these local times, e.g. 23:00 to 08:00. */
export interface QuietHours {
  enabled: boolean
  /** "HH:MM", 24h. */
  from: string
  to: string
}

export interface Settings {
  mode: PetMode
  personality: Personality | 'mix'
  /** At most one roast per this many minutes. */
  roastCooldownMinutes: number
  soundOn: boolean
  quietHours: QuietHours
  petSize: PetSize
  petTheme: PetTheme
  launchOnStartup: boolean
  /** What the pet is called and what it calls you (local only, never sent to an AI). */
  petName: string
  userName: string
  /** The daily Roast Report card, shown at reportTime ("HH:MM"). */
  reportEnabled: boolean
  reportTime: string
  /** Do not disturb: hide and stay quiet while a fullscreen game or video is running. */
  dndFullscreen: boolean
  /** Ask GitHub every few hours whether a new version exists (installed app only). */
  autoUpdate: boolean
  ai: AiSettings
}

export const DEFAULT_SETTINGS: Omit<Settings, 'ai' | 'launchOnStartup'> = {
  mode: 'mixed',
  personality: 'mix',
  roastCooldownMinutes: 15,
  soundOn: true,
  quietHours: { enabled: false, from: '23:00', to: '08:00' },
  petSize: 'medium',
  petTheme: 'sky',
  petName: 'Blobby',
  userName: '',
  reportEnabled: true,
  reportTime: '21:00',
  dndFullscreen: true,
  autoUpdate: true
}

/** Settings plus read-only facts the settings window shows. */
export interface SettingsView extends Settings {
  claudeKeySaved: boolean
  /** false in development builds: launch on startup only applies to the installed app. */
  launchOnStartupAvailable: boolean
  /** Update checks only work in the installed app. */
  updatesAvailable: boolean
  version: string
}

/** A settings change. `ai` and `quietHours` may be partial. */
export type SettingsPatch = Partial<Omit<Settings, 'ai' | 'quietHours'>> & {
  ai?: Partial<AiSettings>
  quietHours?: Partial<QuietHours>
}

export interface OllamaInfo {
  running: boolean
  models: string[]
}

// ---------- Progress: XP, evolution, streaks, achievements ----------

export type Accessory = 'glasses' | 'headphones' | 'chai' | 'crown'

/** Evolution: each accessory unlocks at a level, and the pet gets a new title. */
export const EVOLUTION: { accessory: Accessory; level: number; emoji: string; label: string; stage: string }[] = [
  { accessory: 'glasses', level: 3, emoji: '🤓', label: 'Glasses', stage: 'Smart Blob' },
  { accessory: 'headphones', level: 5, emoji: '🎧', label: 'Headphones', stage: 'Vibe Blob' },
  { accessory: 'chai', level: 8, emoji: '☕', label: 'Chai cup', stage: 'Chai Blob' },
  { accessory: 'crown', level: 12, emoji: '👑', label: 'Crown', stage: 'Royal Blob' }
]

/** Total XP needed to reach a level (level 1 = 0 XP). One XP per productive minute. */
export const xpForLevel = (level: number): number => 30 * level * (level - 1)

export const stageFor = (level: number): string =>
  [...EVOLUTION].reverse().find((e) => level >= e.level)?.stage ?? 'Baby Blob'

export interface AchievementView {
  id: string
  emoji: string
  title: string
  desc: string
  /** Hidden until unlocked. */
  secret: boolean
  /** When it was unlocked (ms), or undefined. */
  unlockedAt?: number
}

export interface ProgressView {
  level: number
  xp: number
  /** XP where the current level started and where the next one begins. */
  levelStartXp: number
  nextLevelXp: number
  stage: string
  accessories: { id: Accessory; emoji: string; label: string; level: number; unlocked: boolean; worn: boolean }[]
  streak: { count: number; best: number; productiveMinutesToday: number; goalMinutes: number }
  achievements: AchievementView[]
}

// ---------- Daily Roast Report ----------

export interface ReportData {
  /** YYYY-MM-DD */
  day: string
  petName: string
  userName: string
  totalSeconds: number
  byCategory: Record<Category, number>
  top: { name: string; category: Category; seconds: number }[]
  /** 0..100, or null if there is too little data. */
  score: number | null
  scoreLabel: string
  title: string
  bestRoast: string | null
  level: number
  stage: string
  accessories: Accessory[]
  theme: PetTheme
  streak: number
  achievementsToday: { emoji: string; title: string }[]
}

// ---------- Onboarding ----------

export interface OnboardingResult {
  petName: string
  userName: string
  personality: Personality | 'mix'
}

// ---------- Reminders ----------

export interface Reminder {
  id: string
  text: string
  /** once: at a date and time. interval: every N minutes. daily: every day at a time. */
  repeat: 'once' | 'interval' | 'daily'
  /** once: timestamp (ms). */
  at?: number
  /** interval: minutes between reminders. */
  everyMinutes?: number
  /** daily: "HH:MM". */
  time?: string
  enabled: boolean
  /** When it is due next (ms). Set by main. */
  nextAt: number
}

// ---------- What the pet knows ----------

export interface DataOverview {
  /** Total tracked time per day, newest first (at most 30 days are kept). */
  days: { day: string; totalSeconds: number }[]
  today: DaySummary
  /** Exactly what an AI would be sent right now (only used if AI roasts are on). */
  aiPreview: string
  aiProvider: AiProvider
  /** Where the files live on this computer. */
  folder: string
  reminderCount: number
}

// ---------- AI roasts ----------

/** Where AI lines come from. 'off' = pre-written lines only. Cloud ('claude') is opt-in. */
export type AiProvider = 'off' | 'ollama' | 'claude'
export type RoastLanguage = 'english' | 'hinglish' | 'hindi'
export type RoastIntensity = 'mild' | 'medium' | 'spicy'

export interface AiSettings {
  provider: AiProvider
  /** Ollama model name, e.g. "llama3.2:3b". */
  ollamaModel: string
  /** Claude model id. */
  claudeModel: string
  language: RoastLanguage
  intensity: RoastIntensity
}

export const DEFAULT_AI_SETTINGS: AiSettings = {
  provider: 'ollama',
  ollamaModel: 'llama3.2:3b',
  claudeModel: 'claude-opus-5-5',
  language: 'hinglish',
  intensity: 'medium'
}

// ---------- Activity tracking ----------

export type Category = 'productive' | 'distracting' | 'neutral'

/**
 * Which apps and sites count as productive or distracting, plus the privacy blocklist.
 * Matching is case-insensitive and whole-word (see main/activity/classify.ts).
 */
export interface AppRule {
  name: string
  match: string[]
  category: Category
}

export interface SiteRule {
  name: string
  match: string[]
  category: Category
  /** Video/streaming: keep counting even with no mouse/keyboard input (you're watching). */
  media?: boolean
}

export interface ActivityConfig {
  version: 1
  apps: AppRule[]
  sites: SiteRule[]
  /** Apps whose window titles are read to work out which website is open. */
  browsers: string[]
  privacy: {
    /** Never recorded at all, not even the name. */
    blockedApps: string[]
    /** If any of these words appear in a window title, that moment is not recorded. */
    blockedKeywords: string[]
  }
}

/** Time spent in one app or website on one day. Only names and durations are ever stored. */
export interface UsageEntry {
  name: string
  kind: 'app' | 'site'
  category: Category
  seconds: number
}

export interface DaySummary {
  /** Local date, YYYY-MM-DD. */
  day: string
  totalSeconds: number
  byCategory: Record<Category, number>
  /** Biggest first. */
  entries: UsageEntry[]
}

export interface AppInfo {
  name: string
  version: string
  platform: string
}

/** The API the preload script exposes to renderers as `window.roastPet`. */
export interface RoastPetApi {
  openSettings: () => void
  getAppInfo: () => Promise<AppInfo>
  /** true while the cursor is over the pet: the window takes mouse clicks. false: clicks pass through. */
  setInteractive: (interactive: boolean) => void
  /** Start moving the pet window with the cursor (main process follows the cursor until dragEnd). */
  dragStart: () => void
  dragEnd: () => void
  showContextMenu: () => void
  /** Called whenever the cursor moves anywhere on screen. Returns an unsubscribe function. */
  onCursor: (callback: (point: CursorPoint) => void) => () => void
  onCommand: (callback: (command: PetCommand) => void) => () => void
  getPlacement: () => Promise<PetPlacement>
  /** Move the pet window (used while it walks). Ignored while the user is dragging it. */
  moveTo: (x: number, y: number) => void
  /** Finished moving: main settles the pet on screen and saves the position. */
  moveEnd: () => void
  /** The user triple-clicked the pet: main replies with a line. */
  poked: () => void
  /** Today's screen time per app/site and category (local data only). */
  getTodaySummary: () => Promise<DaySummary>
  /** Pet: the user tapped a button in a reminder bubble. */
  reminderAction: (id: string, action: 'done' | 'snooze') => void

  // Settings window
  getSettings: () => Promise<SettingsView>
  updateSettings: (patch: SettingsPatch) => Promise<SettingsView>
  /** Save (or with '' remove) the cloud API key. It is encrypted on this device and never shown again. */
  setClaudeKey: (key: string) => Promise<boolean>
  getOllamaStatus: () => Promise<OllamaInfo>
  /** Make the pet say one AI line now (to try the settings). */
  testAi: () => Promise<{ text: string; source: 'ai' | 'library' }>
  getActivityConfig: () => Promise<ActivityConfig>
  saveActivityConfig: (config: ActivityConfig) => Promise<void>
  getReminders: () => Promise<Reminder[]>
  /** Replace the whole list; main fills in nextAt and returns it. */
  saveReminders: (reminders: Reminder[]) => Promise<Reminder[]>
  getDataOverview: () => Promise<DataOverview>
  /** Erase all tracked activity (app/site times). */
  deleteAllData: () => Promise<void>

  // Progress, report, onboarding
  getProgress: () => Promise<ProgressView>
  /** Put an unlocked accessory on or take it off. */
  setAccessoryWorn: (id: Accessory, worn: boolean) => Promise<ProgressView>
  /** Today's Roast Report (or the day the report window was opened for). */
  getReport: () => Promise<ReportData>
  openReport: () => void
  /** Save the rendered card (PNG data URL) with a save dialog. Resolves to true if saved. */
  saveReport: (pngDataUrl: string) => Promise<boolean>
  copyReport: (pngDataUrl: string) => Promise<boolean>
  finishOnboarding: (result: OnboardingResult) => void
  /** Open the data folder or the log folder in Explorer / Finder. */
  showFolder: (which: 'data' | 'logs') => void
}
