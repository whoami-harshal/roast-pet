import { app, ipcMain, nativeTheme, shell } from 'electron'
import { IPC, type AppInfo, type Personality, type Reminder } from '@shared/types'
import { getTodaySummary } from './activity/db'
import { describeDay } from './activity/format'
import { explainMissingMacPermissions } from './activity/mac-permissions'
import { ActivityTracker, AWAY_AFTER_S } from './activity/tracker'
import { generateAiLine, prepareAi } from './ai'
import { aiMenu } from './ai/menu'
import { Reminders } from './reminders'
import { reminderLine, reminderReply } from './roast/reminder-lines'
import { Roaster } from './roast/roaster'
import { RulesEngine, TRIGGER_IDS, clockTime, type Trigger, type TriggerId } from './roast/rules'
import {
  createPetWindow,
  getPetWindow,
  isPetVisible,
  petSay,
  registerPetIpc,
  sendPetCommand,
  setPetVisible
} from './pet-window'
import { getSettings, inQuietHours, snoozedUntil } from './settings'
import { registerSettingsIpc } from './settings-ipc'
import { updateState } from './store'
import { createTray, refreshTray } from './tray'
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
    extraMenu: () => [aiMenu()],
    onReminderAction: answerReminder
  })
  registerSettingsIpc({ roaster, reminders, sampleTrigger: () => sampleTrigger('distracted_long') })
}

let userAway = false

/** The pet only interrupts when it's visible, not snoozed and not in quiet hours. */
const mayInterrupt = (): boolean => isPetVisible() && !snoozedUntil() && !inQuietHours()

export const tracker = new ActivityTracker()
const rules = new RulesEngine()
export const roaster = new Roaster({
  say: (text, mood, afterMood) => petSay(text, mood, afterMood),
  thinking: (on) => sendPetCommand({ type: 'thinking', on }),
  generate: generateAiLine,
  mode: () => getSettings().mode,
  mayInterrupt
})

// Who delivered each reminder, so the reply after Done / Snooze is in the same voice.
const reminderVoice = new Map<string, Personality>()

export const reminders = new Reminders({
  // One-time reminders were set for a specific time, so they come even in quiet hours.
  canDeliver: (r: Reminder) =>
    isPetVisible() && !snoozedUntil() && !userAway && (r.repeat === 'once' || !inQuietHours()),
  deliver: (r: Reminder) => {
    const personality = getSettings().mode === 'coach' ? 'wholesome' : roaster.personality()
    reminderVoice.set(r.id, personality)
    const { text, mood } = reminderLine(personality, r.text)
    sendPetCommand({ type: 'reminder', id: r.id, text, mood })
  }
})

function answerReminder(id: string, action: 'done' | 'snooze'): void {
  if (!reminders.answer(id, action)) return
  const personality = reminderVoice.get(id) ?? roaster.personality()
  petSay(reminderReply(personality, action), action === 'done' ? 'happy' : 'judging')
}

// ---------- Tray actions ----------

function snooze(minutes: number): void {
  updateState({ snoozeUntil: Date.now() + minutes * 60_000 })
  refreshTray()
  petSay("Okay okay, I'll be quiet for an hour 🤐", 'sleepy')
}

function resume(): void {
  updateState({ snoozeUntil: 0 })
  refreshTray()
  petSay("I'm baaack 😈", 'laughing')
}

function showPet(visible: boolean): void {
  setPetVisible(visible)
  refreshTray()
}

function todayReport(): void {
  if (!isPetVisible()) showPet(true)
  petSay(describeDay(getTodaySummary()), 'judging', 'laughing')
}

/** Example values for the dev menu's "Test roast" items. */
function sampleTrigger(id: TriggerId): Trigger {
  const top = getTodaySummary().entries[0]
  return { id, vars: { app: top?.name ?? 'YouTube', minutes: 27, time: clockTime(Date.now()), count: 6 } }
}

function startTracking(): void {
  // The pet dozes off while you're away and wakes up when you're back.
  tracker.on('away', () => {
    userAway = true
    sendPetCommand({ type: 'userIdle', idle: true })
  })
  tracker.on('back', (awaySeconds) => {
    userAway = false
    sendPetCommand({ type: 'userIdle', idle: false })
    // Anything that came due while they were away, a few seconds after the welcome back.
    setTimeout(() => reminders.check(), 8000)
    rules.onBack(awaySeconds, AWAY_AFTER_S)
    void prepareAi()
  })
  // Activity -> rules decide something happened -> roaster decides whether and what to say.
  tracker.on('sample', (sample) => rules.onSample(sample))
  rules.on('trigger', (trigger) => roaster.react(trigger))
  void tracker.start()
  reminders.start()
  // Load the local AI model in the background once the app has settled.
  setTimeout(() => void prepareAi(), 20_000)
  // On a Mac without the needed permissions, explain once the pet has appeared.
  setTimeout(() => void explainMissingMacPermissions((text) => petSay(text, 'sleepy')), 4000)
}

app.whenReady().then(() => {
  // The pet lives on the desktop and in the tray (menu bar), not in the dock.
  if (process.platform === 'darwin') app.dock?.hide()
  // Dark menus and title bars to match the settings window.
  nativeTheme.themeSource = 'dark'

  registerIpc()
  createPetWindow()
  createTray({
    setVisible: showPet,
    snooze,
    resume,
    todayReport,
    openSettings: () => openSettingsWindow()
  })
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
app.on('will-quit', () => {
  tracker.stop()
  reminders.stop()
})

// Starting the app again shows the pet (and the settings, so it's clear something happened).
app.on('second-instance', () => {
  if (!getPetWindow() && app.isReady()) createPetWindow()
  showPet(true)
  openSettingsWindow()
})

// The pet window always exists (hiding it only hides it), so this only fires if it was
// destroyed. With the tray still there, keep running; the tray's Quit ends the app.
app.on('window-all-closed', () => {
  if (!getPetWindow()) createPetWindow()
})
