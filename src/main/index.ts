import { app, BrowserWindow, ipcMain, shell } from 'electron'
import { IPC, type AppInfo } from '@shared/types'
import { getTodaySummary } from './activity/db'
import { explainMissingMacPermissions } from './activity/mac-permissions'
import { ActivityTracker, AWAY_AFTER_S } from './activity/tracker'
import { generateAiLine, prepareAi } from './ai'
import { aiMenu } from './ai/menu'
import { Roaster } from './roast/roaster'
import { RulesEngine, TRIGGER_IDS, clockTime, type Trigger, type TriggerId } from './roast/rules'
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
  registerPetIpc({
    onPoked: () => roaster.react({ id: 'poked', vars: {} }),
    testTriggers: TRIGGER_IDS,
    fireTestTrigger: (id) => roaster.react(sampleTrigger(id as TriggerId), true),
    extraMenu: () => [aiMenu()]
  })
}

export const tracker = new ActivityTracker()
const rules = new RulesEngine()
export const roaster = new Roaster({
  say: (text, mood, afterMood) => petSay(text, mood, afterMood),
  thinking: (on) => sendPetCommand({ type: 'thinking', on }),
  generate: generateAiLine
})

/** Example values for the dev menu's "Test roast" items. */
function sampleTrigger(id: TriggerId): Trigger {
  const top = getTodaySummary().entries[0]
  return { id, vars: { app: top?.name ?? 'YouTube', minutes: 27, time: clockTime(Date.now()), count: 6 } }
}

function startTracking(): void {
  // The pet dozes off while you're away and wakes up when you're back.
  tracker.on('away', () => sendPetCommand({ type: 'userIdle', idle: true }))
  tracker.on('back', (awaySeconds) => {
    sendPetCommand({ type: 'userIdle', idle: false })
    rules.onBack(awaySeconds, AWAY_AFTER_S)
    void prepareAi()
  })
  // Activity -> rules decide something happened -> roaster decides whether and what to say.
  tracker.on('sample', (sample) => rules.onSample(sample))
  rules.on('trigger', (trigger) => roaster.react(trigger))
  void tracker.start()
  // Load the local AI model in the background once the app has settled.
  setTimeout(() => void prepareAi(), 20_000)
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
