import { app, BrowserWindow, ipcMain, powerMonitor, shell } from 'electron'
import { IPC, type AppInfo } from '@shared/types'
import { createPetWindow, getPetWindow, registerPetIpc, sendPetCommand } from './pet-window'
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
  registerPetIpc()
}

/**
 * Makes the pet doze off when the user has been away for a while.
 * (Step 5's activity tracker will take this over.)
 */
function watchUserIdle(): void {
  const AWAY_AFTER_S = 180
  let away = false
  setInterval(() => {
    const nowAway = powerMonitor.getSystemIdleTime() >= AWAY_AFTER_S
    if (nowAway !== away) {
      away = nowAway
      sendPetCommand({ type: 'userIdle', idle: away })
    }
  }, 10_000)
}

app.whenReady().then(() => {
  // The pet lives on the desktop, not in the dock. (The tray icon comes in Step 8.)
  if (process.platform === 'darwin') app.dock?.hide()

  registerIpc()
  createPetWindow()
  watchUserIdle()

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

app.on('second-instance', () => {
  const pet = getPetWindow()
  if (pet) pet.showInactive()
  else if (app.isReady()) createPetWindow()
})

// Closing only the settings window doesn't fire this (the pet is still open). It fires when the
// pet is gone too, and with no dock icon or tray yet there is nothing left to bring it back, so quit.
app.on('window-all-closed', () => app.quit())
