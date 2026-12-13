// Types shared between the main process, preload and renderers.

/** The pet's emotional state. Drives colour, face and animation. */
export type Mood = 'idle' | 'happy' | 'judging' | 'laughing' | 'angry' | 'sleepy'

/** IPC channel names, kept in one place so main and preload never drift apart. */
export const IPC = {
  openSettings: 'app:open-settings',
  getAppInfo: 'app:get-info'
} as const

export interface AppInfo {
  name: string
  version: string
  platform: string
}

/** The API the preload script exposes to renderers as `window.roastPet`. */
export interface RoastPetApi {
  openSettings: () => void
  getAppInfo: () => Promise<AppInfo>
}
