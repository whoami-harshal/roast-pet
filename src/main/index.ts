import { app, BrowserWindow, ipcMain, nativeTheme, shell } from 'electron'
import {
  EVOLUTION,
  IPC,
  PERSONALITIES,
  type Accessory,
  type AppInfo,
  type Mood,
  type OnboardingResult,
  type Personality,
  type Reminder
} from '@shared/types'
import { getTodaySummary, localDay } from './activity/db'
import { explainMissingMacPermissions } from './activity/mac-permissions'
import { ActivityTracker, AWAY_AFTER_S } from './activity/tracker'
import { generateAiLine, prepareAi } from './ai'
import { aiMenu } from './ai/menu'
import { EasterEggs } from './easter-eggs'
import { ACHIEVEMENTS } from './progress/achievements'
import { Progress } from './progress/progress'
import { Reminders } from './reminders'
import { buildReport, copyReportImage, rememberLine, saveReportImage } from './report'
import { reminderLine, reminderReply } from './roast/reminder-lines'
import { Roaster } from './roast/roaster'
import { RulesEngine, TRIGGER_IDS, clockTime, type Trigger, type TriggerId } from './roast/rules'
import { installCrashLogging, log, logFolder } from './log'
import {
  createPetWindow,
  getPetWindow,
  isPetOnScreen,
  petSay,
  registerPetIpc,
  sendPetCommand,
  setPetSuppressed,
  setPetVisible
} from './pet-window'
import { cleanName, getSettings, inQuietHours, minutesOf, onSettingsChanged, snoozedUntil } from './settings'
import { check as checkForUpdates, initUpdater, setAutoUpdate } from './updater'
import { registerSettingsIpc } from './settings-ipc'
import { loadState, updateState } from './store'
import { createTray, refreshTray } from './tray'
import { closeOnboardingWindow, openOnboardingWindow, openReportWindow, openSettingsWindow } from './windows'



installCrashLogging()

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
    onPoked: () => {
      progress.onPoke()
      roaster.react({ id: 'poked', vars: {} })
    },
    testTriggers: TRIGGER_IDS,
    fireTestTrigger: (id) => roaster.react(sampleTrigger(id as TriggerId), true),
    extraMenu: () => [aiMenu()],
    onReminderAction: answerReminder,
    onShaken: () => eggs.onShaken(),
    onLoaded: onPetLoaded,
    devMenu: () => [
      { label: 'Test onboarding', click: () => openOnboardingWindow(() => undefined) },
      { label: 'Test report window', click: () => openReportWindow() },
      { label: 'Test level up', click: () => progress.addXp(Math.max(1, progress.view().nextLevelXp - progress.view().xp)) },
      {
        label: 'Test achievement',
        click: () => {
          const locked = ACHIEVEMENTS.filter((a) => !progress.isUnlocked(a.id))
          if (locked.length) progress.unlock(locked[Math.floor(Math.random() * locked.length)].id)
        }
      },
      { label: 'Test streak broken', click: () => progress.emit('streakBroken', 5) }
    ]
  })
  registerSettingsIpc({ roaster, reminders, sampleTrigger: () => sampleTrigger('distracted_long') })

  ipcMain.handle(IPC.progressGet, () => progress.view())
  ipcMain.handle(IPC.progressSetWorn, (_e, id: unknown, worn: unknown) => {
    if (EVOLUTION.some((x) => x.accessory === id) && typeof worn === 'boolean') {
      progress.setWorn(id as Accessory, worn)
      sendAccessories()
    }
    return progress.view()
  })
  ipcMain.handle(IPC.reportGet, () => {
    progress.unlock('reporter')
    return buildReport(progress)
  })
  ipcMain.on(IPC.reportOpen, () => openReportWindow())
  ipcMain.handle(IPC.reportSave, (e, png: unknown) => saveReportImage(BrowserWindow.fromWebContents(e.sender), png))
  ipcMain.handle(IPC.reportCopy, (_e, png: unknown) => copyReportImage(png))
  ipcMain.on(IPC.onboardingFinish, (_e, result: unknown) => finishOnboarding(result))
  ipcMain.on(IPC.showFolder, (_e, which: unknown) => {
    if (which === 'data' || which === 'logs') void shell.openPath(which === 'logs' ? logFolder() : app.getPath('userData'))
  })
}

let userAway = false

/** The pet only interrupts when it's on screen (not hidden or in do-not-disturb), not snoozed and not in quiet hours. */
const mayInterrupt = (): boolean => isPetOnScreen() && !snoozedUntil() && !inQuietHours()

/** Do not disturb: a fullscreen game or video is running (and the setting is on). */
function updateDnd(): void {
  const dnd = tracker.isFullscreen && getSettings().dndFullscreen
  setPetSuppressed(dnd)
  // Coming back: say anything that waited, and deliver due reminders.
  if (!dnd) {
    setTimeout(flushAnnouncements, 4000)
    setTimeout(() => reminders.check(), 6000)
  }
}

export const tracker = new ActivityTracker()
const rules = new RulesEngine()
export const roaster = new Roaster({
  say: (text, mood, afterMood) => petSay(text, mood, afterMood),
  thinking: (on) => sendPetCommand({ type: 'thinking', on }),
  generate: generateAiLine,
  mode: () => getSettings().mode,
  mayInterrupt,
  onSaid: (r) => rememberLine({ text: r.text, trigger: r.trigger, source: r.source })
})

// ---------- Progress: XP, evolution, streaks, achievements ----------

export const progress = new Progress()

const sendAccessories = (): void => sendPetCommand({ type: 'accessories', items: progress.worn() })

interface Announcement {
  text: string
  mood: Mood
  afterMood?: Mood
  celebrate?: boolean
  /** Shown as a mood for this long after the line (e.g. sad after a broken streak). */
  holdMood?: { mood: Mood; ms: number }
}

// Achievements and level-ups wait until the pet may talk (visible, not snoozed, user here).
const pending: Announcement[] = []

function announce(a: Announcement): void {
  pending.push(a)
  if (pending.length > 6) pending.shift()
  flushAnnouncements()
}

function flushAnnouncements(): void {
  while (pending.length && !userAway && loadState().onboarded) {
    const a = pending[0]
    if (!roaster.saySpecial(a.text, a.mood, a.afterMood, true)) return
    pending.shift()
    if (a.celebrate) sendPetCommand({ type: 'celebrate' })
    if (a.holdMood) {
      const hold = a.holdMood
      setTimeout(() => sendPetCommand({ type: 'mood', mood: hold.mood, holdMs: hold.ms }), 9000)
    }
  }
}

progress.on('levelUp', (level, evolution) => {
  sendAccessories()
  if (evolution) {
    announce({
      text: `I evolved! I'm a ${evolution.stage} now. Check out my ${evolution.label.toLowerCase()} ${evolution.emoji}`,
      mood: 'laughing',
      afterMood: 'happy',
      celebrate: true
    })
  } else announce({ text: `Level up! I'm level ${level} now 🎉`, mood: 'happy', celebrate: true })
})
progress.on('achievement', (a) =>
  announce({ text: `🏆 Achievement unlocked: ${a.title}! ${a.desc}`, mood: 'laughing', afterMood: 'happy', celebrate: true })
)
progress.on('streak', (count) =>
  announce(
    count >= 2
      ? { text: `🔥 ${count}-day streak! Don't you dare break it.`, mood: 'happy', celebrate: true }
      : { text: 'An hour of real work today. Streak: day 1 🔥', mood: 'happy' }
  )
)
progress.on('streakBroken', (lost) => {
  if (lost < 2) return
  announce({
    text: `Our ${lost}-day streak… it's gone 💔 I'm not crying, you're crying.`,
    mood: 'sad',
    afterMood: 'sad',
    holdMood: { mood: 'sad', ms: 20 * 60_000 }
  })
})

const eggs = new EasterEggs({
  say: (text, mood, afterMood, always) => !userAway && roaster.saySpecial(text, mood, afterMood, always),
  command: sendPetCommand,
  unlock: (id) => progress.unlock(id)
})

// ---------- Daily Roast Report ----------

let justHatched = false

function onPetLoaded(): void {
  sendAccessories()
  if (justHatched) {
    justHatched = false
    sendPetCommand({ type: 'hatch' })
    const { petName, userName } = getSettings()
    setTimeout(() => {
      petSay(`Hi${userName ? ` ${userName}` : ''}! I'm ${petName}. I'll be watching… lovingly 👀`, 'happy', 'laughing')
      progress.unlock('hatched')
    }, 1600)
  }
}

/** At the report time, the pet presents today's card (once a day, when the user is around). */
function checkReport(): void {
  const s = getSettings()
  if (!s.reportEnabled || !loadState().onboarded) return
  const now = new Date()
  const today = localDay(now)
  if (loadState().lastReportDay === today) return
  if (now.getHours() * 60 + now.getMinutes() < minutesOf(s.reportTime)) return
  if (userAway || !mayInterrupt()) return
  updateState({ lastReportDay: today })
  petSay("Your Roast Report for today is ready 📊 Brace yourself.", 'laughing', 'happy')
  setTimeout(() => openReportWindow(false), 2500)
}

// ---------- Onboarding ----------

function finishOnboarding(raw: unknown): void {
  const r = (raw ?? {}) as Partial<OnboardingResult>
  const personality =
    r.personality === 'mix' || PERSONALITIES.some((p) => p.id === r.personality) ? (r.personality as OnboardingResult['personality']) : 'mix'
  const firstTime = !loadState().onboarded
  updateState({
    onboarded: true,
    hatchedAt: loadState().hatchedAt ?? Date.now(),
    petName: cleanName(String(r.petName ?? '')) || 'Blobby',
    userName: cleanName(String(r.userName ?? '')),
    personality
  })
  justHatched = true
  if (firstTime) {
    createPetWindow()
    startTracking()
  } else getPetWindow()?.webContents.reload()
  closeOnboardingWindow()
}

// Who delivered each reminder, so the reply after Done / Snooze is in the same voice.
const reminderVoice = new Map<string, Personality>()

export const reminders = new Reminders({
  // One-time reminders were set for a specific time, so they come even in quiet hours.
  canDeliver: (r: Reminder) =>
    isPetOnScreen() && !snoozedUntil() && !userAway && (r.repeat === 'once' || !inQuietHours()),
  deliver: (r: Reminder) => {
    const personality = getSettings().mode === 'coach' ? 'wholesome' : roaster.personality()
    reminderVoice.set(r.id, personality)
    const { text, mood } = reminderLine(personality, r.text)
    sendPetCommand({ type: 'reminder', id: r.id, text, mood })
  }
})

function answerReminder(id: string, action: 'done' | 'snooze'): void {
  if (!reminders.answer(id, action)) return
  if (action === 'done') progress.onReminderDone()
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
  openReportWindow()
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
    setTimeout(flushAnnouncements, 12_000)
    // Anything that came due while they were away, a few seconds after the welcome back.
    setTimeout(() => reminders.check(), 8000)
    rules.onBack(awaySeconds, AWAY_AFTER_S)
    void prepareAi()
  })
  // Activity -> rules decide something happened -> roaster decides whether and what to say.
  tracker.on('fullscreen', (on) => {
    log.info(on ? 'Fullscreen app: do not disturb' : 'Fullscreen ended')
    updateDnd()
  })
  tracker.on('sample', (sample) => {
    rules.onSample(sample)
    progress.onSample(sample)
    eggs.onSample(sample)
  })
  rules.on('trigger', (trigger) => {
    progress.onTrigger(trigger.id)
    roaster.react(trigger)
  })
  void tracker.start()
  reminders.start()
  progress.start()
  setInterval(() => {
    checkReport()
    flushAnnouncements()
  }, 30_000)
  // Load the local AI model in the background once the app has settled.
  setTimeout(() => void prepareAi(), 20_000)
  // On a Mac without the needed permissions, explain once the pet has appeared.
  setTimeout(() => void explainMissingMacPermissions((text) => petSay(text, 'sleepy')), 4000)
}

app.whenReady().then(() => {
  log.info(`Roast Pet ${app.getVersion()} starting (${process.platform}, Electron ${process.versions.electron})`)
  // The pet lives on the desktop and in the tray (menu bar), not in the dock.
  if (process.platform === 'darwin') app.dock?.hide()
  // Dark menus and title bars to match the settings window.
  nativeTheme.themeSource = 'dark'

  registerIpc()
  createTray({
    setVisible: showPet,
    snooze,
    resume,
    todayReport,
    openSettings: () => openSettingsWindow(),
    update: () => checkForUpdates(true)
  })
  initUpdater({
    changed: refreshTray,
    say: (text, now) => (now ? petSay(text, 'happy') : announce({ text, mood: 'happy' }))
  })
  setAutoUpdate(getSettings().autoUpdate)
  onSettingsChanged((patch) => {
    if (patch.dndFullscreen !== undefined) updateDnd()
    if (patch.autoUpdate !== undefined) setAutoUpdate(getSettings().autoUpdate)
  })
  if (loadState().onboarded) {
    createPetWindow()
    startTracking()
  } else {
    // First launch: the egg hatches first. Nothing is tracked until the user has seen how
    // privacy works. Closing it without finishing quits (it comes back next time).
    openOnboardingWindow(() => {
      if (!loadState().onboarded) app.quit()
    })
  }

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
    if (!getPetWindow() && loadState().onboarded) createPetWindow()
  })
})

// Save the last minute of activity before quitting.
app.on('will-quit', () => {
  log.info('Quitting')
  tracker.stop()
  reminders.stop()
  progress.stop()
})

// Starting the app again shows the pet (and the settings, so it's clear something happened).
app.on('second-instance', () => {
  if (!loadState().onboarded) return void openOnboardingWindow(() => undefined)
  if (!getPetWindow() && app.isReady()) createPetWindow()
  showPet(true)
  openSettingsWindow()
})

// The pet window always exists (hiding it only hides it), so this only fires if it was
// destroyed. With the tray still there, keep running; the tray's Quit ends the app.
app.on('window-all-closed', () => {
  if (!getPetWindow() && loadState().onboarded) createPetWindow()
})
