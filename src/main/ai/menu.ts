import { dialog, type MenuItemConstructorOptions } from 'electron'
import type { AiProvider, RoastIntensity, RoastLanguage } from '@shared/types'
import { prepareAi } from '.'
import { checkOllama, ollamaStatus } from './ollama'
import { getAiSettings, getClaudeApiKey, updateAiSettings } from './settings'

/** Small and fast enough for a laptop without a GPU (a few seconds per line on the CPU). */
const RECOMMENDED_MODELS = ['llama3.2:3b', 'qwen2.5:3b', 'gemma3:4b']

/** Ask before anything leaves the device. */
async function enableCloud(): Promise<void> {
  if (!getClaudeApiKey()) {
    await dialog.showMessageBox({
      type: 'info',
      message: 'Claude needs your API key',
      detail:
        'Cloud roasts use your own Anthropic API key. You can paste it in Settings (coming soon). ' +
        'Until then the pet keeps using local AI or its pre-written lines.',
      buttons: ['OK']
    })
    return
  }
  const { response } = await dialog.showMessageBox({
    type: 'question',
    message: 'Use Claude (cloud) for roasts?',
    detail:
      'For each roast, Roast Pet will send Anthropic a short summary like "YouTube 47 min, VS Code 12 min, 1:10 AM" ' +
      'and the personality. Window titles, URLs and anything private are never sent. Your API key is billed per roast.',
    buttons: ['Use Claude', 'Cancel'],
    defaultId: 0,
    cancelId: 1
  })
  if (response === 0) updateAiSettings({ provider: 'claude' })
}

function setProvider(provider: AiProvider): void {
  if (provider === 'claude') {
    void enableCloud()
    return
  }
  updateAiSettings({ provider })
  if (provider === 'ollama') void prepareAi()
}

function radio<T extends string>(items: [T, string][], current: T, set: (v: T) => void): MenuItemConstructorOptions[] {
  return items.map(([value, label]) => ({ label, type: 'radio', checked: current === value, click: () => set(value) }))
}

/** "AI roasts" submenu for the pet's right-click menu (until the settings window exists). */
export function aiMenu(): MenuItemConstructorOptions {
  const s = getAiSettings()
  const status = ollamaStatus()
  void checkOllama() // refresh for next time the menu opens

  const installed = status.models.map((m) => m.name)
  const modelItems: MenuItemConstructorOptions[] = status.running
    ? installed.length
      ? installed.map((name) => ({
          label: name,
          type: 'radio',
          checked: name === s.ollamaModel || name === `${s.ollamaModel}:latest`,
          click: () => {
            updateAiSettings({ ollamaModel: name })
            void prepareAi()
          }
        }))
      : [{ label: `No models yet. Try: ollama pull ${RECOMMENDED_MODELS[0]}`, enabled: false }]
    : [{ label: 'Ollama is not running (using pre-written lines)', enabled: false }]

  return {
    label: 'AI roasts',
    submenu: [
      ...radio<AiProvider>(
        [
          ['off', 'Off (pre-written lines only)'],
          ['ollama', 'Local AI (Ollama)'],
          ['claude', 'Claude (cloud, your API key)…']
        ],
        s.provider,
        setProvider
      ),
      { type: 'separator' },
      { label: 'Ollama model', submenu: modelItems },
      {
        label: 'Language',
        submenu: radio<RoastLanguage>(
          [
            ['english', 'English'],
            ['hinglish', 'Hinglish'],
            ['hindi', 'Hindi']
          ],
          s.language,
          (language) => updateAiSettings({ language })
        )
      },
      {
        label: 'Intensity',
        submenu: radio<RoastIntensity>(
          [
            ['mild', 'Mild'],
            ['medium', 'Medium'],
            ['spicy', 'Spicy 🌶️']
          ],
          s.intensity,
          (intensity) => updateAiSettings({ intensity })
        )
      }
    ]
  }
}
