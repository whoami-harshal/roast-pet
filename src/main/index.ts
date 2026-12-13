import { app, BrowserWindow, ipcMain, shell } from 'electron'
import { IPC, type AppInfo } from '@shared/types'
import { getTodaySummary } from './activity/db'
import { explainMissingMacPermissions } from './activity/mac-permissions'
import { ActivityTracker } from './activity/tracker'
import { createPetWindow, getPetWindow, petSay, registerPetIpc, sendPetCommand } from './pet-window'
import { openSettingsWindow } from './windows'

// The pet's speech blips play without the user having clicked first.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required')

// Only one pet at a time.
if (!app.requestSingleInstanceLock()) {
  app.quit()
}

function registerIpc(): void {
  ipcMain.on(IPC.openSettings, () => openSettingsWindow())
  ipcMain.handle(IPC.getAppInfo, (): AppInfo => ({
    name: app.getName(),
    version: app.getVersion(),
    platform: process.platform
  }))
  ipcMain.handle(IPC.activityTodaySummary, () => getTodaySummary())
  registerPetIpc()
}

export const tracker = new ActivityTracker()

function startTracking(): void {
  // The pet dozes off while you're away and wakes up when you're back.
  tracker.on('away', () => sendPetCommand({ type: 'userIdle', idle: true }))
  tracker.on('back', () => sendPetCommand({ type: 'userIdle', idle: false }))
  void tracker.start()
  // On a Mac without the needed permissions, explain once the pet has appeared.
  setTimeout(() => void explainMissingMacPermissions((text) => petSay(text, 'sleepy')), 4000)
}

app.whenReady().then(() => {
  // The pet lives on the desktop, not in the dock. (The tray icon comes in Step 8.)
  if (process.platform === 'darwin') app.dock?.hide()

  registerIpc()
  createPetWindow()
  startTracking()

  // Never let a renderer open new windows or navigate away; send http(s) links to the browser.
  app.on('web-contents-created', (_e, contents) => {
    contents.setWindowOpenHandler(({ url }) => {
      if (url.startsWith('https://') || url.startsWith('http://')) void shell.openExternal(url)
      return { action: 'deny' }
    })
    contents.on('will-navigate', (e, url) => {
      if (!url.startsWith(process.env['ELECTRON_RENDERER_URL'] ?? 'file://')) e.preventDefault()
    })
  })

  app.on('activate', () => {
    if (!getPetWindow()) createPetWindow()
  })
})

// Save the last minute of activity before quitting.
app.on('will-quit', () => tracker.stop())

app.on('second-instance', () => {
  const pet = getPetWindow()
  if (pet) pet.showInactive()
  else if (app.isReady()) createPetWindow()
})

// Closing only the settings window doesn't fire this (the pet is still open). It fires when the
// pet is gone too, and with no dock icon or tray yet there is nothing left to bring it back, so quit.
app.on('window-all-closed', () => app.quit())
