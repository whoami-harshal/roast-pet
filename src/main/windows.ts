import { join } from 'node:path'
import { BrowserWindow, type WebPreferences } from 'electron'

export const secureWebPreferences: WebPreferences = {
  preload: join(__dirname, '../preload/index.js'),
  contextIsolation: true,
  nodeIntegration: false,
  sandbox: true
}

/** Loads a renderer page: the Vite dev server in development, the built file otherwise. */
export function loadPage(win: BrowserWindow, page: 'pet' | 'settings'): void {
  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (devUrl) {
    void win.loadURL(`${devUrl}/${page}/index.html`)
  } else {
    void win.loadFile(join(__dirname, `../renderer/${page}/index.html`))
  }
}

let settingsWindow: BrowserWindow | null = null

export function openSettingsWindow(): BrowserWindow {
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.show()
    settingsWindow.focus()
    return settingsWindow
  }
  settingsWindow = new BrowserWindow({
    width: 720,
    height: 520,
    title: 'Roast Pet Settings',
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#14141c',
    webPreferences: secureWebPreferences
  })
  settingsWindow.once('ready-to-show', () => settingsWindow?.show())
  settingsWindow.on('closed', () => (settingsWindow = null))
  loadPage(settingsWindow, 'settings')
  return settingsWindow
}
