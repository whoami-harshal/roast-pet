import { app, BrowserWindow, ipcMain, shell } from 'electron'
import { IPC, type AppInfo } from '@shared/types'
import { createPetWindow, openSettingsWindow } from './windows'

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
}

app.whenReady().then(() => {
  registerIpc()
  createPetWindow()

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

  // macOS: re-create the pet when the dock icon is clicked and no windows are open.
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createPetWindow()
  })
})

app.on('second-instance', () => {
  BrowserWindow.getAllWindows()[0]?.focus()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
