/**
 * Local AI through Ollama (https://ollama.com). Everything stays on this computer: the address
 * is fixed to this machine, so lines can't be sent anywhere else by accident.
 */
const OLLAMA_URL = 'http://127.0.0.1:11434'
/** Keep the model in memory this long after a roast, so the next one is quick. */
const KEEP_ALIVE = '20m'

export interface OllamaStatus {
  running: boolean
  /** Installed models, smallest first. */
  models: { name: string; size: number }[]
  checkedAt: number
}

let status: OllamaStatus = { running: false, models: [], checkedAt: 0 }

export function ollamaStatus(): OllamaStatus {
  return status
}

/** Is Ollama running, and which models are installed? Cached for 30 s; cheap when it's not running. */
export async function checkOllama(maxAgeMs = 30_000): Promise<OllamaStatus> {
  if (Date.now() - status.checkedAt < maxAgeMs) return status
  try {
    const res = await fetch(`${OLLAMA_URL}/api/tags`, { signal: AbortSignal.timeout(1500) })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const body = (await res.json()) as { models?: { name: string; size?: number }[] }
    const models = (body.models ?? [])
      .filter((m) => !/embed/i.test(m.name)) // embedding models can't chat
      .map((m) => ({ name: m.name, size: m.size ?? 0 }))
      .sort((a, b) => a.size - b.size)
    status = { running: true, models, checkedAt: Date.now() }
  } catch {
    status = { running: false, models: [], checkedAt: Date.now() }
  }
  return status
}

/** The configured model if installed, else the smallest installed one (never a surprise 70B). */
export function pickModel(wanted: string, models: OllamaStatus['models']): string | null {
  const names = models.map((m) => m.name)
  const match = names.find((n) => n === wanted || n === `${wanted}:latest` || n.replace(/:latest$/, '') === wanted)
  return match ?? names[0] ?? null
}

/** Load the model into memory in the background (no timeout), so the next roast is fast. */
export function warmUp(model: string): void {
  void fetch(`${OLLAMA_URL}/api/generate`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ model, keep_alive: KEEP_ALIVE })
  }).catch(() => undefined)
}

export async function ollamaChat(model: string, system: string, user: string, signal: AbortSignal): Promise<string> {
  const res = await fetch(`${OLLAMA_URL}/api/chat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    signal,
    body: JSON.stringify({
      model,
      stream: false,
      keep_alive: KEEP_ALIVE,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user }
      ],
      // Short answers and a small context keep it quick on a laptop CPU.
      options: { temperature: 0.95, top_p: 0.95, num_predict: 90, num_ctx: 1024 }
    })
  })
  if (!res.ok) throw new Error(`Ollama HTTP ${res.status}`)
  const body = (await res.json()) as { message?: { content?: string } }
  return body.message?.content ?? ''
}
