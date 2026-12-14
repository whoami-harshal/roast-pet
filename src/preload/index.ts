import { contextBridge, ipcRenderer } from 'electron'
import { IPC, type CursorPoint, type PetCommand, type RoastPetApi } from '@shared/types'

function subscribe<T>(channel: string, callback: (value: T) => void): () => void {
  const listener = (_e: Electron.IpcRendererEvent, value: T): void => callback(value)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

// The only bridge between renderers and the main process. Keep it small and explicit.
const api: RoastPetApi = {
  openSettings: () => ipcRenderer.send(IPC.openSettings),
  getAppInfo: () => ipcRenderer.invoke(IPC.getAppInfo),
  setInteractive: (interactive) => ipcRenderer.send(IPC.petSetInteractive, interactive),
  dragStart: () => ipcRenderer.send(IPC.petDragStart),
  dragEnd: () => ipcRenderer.send(IPC.petDragEnd),
  showContextMenu: () => ipcRenderer.send(IPC.petContextMenu),
  onCursor: (callback) => subscribe<CursorPoint>(IPC.petCursor, callback),
  onCommand: (callback) => subscribe<PetCommand>(IPC.petCommand, callback),
  getPlacement: () => ipcRenderer.invoke(IPC.petGetPlacement),
  moveTo: (x, y) => ipcRenderer.send(IPC.petMoveTo, x, y),
  moveEnd: () => ipcRenderer.send(IPC.petMoveEnd),
  poked: () => ipcRenderer.send(IPC.petPoked),
  getTodaySummary: () => ipcRenderer.invoke(IPC.activityTodaySummary),
  reminderAction: (id, action) => ipcRenderer.send(IPC.petReminderAction, id, action),
  getSettings: () => ipcRenderer.invoke(IPC.settingsGet),
  updateSettings: (patch) => ipcRenderer.invoke(IPC.settingsUpdate, patch),
  setClaudeKey: (key) => ipcRenderer.invoke(IPC.settingsSetApiKey, key),
  getOllamaStatus: () => ipcRenderer.invoke(IPC.aiOllamaStatus),
  testAi: () => ipcRenderer.invoke(IPC.aiTest),
  getActivityConfig: () => ipcRenderer.invoke(IPC.activityConfigGet),
  saveActivityConfig: (config) => ipcRenderer.invoke(IPC.activityConfigSave, config),
  getReminders: () => ipcRenderer.invoke(IPC.remindersGet),
  saveReminders: (reminders) => ipcRenderer.invoke(IPC.remindersSave, reminders),
  getDataOverview: () => ipcRenderer.invoke(IPC.dataOverview),
  deleteAllData: () => ipcRenderer.invoke(IPC.dataDeleteAll),
  getProgress: () => ipcRenderer.invoke(IPC.progressGet),
  setAccessoryWorn: (id, worn) => ipcRenderer.invoke(IPC.progressSetWorn, id, worn),
  getReport: () => ipcRenderer.invoke(IPC.reportGet),
  openReport: () => ipcRenderer.send(IPC.reportOpen),
  saveReport: (png) => ipcRenderer.invoke(IPC.reportSave, png),
  copyReport: (png) => ipcRenderer.invoke(IPC.reportCopy, png),
  finishOnboarding: (result) => ipcRenderer.send(IPC.onboardingFinish, result),
  showFolder: (which) => ipcRenderer.send(IPC.showFolder, which)
}

contextBridge.exposeInMainWorld('roastPet', api)
