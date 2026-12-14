import { app, shell } from 'electron'
import electronUpdater, { type UpdateInfo } from 'electron-updater'
import { log } from './log'

/**
 * Auto-update from GitHub Releases (publish settings in electron-builder.yml).
 *
 * - Windows: the new version downloads quietly and installs when the app quits (or on "Restart to update").
 * - macOS: unsigned builds can't install updates themselves (Squirrel.Mac needs a real signature),
 *   so the pet just points to the download page.
 *
 * Privacy: a check only asks GitHub for the latest release. Nothing about the user is sent.
 * Only runs in the installed app, and only while "Check for updates" is on in settings.
 */

const RELEASES_URL = 'https://github.com/whoami-harshal/roast-pet/releases/latest'
const FIRST_CHECK_MS = 60_000
const CHECK_EVERY_MS = 6 * 60 * 60_000

export type UpdateState =
  | { kind: 'idle' }
  | { kind: 'checking' }
  | { kind: 'downloading'; version: string }
  | { kind: 'ready'; version: string } // Windows: downloaded, installs on restart
  | { kind: 'available'; version: string } // macOS: download it from the website

export interface UpdaterHooks {
  /** The menu shows the state: refresh it. */
  changed: () => void
  /** Let the pet tell the user. `now`: the user just asked (tray), so say it right away. */
  say: (text: string, now: boolean) => void
}

const { autoUpdater } = electronUpdater
const selfInstall = process.platform === 'win32'

let state: UpdateState = { kind: 'idle' }
let hooks: UpdaterHooks | null = null
let timer: NodeJS.Timeout | null = null
let manual = false
let announced = ''

export const updateState = (): UpdateState => state
export const updatesAvailable = (): boolean => app.isPackaged

function set(next: UpdateState): void {
  state = next
  hooks?.changed()
}

export function initUpdater(h: UpdaterHooks): void {
  hooks = h
  if (!app.isPackaged) return
  // Errors are logged once, briefly, by the 'error' handler below (the updater's own error
  // messages include full HTTP headers and cookies).
  autoUpdater.logger = {
    info: (m?: unknown) => log.info(`Updater: ${firstLine(m)}`),
    warn: (m?: unknown) => log.warn(`Updater: ${firstLine(m)}`),
    error: () => undefined,
    debug: () => undefined
  }
  autoUpdater.autoDownload = selfInstall
  autoUpdater.autoInstallOnAppQuit = selfInstall

  autoUpdater.on('checking-for-update', () => set({ kind: 'checking' }))
  autoUpdater.on('update-not-available', () => {
    set({ kind: 'idle' })
    if (manual) hooks?.say(`You already have the newest me (v${app.getVersion()}). Peak blob.`, true)
    manual = false
  })
  autoUpdater.on('update-available', (info: UpdateInfo) => {
    const byUser = manual
    manual = false
    if (selfInstall) {
      set({ kind: 'downloading', version: info.version })
      if (byUser) hooks?.say(`Ooh, v${info.version} is out. Downloading my upgrade…`, true)
      return
    }
    set({ kind: 'available', version: info.version })
    announce(info.version, `A new version of me is out (v${info.version}). Grab it from the tray menu!`, byUser)
  })
  autoUpdater.on('update-downloaded', (info: UpdateInfo) => {
    set({ kind: 'ready', version: info.version })
    announce(info.version, `I got an upgrade (v${info.version}). It installs next time I restart.`, false)
  })
  autoUpdater.on('error', (err) => {
    log.warn(`Update check failed: ${firstLine(err)}`)
    if (manual) hooks?.say("Couldn't check for updates. Is the internet asleep too?", true)
    manual = false
    if (state.kind !== 'ready' && state.kind !== 'available') set({ kind: 'idle' })
  })
}

/** The first line of an error or message, without the HTTP details. */
function firstLine(m: unknown): string {
  const text = m instanceof Error ? m.message : String(m)
  return text.split('\n')[0].slice(0, 200)
}

/** Tell the user once per version. */
function announce(version: string, text: string, now: boolean): void {
  if (announced === version) return
  announced = version
  hooks?.say(text, now)
}

/** Start or stop the periodic checks (setting "Check for updates"). */
export function setAutoUpdate(on: boolean): void {
  if (timer) clearTimeout(timer)
  timer = null
  if (!on || !app.isPackaged) return
  const loop = (delay: number): void => {
    timer = setTimeout(() => {
      check(false)
      loop(CHECK_EVERY_MS)
    }, delay)
  }
  loop(FIRST_CHECK_MS)
}

/** Check now. `byUser`: from the tray, so the pet answers even when there's nothing new. */
export function check(byUser: boolean): void {
  if (!app.isPackaged || state.kind === 'checking' || state.kind === 'downloading') return
  if (state.kind === 'ready' || state.kind === 'available') {
    if (byUser) applyUpdate()
    return
  }
  manual = byUser
  // Failures are reported through the 'error' event; this only stops an unhandled rejection.
  autoUpdater.checkForUpdates().catch(() => {
    if (state.kind === 'checking') set({ kind: 'idle' })
  })
}

/** Windows: restart into the new version. macOS: open the download page. */
export function applyUpdate(): void {
  if (state.kind === 'ready') {
    log.info(`Restarting to install v${state.version}`)
    setImmediate(() => autoUpdater.quitAndInstall(true, true))
  } else if (state.kind === 'available') {
    void shell.openExternal(RELEASES_URL)
  }
}

/** The tray menu line for the current state. */
export function updateMenuLabel(): string {
  switch (state.kind) {
    case 'checking':
      return 'Checking for updates…'
    case 'downloading':
      return `Downloading v${state.version}…`
    case 'ready':
      return `Restart to update (v${state.version})`
    case 'available':
      return `Download v${state.version}…`
    default:
      return 'Check for updates'
  }
}
