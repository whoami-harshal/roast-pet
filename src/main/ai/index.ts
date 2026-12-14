import type { Personality } from '@shared/types'
import { getTodaySummary } from '../activity/db'
import type { TriggerId, TriggerVars } from '../roast/rules'
import { claudeChat } from './claude'
import { checkOllama, ollamaChat, pickModel, warmUp } from './ollama'
import { cleanReply, systemPrompt, topToday, userPrompt, type RoastRequest } from './prompt'
import { getAiSettings, getClaudeApiKey } from './settings'
import { log } from '../log'

/** The most an AI line may take, start to finish. After that: a pre-written line. */
export const AI_TIMEOUT_MS = 15_000

/**
 * Ask the chosen AI for a line. `thinking(true)` is called only once a model is actually
 * writing (so there's no flash of the animation when AI is off or Ollama isn't running), and
 * always followed by `thinking(false)`. Returns null on any problem: the caller falls back to
 * the pre-written lines, silently.
 */
export async function generateAiLine(
  trigger: TriggerId,
  vars: TriggerVars,
  personality: Personality,
  time: string,
  thinking: (on: boolean) => void,
  coach = false
): Promise<string | null> {
  const settings = getAiSettings()
  if (settings.provider === 'off') return null

  const req: RoastRequest = { trigger, vars, personality, time, today: topToday(getTodaySummary()), coach }
  const system = systemPrompt(personality, settings, coach)
  const user = userPrompt(req)
  const signal = AbortSignal.timeout(AI_TIMEOUT_MS)

  let run: (() => Promise<string>) | null = null
  let onTimeout: (() => void) | null = null
  if (settings.provider === 'ollama') {
    const status = await checkOllama()
    const model = status.running ? pickModel(settings.ollamaModel, status.models) : null
    if (!model) return null
    run = () => ollamaChat(model, system, user, signal)
    onTimeout = () => warmUp(model) // probably still loading from disk: finish that for next time
  } else if (settings.provider === 'claude') {
    const key = getClaudeApiKey()
    if (!key) return null
    run = () => claudeChat(key, settings.claudeModel, system, user, signal)
  }
  if (!run) return null

  thinking(true)
  try {
    return cleanReply(await run())
  } catch (err) {
    if (signal.aborted) onTimeout?.()
    log.warn(`AI roast failed (${settings.provider})`, err instanceof Error ? err.message : err)
    return null
  } finally {
    thinking(false)
  }
}

/** Load the local model ahead of time (on start and when the user comes back), if Ollama is in use. */
export async function prepareAi(): Promise<void> {
  const settings = getAiSettings()
  if (settings.provider !== 'ollama') return
  const status = await checkOllama(0)
  const model = status.running ? pickModel(settings.ollamaModel, status.models) : null
  if (model) warmUp(model)
}
