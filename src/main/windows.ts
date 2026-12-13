import { join } from 'node:path'
import { BrowserWindow } from 'electron'

const preload = join(__dirname, '../preload/index.js')

/** Loads a renderer page: the Vite dev server in development, the built file otherwise. */
function loadPage(win: BrowserWindow, page: 'pet' | 'settings'): void {
  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (devUrl) {
    void win.loadURL(`${devUrl}/${page}/index.html`)
  } else {
    void win.loadFile(join(__dirname, `../renderer/${page}/index.html`))
  }
}

const secureWebPreferences = {
  preload,
  contextIsolation: true,
  nodeIntegration: false,
  sandbox: true
}

export function createPetWindow(): BrowserWindow {
  // Basic window for now. Step 2 turns this into a transparent, click-through overlay.
  const win = new BrowserWindow({
    width: 360,
    height: 360,
    title: 'Roast Pet',
    show: false,
    autoHideMenuBar: true,
    webPreferences: secureWebPreferences
  })
  win.once('ready-to-show', () => win.show())
  loadPage(win, 'pet')
  return win
}

let settingsWindow: BrowserWindow | null = null

export function openSettingsWindow(): BrowserWindow {
  if (settingsWindow && !settingsWindow.isDestroyed()) {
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
