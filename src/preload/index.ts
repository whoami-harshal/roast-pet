import { contextBridge, ipcRenderer } from 'electron'
import { IPC, type RoastPetApi } from '@shared/types'

// The only bridge between renderers and the main process. Keep it small and explicit.
const api: RoastPetApi = {
  openSettings: () => ipcRenderer.send(IPC.openSettings),
  getAppInfo: () => ipcRenderer.invoke(IPC.getAppInfo)
}

contextBridge.exposeInMainWorld('roastPet', api)
