import { safeStorage } from 'electron'
import { DEFAULT_AI_SETTINGS, type AiSettings } from '@shared/types'
import { loadState, updateState } from '../store'

export function getAiSettings(): AiSettings {
  return { ...DEFAULT_AI_SETTINGS, ...loadState().ai }
}

export function updateAiSettings(patch: Partial<AiSettings>): void {
  updateState({ ai: { ...loadState().ai, ...patch } })
}

/**
 * Save the user's cloud API key, encrypted with the OS keychain (DPAPI on Windows, Keychain on
 * macOS). Pass an empty string to remove it. Returns false if the OS can't encrypt.
 */
export function setClaudeApiKey(key: string): boolean {
  const trimmed = key.trim()
  if (!trimmed) {
    updateState({ claudeKeyEncrypted: undefined })
    return true
  }
  if (!safeStorage.isEncryptionAvailable()) return false
  updateState({ claudeKeyEncrypted: safeStorage.encryptString(trimmed).toString('base64') })
  return true
}

/** The saved key, or ANTHROPIC_API_KEY from the environment (handy while developing). */
export function getClaudeApiKey(): string | null {
  const saved = loadState().claudeKeyEncrypted
  if (saved && safeStorage.isEncryptionAvailable()) {
    try {
      return safeStorage.decryptString(Buffer.from(saved, 'base64'))
    } catch {
      // Encrypted on another machine or user account: treat as missing.
    }
  }
  return process.env['ANTHROPIC_API_KEY']?.trim() || null
}
