import { dialog, shell, systemPreferences } from 'electron'
import { loadState, updateState } from '../store'

/**
 * macOS needs two permissions to see what you're doing:
 * - Screen Recording: to read window titles (which website, which document).
 * - Accessibility: to read browser URLs (more accurate site detection).
 * Without them the pet still works, it just sees app names only.
 */
export function macPermissions(): { screenRecording: boolean; accessibility: boolean } {
  if (process.platform !== 'darwin') return { screenRecording: true, accessibility: true }
  return {
    screenRecording: systemPreferences.getMediaAccessStatus('screen') === 'granted',
    accessibility: systemPreferences.isTrustedAccessibilityClient(false)
  }
}

const SETTINGS_URL = {
  screenRecording: 'x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture',
  accessibility: 'x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility'
}

/**
 * If a permission is missing, explain it in plain words (at most once a day) and offer to open
 * the right System Settings page. `say` lets the pet introduce the dialog in character.
 */
export async function explainMissingMacPermissions(say: (text: string) => void): Promise<void> {
  if (process.platform !== 'darwin') return
  const perms = macPermissions()
  if (perms.screenRecording && perms.accessibility) return

  const today = new Date().toDateString()
  if (loadState().macPermissionHelpShown === today) return
  updateState({ macPermissionHelpShown: today })

  say("I can only see app names right now 🙈 Give me permission and I'll judge you properly!")

  const missing = [
    !perms.screenRecording && '• Screen Recording: lets me see which website or document is open.',
    !perms.accessibility && '• Accessibility: lets me read browser addresses for better site detection.'
  ].filter(Boolean)

  const { response } = await dialog.showMessageBox({
    type: 'info',
    title: 'Roast Pet needs a permission',
    message: 'Let Roast Pet see which app and website you are using',
    detail: [
      ...missing,
      '',
      'Everything stays on this Mac. Roast Pet only keeps app/site names and minutes, never what is on your screen.',
      '',
      'Click "Open System Settings", switch Roast Pet on, then restart Roast Pet.'
    ].join('\n'),
    buttons: ['Open System Settings', 'Later'],
    defaultId: 0,
    cancelId: 1
  })
  if (response !== 0) return

  // Asking once adds Roast Pet to the list in System Settings, so the user can switch it on.
  if (!perms.accessibility) systemPreferences.isTrustedAccessibilityClient(true)
  if (!perms.screenRecording) {
    try {
      const { activeWindow } = await import('get-windows')
      await activeWindow({ screenRecordingPermission: true, accessibilityPermission: false })
    } catch {
      /* the prompt is what we wanted */
    }
  }
  await shell.openExternal(perms.screenRecording ? SETTINGS_URL.accessibility : SETTINGS_URL.screenRecording)
}
