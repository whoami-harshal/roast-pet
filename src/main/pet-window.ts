import { app, BrowserWindow, ipcMain, Menu, screen, type MenuItemConstructorOptions, type Rectangle } from 'electron'
import { IPC, PERSONALITIES, PET_SCALE, PET_WINDOW, type Mood, type PetCommand, type PetPlacement } from '@shared/types'
import { getTodaySummary } from './activity/db'
import { describeDay } from './activity/format'
import { log } from './log'
import { loadState, updateState } from './store'
import { loadPage, openSettingsWindow, secureWebPreferences } from './windows'

const isMac = process.platform === 'darwin'
const isWindows = process.platform === 'win32'

let petWindow: BrowserWindow | null = null

export function getPetWindow(): BrowserWindow | null {
  return petWindow && !petWindow.isDestroyed() ? petWindow : null
}

/** Tell the pet to do something (change mood, etc.). Safe to call before the pet exists. */
export function sendPetCommand(command: PetCommand): void {
  getPetWindow()?.webContents.send(IPC.petCommand, command)
}

/** Convenience for the rest of the app: show a mood, optionally only for holdMs. */
export function setPetMood(mood: Mood, holdMs?: number): void {
  sendPetCommand({ type: 'mood', mood, holdMs })
}

/** Make the pet say something in a speech bubble (queued if it is already talking). */
export function petSay(text: string, mood?: Mood, afterMood?: Mood): void {
  sendPetCommand({ type: 'say', text, mood, afterMood })
}

export const soundOn = (): boolean => loadState().soundOn !== false

export function setSound(enabled: boolean): void {
  updateState({ soundOn: enabled })
  sendPetCommand({ type: 'sound', enabled })
}

/** Send the saved size and colour theme to the pet. */
export function applyAppearance(): void {
  const s = loadState()
  sendPetCommand({ type: 'appearance', scale: PET_SCALE[s.petSize ?? 'medium'], theme: s.petTheme ?? 'sky' })
}

/** The user wants the pet shown (tray menu). It can still be away for a moment (fullscreen). */
export const isPetVisible = (): boolean => !loadState().petHidden

/** Hidden for now by "do not disturb" (a fullscreen game or video), without changing the user's choice. */
let suppressed = false

/** Is the pet on screen right now? */
export const isPetOnScreen = (): boolean => isPetVisible() && !suppressed

/** Show or hide the pet (tray menu). A hidden pet stops drawing and stops watching the cursor. */
export function setPetVisible(visible: boolean): void {
  updateState({ petHidden: !visible })
  applyVisibility()
}

/** Do not disturb: step aside during fullscreen games and videos. */
export function setPetSuppressed(on: boolean): void {
  if (on === suppressed) return
  suppressed = on
  applyVisibility()
}

let fadeTimer: NodeJS.Timeout | null = null

/** Fade the window in or out over ~180 ms (opacity works on transparent windows too). */
function fade(win: BrowserWindow, to: 0 | 1, done?: () => void): void {
  if (fadeTimer) clearInterval(fadeTimer)
  let opacity = win.getOpacity()
  fadeTimer = setInterval(() => {
    if (win.isDestroyed()) return void (fadeTimer && clearInterval(fadeTimer))
    opacity = to ? Math.min(1, opacity + 0.17) : Math.max(0, opacity - 0.17)
    win.setOpacity(opacity)
    if (opacity === to) {
      if (fadeTimer) clearInterval(fadeTimer)
      fadeTimer = null
      done?.()
    }
  }, 30)
}

function applyVisibility(): void {
  const win = getPetWindow()
  if (!win) return
  const show = isPetOnScreen()
  if (show && (!win.isVisible() || fadeTimer)) {
    if (!win.isVisible()) win.setOpacity(0)
    win.showInactive()
    startCursorFeed(win)
    sendPetCommand({ type: 'appear' })
    fade(win, 1)
  } else if (!show && win.isVisible()) {
    endDrag()
    stopCursorFeed()
    fade(win, 0, () => {
      win.hide()
      win.setOpacity(1)
    })
  }
}

// ---------- Placement ----------

/** Keeps a window-sized rectangle fully inside a display's work area (never under the taskbar/dock). */
function clampToWorkArea(x: number, y: number, area: Rectangle): { x: number; y: number } {
  return {
    x: Math.round(Math.min(Math.max(x, area.x), area.x + area.width - PET_WINDOW.width)),
    y: Math.round(Math.min(Math.max(y, area.y), area.y + area.height - PET_WINDOW.height))
  }
}

/** Where the pet should be: its saved spot if that is still on a connected screen, else bottom-right of the primary screen. */
function initialPosition(): { x: number; y: number } {
  const saved = loadState().petPosition
  if (saved) {
    const center = { x: saved.x + PET_WINDOW.width / 2, y: saved.y + PET_WINDOW.height / 2 }
    const onScreen = screen.getAllDisplays().some((d) => {
      const a = d.workArea
      return center.x >= a.x && center.x < a.x + a.width && center.y >= a.y && center.y < a.y + a.height
    })
    if (onScreen) return clampToWorkArea(saved.x, saved.y, screen.getDisplayNearestPoint(center).workArea)
  }
  const area = screen.getPrimaryDisplay().workArea
  return clampToWorkArea(area.x + area.width - PET_WINDOW.width - 40, area.y + area.height, area)
}

/** Moves the window with an explicit size. setPosition alone can resize the window when crossing mixed-DPI monitors on Windows. */
function placeAt(win: BrowserWindow, x: number, y: number): void {
  win.setBounds({ x: Math.round(x), y: Math.round(y), ...PET_WINDOW })
}

/** Pulls the pet fully onto the nearest screen. Used after a drag and when monitors change. */
function settleOnScreen(save: boolean): void {
  const win = getPetWindow()
  if (!win) return
  const [x, y] = win.getPosition()
  const center = { x: x + PET_WINDOW.width / 2, y: y + PET_WINDOW.height / 2 }
  const pos = clampToWorkArea(x, y, screen.getDisplayNearestPoint(center).workArea)
  placeAt(win, pos.x, pos.y)
  if (save) updateState({ petPosition: pos })
}

// ---------- Dragging ----------
// The main process follows the global cursor while dragging. This keeps up with fast
// mouse moves and works across monitors, unlike moving the window from renderer events.

let dragTimer: NodeJS.Timeout | null = null

function startDrag(): void {
  const win = getPetWindow()
  if (!win || dragTimer) return
  const cursor = screen.getCursorScreenPoint()
  const [wx, wy] = win.getPosition()
  const offset = { x: cursor.x - wx, y: cursor.y - wy }
  let last = cursor
  // Shake detection: quick left-right reversals while carrying the pet.
  let dir = 0
  let travelled = 0
  let reversals: number[] = []
  let shaken = false
  dragTimer = setInterval(() => {
    const p = screen.getCursorScreenPoint()
    if (p.x === last.x && p.y === last.y) return
    const dx = p.x - last.x
    last = p
    placeAt(win, p.x - offset.x, p.y - offset.y)
    if (shaken || dx === 0) return
    const d = Math.sign(dx)
    if (d === dir) travelled += Math.abs(dx)
    else {
      const now = Date.now()
      if (dir !== 0 && travelled >= 30) reversals = [...reversals.filter((t) => now - t < 1500), now]
      dir = d
      travelled = Math.abs(dx)
      if (reversals.length >= 6) {
        shaken = true
        hooks?.onShaken?.()
      }
    }
  }, 16)
}

function endDrag(): void {
  if (!dragTimer) return
  clearInterval(dragTimer)
  dragTimer = null
  settleOnScreen(true)
}

// ---------- Cursor feed ----------
// Electron's setIgnoreMouseEvents({ forward: true }) is meant to deliver mouse moves to a
// click-through window, but it is unreliable on Windows. Instead we read the global cursor
// position here and send it to the pet page, which decides whether the cursor is over the pet
// (and, from Step 3, where the eyes should look). Messages are only sent when the cursor moves,
// so an idle mouse costs nothing in the renderer.

// Poll fast when the cursor is near the pet (hover and eye contact need to feel instant),
// slowly when it is far away (the eyes barely move then).
const CURSOR_POLL_NEAR_MS = 33
const CURSOR_POLL_FAR_MS = 100
const NEAR_DISTANCE = 400
let cursorTimer: NodeJS.Timeout | null = null

function startCursorFeed(win: BrowserWindow): void {
  stopCursorFeed()
  let lastX = NaN
  let lastY = NaN
  const tick = (): void => {
    if (win.isDestroyed()) return
    let next = CURSOR_POLL_FAR_MS
    if (win.isVisible()) {
      const p = screen.getCursorScreenPoint()
      const [wx, wy] = win.getPosition()
      const x = p.x - wx
      const y = p.y - wy
      const dx = Math.max(0, Math.abs(x - PET_WINDOW.width / 2) - PET_WINDOW.width / 2)
      const dy = Math.max(0, Math.abs(y - PET_WINDOW.height / 2) - PET_WINDOW.height / 2)
      if (Math.hypot(dx, dy) < NEAR_DISTANCE) next = CURSOR_POLL_NEAR_MS
      if (x !== lastX || y !== lastY) {
        lastX = x
        lastY = y
        win.webContents.send(IPC.petCursor, { x, y })
      }
    }
    cursorTimer = setTimeout(tick, next)
  }
  tick()
}

function stopCursorFeed(): void {
  if (cursorTimer) clearTimeout(cursorTimer)
  cursorTimer = null
}

/** Hooks the rest of the app plugs into the pet window (keeps this module free of roast logic). */
export interface PetHooks {
  /** The user triple-clicked the pet. */
  onPoked: () => void
  /** Dev menu: names of roast triggers, and how to fire one. */
  testTriggers: string[]
  fireTestTrigger: (id: string) => void
  /** Extra items for the right-click menu (e.g. AI roast options). */
  extraMenu?: () => MenuItemConstructorOptions[]
  /** The user tapped Done or Snooze in a reminder bubble. */
  onReminderAction?: (id: string, action: 'done' | 'snooze') => void
  /** The user shook the pet while dragging it. */
  onShaken?: () => void
  /** The pet page (re)loaded: send it everything it needs (accessories etc.). */
  onLoaded?: () => void
  /** Extra development-only menu items. */
  devMenu?: () => MenuItemConstructorOptions[]
}

let hooks: PetHooks | null = null

// Development-only menu items for trying out moods and behaviours.
function devMenu(): MenuItemConstructorOptions[] {
  const moods: Mood[] = ['idle', 'happy', 'judging', 'laughing', 'angry', 'sleepy', 'sad']
  return [
    {
      label: 'Test roast',
      submenu: (hooks?.testTriggers ?? []).map((id) => ({ label: id, click: () => hooks?.fireTestTrigger(id) }))
    },
    {
      label: 'Test mood (6 s)',
      submenu: moods.map((mood) => ({ label: mood, click: () => setPetMood(mood, 6000) }))
    },
    { label: 'Test walk', click: () => sendPetCommand({ type: 'walk' }) },
    {
      label: 'Test animation',
      submenu: (['celebrate', 'dance', 'dizzy', 'hatch'] as const).map((type) => ({ label: type, click: () => sendPetCommand({ type }) }))
    },
    ...(hooks?.devMenu?.() ?? []),
    { label: 'Test user away / back', click: () => toggleTestIdle() },
    { label: "Test today's summary", click: () => petSay(describeDay(getTodaySummary()), 'judging') },
    {
      label: 'Test speech',
      click: () =>
        petSay(
          'Bhai, 47 minute se YouTube pe ho 😭 Sharma ji ka beta abhi bhi code kar raha hai. नमस्ते, wapas kaam pe chalo!',
          'judging',
          'laughing'
        )
    }
  ]
}

let testIdle = false
function toggleTestIdle(): void {
  testIdle = !testIdle
  sendPetCommand({ type: 'userIdle', idle: testIdle })
}

// ---------- Window ----------

export function createPetWindow(): BrowserWindow {
  const { x, y } = initialPosition()
  const win = new BrowserWindow({
    x,
    y,
    ...PET_WINDOW,
    // Windows: a "toolbar" window has no taskbar button and is left out of Alt+Tab.
    // macOS: a "panel" can float above fullscreen apps.
    ...(isWindows ? { type: 'toolbar' } : isMac ? { type: 'panel' } : {}),
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    title: 'Roast Pet',
    webPreferences: { ...secureWebPreferences, backgroundThrottling: true }
  })
  petWindow = win

  win.setAlwaysOnTop(true, 'screen-saver')
  if (isMac) win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })

  // Click-through by default. The cursor feed below tells the page when the cursor is over
  // the pet, and the page turns clicks back on for as long as it stays there.
  win.setIgnoreMouseEvents(true, { forward: true })

  win.once('ready-to-show', () => {
    if (isPetOnScreen()) win.showInactive()
  })
  win.webContents.on('did-finish-load', () => {
    if (isPetOnScreen()) startCursorFeed(win)
    sendPetCommand({ type: 'sound', enabled: soundOn() })
    applyAppearance()
    hooks?.onLoaded?.()
  })
  win.on('closed', () => {
    stopCursorFeed()
    endDrag()
    petWindow = null
  })
  // If the pet's page crashes or hangs, log it and bring the pet back.
  win.webContents.on('render-process-gone', (_e, details) => {
    log.error(`Pet renderer gone: ${details.reason} (exit ${details.exitCode})`)
    if (details.reason !== 'clean-exit' && !win.isDestroyed()) setTimeout(() => !win.isDestroyed() && win.webContents.reload(), 1000)
  })
  win.on('unresponsive', () => log.warn('Pet window unresponsive'))
  win.webContents.on('console-message', (e) => {
    if (e.level === 'error') log.error(`Pet page: ${e.message} (${e.sourceId.split('/').pop()}:${e.lineNumber})`)
  })

  loadPage(win, 'pet')
  return win
}

function personalityMenu(): MenuItemConstructorOptions {
  const current = loadState().personality ?? 'mix'
  return {
    label: 'Personality',
    submenu: [
      { label: 'Mix (surprise me)', type: 'radio', checked: current === 'mix', click: () => updateState({ personality: 'mix' }) },
      { type: 'separator' },
      ...PERSONALITIES.map(
        (p): MenuItemConstructorOptions => ({
          label: p.label,
          type: 'radio',
          checked: current === p.id,
          click: () => updateState({ personality: p.id })
        })
      )
    ]
  }
}

export function registerPetIpc(petHooks: PetHooks): void {
  hooks = petHooks
  ipcMain.on(IPC.petPoked, () => hooks?.onPoked())
  ipcMain.on(IPC.petReminderAction, (_e, id: unknown, action: unknown) => {
    if (typeof id === 'string' && (action === 'done' || action === 'snooze')) hooks?.onReminderAction?.(id, action)
  })
  ipcMain.on(IPC.petSetInteractive, (e, interactive: boolean) => {
    const win = BrowserWindow.fromWebContents(e.sender)
    if (!win || win !== getPetWindow()) return
    if (interactive) win.setIgnoreMouseEvents(false)
    else win.setIgnoreMouseEvents(true, { forward: true })
  })
  ipcMain.on(IPC.petDragStart, startDrag)
  ipcMain.on(IPC.petDragEnd, endDrag)
  ipcMain.handle(IPC.petGetPlacement, (): PetPlacement | null => {
    const win = getPetWindow()
    if (!win) return null
    const bounds = win.getBounds()
    const center = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 }
    return { window: bounds, workArea: screen.getDisplayNearestPoint(center).workArea }
  })
  ipcMain.on(IPC.petMoveTo, (_e, x: number, y: number) => {
    const win = getPetWindow()
    if (!win || dragTimer || !Number.isFinite(x) || !Number.isFinite(y)) return
    const center = { x: x + PET_WINDOW.width / 2, y: y + PET_WINDOW.height / 2 }
    const pos = clampToWorkArea(x, y, screen.getDisplayNearestPoint(center).workArea)
    placeAt(win, pos.x, pos.y)
  })
  ipcMain.on(IPC.petMoveEnd, () => {
    if (!dragTimer) settleOnScreen(true)
  })

  ipcMain.on(IPC.petContextMenu, (e) => {
    const win = BrowserWindow.fromWebContents(e.sender)
    if (!win) return
    const template: MenuItemConstructorOptions[] = [
      personalityMenu(),
      ...(hooks?.extraMenu?.() ?? []),
      { label: 'Sound', type: 'checkbox', checked: soundOn(), click: (item) => setSound(item.checked) },
      { label: 'Settings…', click: () => openSettingsWindow() },
      { type: 'separator' },
      { label: 'Quit Roast Pet', click: () => app.quit() }
    ]
    if (!app.isPackaged) template.unshift(...devMenu(), { type: 'separator' })
    Menu.buildFromTemplate(template).popup({ window: win })
  })

  // Monitor unplugged, resolution or taskbar changed: make sure the pet is still visible.
  const resettle = (): void => settleOnScreen(true)
  screen.on('display-removed', resettle)
  screen.on('display-metrics-changed', resettle)
}
