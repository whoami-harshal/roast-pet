import { join } from 'node:path'
import { BrowserWindow, type WebPreferences } from 'electron'

export const secureWebPreferences: WebPreferences = {
  preload: join(__dirname, '../preload/index.js'),
  contextIsolation: true,
  nodeIntegration: false,
  sandbox: true
}

/** Loads a renderer page: the Vite dev server in development, the built file otherwise. */
export function loadPage(win: BrowserWindow, page: 'pet' | 'settings' | 'report' | 'onboarding'): void {
  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (devUrl) {
    void win.loadURL(`${devUrl}/${page}/index.html`)
  } else {
    void win.loadFile(join(__dirname, `../renderer/${page}/index.html`))
  }
}

let settingsWindow: BrowserWindow | null = null
let reportWindow: BrowserWindow | null = null
let onboardingWindow: BrowserWindow | null = null

/** The daily Roast Report card. `focus: false` opens it without stealing the keyboard (automatic report). */
export function openReportWindow(focus = true): BrowserWindow {
  if (reportWindow && !reportWindow.isDestroyed()) {
    reportWindow.webContents.reload() // fresh numbers
    if (focus) {
      reportWindow.show()
      reportWindow.focus()
    } else reportWindow.showInactive()
    return reportWindow
  }
  reportWindow = new BrowserWindow({
    width: 520,
    height: 860,
    minWidth: 420,
    minHeight: 640,
    title: 'Your Roast Report',
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#0d0d14',
    webPreferences: secureWebPreferences
  })
  reportWindow.once('ready-to-show', () => (focus ? reportWindow?.show() : reportWindow?.showInactive()))
  reportWindow.on('closed', () => (reportWindow = null))
  loadPage(reportWindow, 'report')
  return reportWindow
}

/** First launch: the egg hatches. `onClosed` runs when the window closes (finished or not). */
export function openOnboardingWindow(onClosed: () => void): BrowserWindow {
  if (onboardingWindow && !onboardingWindow.isDestroyed()) {
    onboardingWindow.focus()
    return onboardingWindow
  }
  onboardingWindow = new BrowserWindow({
    width: 560,
    height: 700,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    title: 'Roast Pet',
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#0d0d14',
    webPreferences: secureWebPreferences
  })
  onboardingWindow.once('ready-to-show', () => onboardingWindow?.show())
  onboardingWindow.on('closed', () => {
    onboardingWindow = null
    onClosed()
  })
  loadPage(onboardingWindow, 'onboarding')
  return onboardingWindow
}

export function closeOnboardingWindow(): void {
  if (onboardingWindow && !onboardingWindow.isDestroyed()) onboardingWindow.close()
}

export function openSettingsWindow(): BrowserWindow {
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.show()
    settingsWindow.focus()
    return settingsWindow
  }
  settingsWindow = new BrowserWindow({
    width: 960,
    height: 680,
    minWidth: 820,
    minHeight: 560,
    title: 'Roast Pet Settings',
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#0d0d14',
    webPreferences: secureWebPreferences
  })
  settingsWindow.once('ready-to-show', () => settingsWindow?.show())
  settingsWindow.on('closed', () => (settingsWindow = null))
  loadPage(settingsWindow, 'settings')
  return settingsWindow
}
