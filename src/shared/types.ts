// Types shared between the main process, preload and renderers.

/** The pet's emotional state. Drives colour, face and animation. */
export type Mood = 'idle' | 'happy' | 'judging' | 'laughing' | 'angry' | 'sleepy'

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
  activityTodaySummary: 'activity:today-summary'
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

// ---------- Roasting ----------

export type Personality = 'savage' | 'wholesome' | 'desi_mom' | 'gym_bro' | 'professor'

export const PERSONALITIES: { id: Personality; label: string }[] = [
  { id: 'savage', label: 'Savage' },
  { id: 'wholesome', label: 'Wholesome' },
  { id: 'desi_mom', label: 'Desi Mom' },
  { id: 'gym_bro', label: 'Gym Bro' },
  { id: 'professor', label: 'Disappointed Professor' }
]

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
}
