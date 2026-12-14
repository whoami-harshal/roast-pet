import { Menu, Tray, app } from 'electron'
import { clockTime } from './roast/rules'
import { snoozedUntil } from './settings'
import { isPetVisible } from './pet-window'
import { trayIcon } from './tray-icon'
import { updateMenuLabel, updatesAvailable, updateState } from './updater'

export interface TrayActions {
  setVisible: (visible: boolean) => void
  snooze: (minutes: number) => void
  resume: () => void
  todayReport: () => void
  openSettings: () => void
  /** Check for updates, or install / download one that is ready. */
  update: () => void
}

let tray: Tray | null = null
let actions: TrayActions | null = null
let refreshTimer: ReturnType<typeof setTimeout> | null = null

/** The tray icon (menu bar on macOS): show/hide, snooze, today's report, settings, quit. */
export function createTray(a: TrayActions): void {
  actions = a
  tray = new Tray(trayIcon())
  tray.setToolTip('Roast Pet')
  // Windows: a left click opens the same menu (macOS does this by itself).
  tray.on('click', () => {
    if (process.platform !== 'darwin') tray?.popUpContextMenu()
  })
  refreshTray()
}

/** Rebuild the menu after anything it shows changes (visibility, snooze). */
export function refreshTray(): void {
  if (!tray || !actions) return
  const a = actions
  const visible = isPetVisible()
  const until = snoozedUntil()
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: visible ? 'Hide pet' : 'Show pet', click: () => a.setVisible(!visible) },
      until
        ? { label: `Resume (snoozed until ${clockTime(until)})`, click: () => a.resume() }
        : { label: 'Snooze 1 hour', click: () => a.snooze(60) },
      { label: "Today's report", click: () => a.todayReport() },
      { label: 'Settings…', click: () => a.openSettings() },
      ...(updatesAvailable()
        ? [
            {
              label: updateMenuLabel(),
              enabled: !['checking', 'downloading'].includes(updateState().kind),
              click: () => a.update()
            }
          ]
        : []),
      { type: 'separator' },
      { label: 'Quit Roast Pet', click: () => app.quit() }
    ])
  )
  tray.setToolTip(until ? `Roast Pet (snoozed until ${clockTime(until)})` : 'Roast Pet')
  // When the snooze runs out, put "Snooze 1 hour" back.
  if (refreshTimer) clearTimeout(refreshTimer)
  refreshTimer = until ? setTimeout(refreshTray, until - Date.now() + 500) : null
}
