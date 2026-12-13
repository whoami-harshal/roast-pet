import { contextBridge, ipcRenderer } from 'electron'
import { IPC, type CursorPoint, type RoastPetApi } from '@shared/types'

// The only bridge between renderers and the main process. Keep it small and explicit.
const api: RoastPetApi = {
  openSettings: () => ipcRenderer.send(IPC.openSettings),
  getAppInfo: () => ipcRenderer.invoke(IPC.getAppInfo),
  setInteractive: (interactive) => ipcRenderer.send(IPC.petSetInteractive, interactive),
  dragStart: () => ipcRenderer.send(IPC.petDragStart),
  dragEnd: () => ipcRenderer.send(IPC.petDragEnd),
  showContextMenu: () => ipcRenderer.send(IPC.petContextMenu),
  onCursor: (callback) => {
    const listener = (_e: Electron.IpcRendererEvent, point: CursorPoint): void => callback(point)
    ipcRenderer.on(IPC.petCursor, listener)
    return () => ipcRenderer.removeListener(IPC.petCursor, listener)
  }
}

contextBridge.exposeInMainWorld('roastPet', api)
