import Anthropic from '@anthropic-ai/sdk'

let client: Anthropic | null = null
let clientKey = ''

function getClient(apiKey: string): Anthropic {
  if (!client || clientKey !== apiKey) {
    // No retries: the whole roast has a 15 s budget, and a pre-written line is a fine fallback.
    client = new Anthropic({ apiKey, maxRetries: 0 })
    clientKey = apiKey
  }
  return client
}

/** Models that support server-side refusal fallbacks (Haiku doesn't). */
const supportsFallbacks = (model: string): boolean => /^claude-(opus-5|fable-5|sonnet-5-5)/.test(model)

/**
 * One short line from Claude. Only the short summary in `user` is sent (app names, minutes, time).
 * Returns '' when the model declines; the caller then uses a pre-written line.
 */
export async function claudeChat(
  apiKey: string,
  model: string,
  system: string,
  user: string,
  signal: AbortSignal
): Promise<string> {
  const response = await getClient(apiKey).beta.messages.create(
    {
      model,
      max_tokens: 1024,
      // A two-sentence joke needs little thinking: low effort keeps it fast and cheap.
      output_config: { effort: 'low' },
      ...(supportsFallbacks(model)
        ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const }
        : {}),
      system,
      messages: [{ role: 'user', content: user }]
    },
    { signal, timeout: 15_000 }
  )
  if (response.stop_reason === 'refusal') return ''
  return response.content
    .filter((block) => block.type === 'text')
    .map((block) => block.text)
    .join('')
}
