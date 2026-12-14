import { app, ipcMain } from 'electron'
import {
  IPC,
  type ActivityConfig,
  type AppRule,
  type Category,
  type DataOverview,
  type OllamaInfo,
  type Reminder,
  type SettingsPatch,
  type SiteRule
} from '@shared/types'
import { deleteAllActivity, getDayTotals, getTodaySummary } from './activity/db'
import { getActivityConfig, saveActivityConfig } from './activity/config'
import { prepareAi } from './ai'
import { checkOllama } from './ai/ollama'
import { topToday, userPrompt } from './ai/prompt'
import { getAiSettings, setClaudeApiKey, updateAiSettings } from './ai/settings'
import type { Reminders } from './reminders'
import type { Roaster } from './roast/roaster'
import { clockTime, type Trigger } from './roast/rules'
import { getSettingsView, updateSettings } from './settings'
import { updateState } from './store'

const CATEGORIES: Category[] = ['productive', 'neutral', 'distracting']

const strings = (v: unknown, max = 200): string[] =>
  Array.isArray(v)
    ? [...new Set(v.map((s) => String(s).trim().slice(0, 80)).filter(Boolean))].slice(0, max)
    : []

/** Check an edited activity config from the settings window (never trust a renderer). */
function sanitizeConfig(input: ActivityConfig): ActivityConfig {
  const current = getActivityConfig()
  const rule = (r: AppRule | SiteRule): AppRule | SiteRule | null => {
    const name = String(r?.name ?? '').trim().slice(0, 60)
    const match = strings(r?.match, 20)
    if (!name || !match.length) return null
    const category = CATEGORIES.includes(r.category) ? r.category : 'neutral'
    return 'media' in r && r.media ? { name, match, category, media: true } : { name, match, category }
  }
  return {
    version: 1,
    apps: (Array.isArray(input?.apps) ? input.apps : current.apps).map(rule).filter((r) => r !== null).slice(0, 500),
    sites: (Array.isArray(input?.sites) ? input.sites : current.sites).map(rule).filter((r) => r !== null).slice(0, 500),
    browsers: Array.isArray(input?.browsers) ? strings(input.browsers, 50) : current.browsers,
    privacy: {
      blockedApps: strings(input?.privacy?.blockedApps),
      blockedKeywords: strings(input?.privacy?.blockedKeywords)
    }
  }
}

/** Exactly what an AI would be sent right now, built from today's real (local) data. */
function aiPreview(roaster: Roaster): string {
  const today = getTodaySummary()
  const top = today.entries.find((e) => e.category === 'distracting') ?? today.entries[0]
  return userPrompt({
    trigger: 'distracted_long',
    vars: { app: top?.name ?? 'YouTube', minutes: 20 },
    personality: roaster.personality(),
    time: clockTime(Date.now()),
    today: topToday(today)
  })
}

export function registerSettingsIpc(deps: { roaster: Roaster; reminders: Reminders; sampleTrigger: () => Trigger }): void {
  const { roaster, reminders } = deps

  ipcMain.handle(IPC.settingsGet, () => getSettingsView())
  ipcMain.handle(IPC.settingsUpdate, (_e, patch: SettingsPatch) => {
    const view = updateSettings(patch ?? {})
    if (patch?.ai?.provider === 'ollama' || patch?.ai?.ollamaModel) void prepareAi()
    return view
  })
  ipcMain.handle(IPC.settingsSetApiKey, (_e, key: unknown) => {
    if (typeof key !== 'string' || key.length > 500) return false
    const ok = setClaudeApiKey(key)
    // Key removed while cloud roasts were on: go back to local AI.
    if (ok && !key.trim() && getAiSettings().provider === 'claude') updateAiSettings({ provider: 'ollama' })
    return ok
  })
  ipcMain.handle(IPC.aiOllamaStatus, async (): Promise<OllamaInfo> => {
    const status = await checkOllama(0)
    return { running: status.running, models: status.models.map((m) => m.name) }
  })
  ipcMain.handle(IPC.aiTest, async () => {
    const reaction = await roaster.test(deps.sampleTrigger())
    return reaction ? { text: reaction.text, source: reaction.source } : { text: 'Busy talking already, try again in a moment.', source: 'library' }
  })

  ipcMain.handle(IPC.activityConfigGet, () => getActivityConfig())
  ipcMain.handle(IPC.activityConfigSave, (_e, config: ActivityConfig) => saveActivityConfig(sanitizeConfig(config)))

  ipcMain.handle(IPC.remindersGet, () => reminders.list())
  ipcMain.handle(IPC.remindersSave, (_e, list: Reminder[]) => reminders.save(list))

  ipcMain.handle(
    IPC.dataOverview,
    (): DataOverview => ({
      days: getDayTotals().slice(0, 30),
      today: getTodaySummary(),
      aiPreview: aiPreview(roaster),
      aiProvider: getAiSettings().provider,
      folder: app.getPath('userData'),
      reminderCount: reminders.list().length
    })
  )
  ipcMain.handle(IPC.dataDeleteAll, () => {
    deleteAllActivity()
    // Today's pet lines mention app names too.
    updateState({ saidToday: undefined })
    roaster.clearHistory()
  })
}
