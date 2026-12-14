import type { AiSettings, DaySummary, Personality, RoastIntensity, RoastLanguage } from '@shared/types'
import type { TriggerId, TriggerVars } from '../roast/rules'

/** What the AI gets to know. Only app/site names, minutes and the time: never window titles. */
export interface RoastRequest {
  trigger: TriggerId
  vars: TriggerVars
  personality: Personality
  /** Local time, e.g. "1:10 AM". */
  time: string
  /** Today's top apps/sites, e.g. ["YouTube 47 min", "VS Code 12 min"]. */
  today: string[]
  /** Focus coach mode: practical, kind nudges instead of roasts. */
  coach?: boolean
}

const COACH =
  'a calm, encouraging focus coach: kind, practical nudges with one tiny concrete next step, a little playful, never preachy'

const PERSONAS: Record<Personality, string> = {
  savage: 'a savage stand-up comedian: sharp, witty roasts with perfect comic timing',
  wholesome: 'a wholesome, supportive best friend: gentle teasing wrapped in encouragement',
  desi_mom:
    'a dramatic Indian mom: scolding with love, comparing them to "Sharma ji ka beta", threatening to tell papa, offering food',
  gym_bro: 'an over-hyped gym bro: everything is gains, reps, PRs, hydration and "let\'s go champ"',
  professor: 'a disappointed old professor: dry, formal, academic sarcasm, grading their choices'
}

const LANGUAGES: Record<RoastLanguage, string> = {
  english: 'Write in English.',
  hinglish: 'Write in Hinglish: casual Hindi and English mixed, Hindi words in Latin letters (like "beta, kya kar rahe ho?").',
  hindi: 'Write in simple Hindi using Devanagari script.'
}

const INTENSITY: Record<RoastIntensity, string> = {
  mild: 'Keep it light and gentle.',
  medium: 'Make it cheeky and funny.',
  spicy: 'Make it bold and savage, but still playful.'
}

const NICE: TriggerId[] = ['welcome_back', 'productive_session']

/** The system prompt: who the pet is and the hard rules. */
export function systemPrompt(personality: Personality, settings: AiSettings, coach = false): string {
  return [
    'You are Roast Pet, a tiny cute blob that lives on the user\'s desktop and reacts to how they spend their time.',
    `Your personality: ${coach ? COACH : PERSONAS[personality]}.`,
    LANGUAGES[settings.language],
    INTENSITY[settings.intensity],
    'Rules:',
    '- Reply with ONE line of at most 2 short sentences (under 200 characters). At most one emoji.',
    '- Talk directly to the user. Be funny and clever, like a friend teasing them.',
    '- Only joke about what they are doing: the apps, the minutes, the time of day.',
    '- Never joke about appearance, body, weight, health, family, religion, caste, gender, money or anything sensitive. No swearing, no insults, no slurs.',
    '- Output only the line itself. No quotes, no explanations, no hashtags.'
  ].join('\n')
}

function situation(trigger: TriggerId, v: TriggerVars): string {
  switch (trigger) {
    case 'distracted_long':
      return `They have been on ${v.app ?? 'a distracting app'} for ${v.minutes ?? 'many'} minutes straight instead of working.`
    case 'app_switching':
      return `They switched between apps ${v.count ?? 'many'} times in the last 5 minutes and can't focus.`
    case 'late_night':
      return `It is ${v.time ?? 'very late'} at night and they are still on the computer.`
    case 'welcome_back':
      return `They just came back after ${v.minutes ?? 'a while'} minutes away from the computer.`
    case 'productive_session':
      return `They just finished ${v.minutes ?? 'a long'} minutes of focused work${v.app ? ` in ${v.app}` : ''}.`
    case 'repeat_site':
      return `They opened ${v.app ?? 'the same distracting site'} ${v.count ?? 'many'} times in the last 30 minutes.`
    case 'poked':
      return 'They just poked you (clicked on you) for fun.'
  }
}

/** The user message: the short activity summary. This is all that is sent to the model. */
export function userPrompt(req: RoastRequest): string {
  const goal = NICE.includes(req.trigger)
    ? 'Hype them up and praise them (a tiny tease is fine).'
    : req.trigger === 'poked'
      ? 'React to the poke in character.'
      : req.coach
        ? 'Gently nudge them back to focus with one small next step.'
        : 'Roast them for it.'
  return [
    `Situation: ${situation(req.trigger, req.vars)}`,
    req.today.length ? `Today so far: ${req.today.join(', ')}.` : '',
    `Local time: ${req.time}.`,
    goal
  ]
    .filter(Boolean)
    .join('\n')
}

/** Today's top apps/sites as "Name N min" (names only, from local stats). */
export function topToday(summary: DaySummary, count = 3): string[] {
  return [...summary.entries]
    .sort((a, b) => b.seconds - a.seconds)
    .filter((e) => e.seconds >= 60)
    .slice(0, count)
    .map((e) => `${e.name} ${Math.round(e.seconds / 60)} min`)
}

// Words a roast must never contain. If the model slips, we use a pre-written line instead.
const BANNED =
  /\b(fat|ugly|stupid|idiot|dumb|moron|retard\w*|loser|kill|suicide|die|dead|depress\w*|hate you|bitch|fuck\w*|shit\w*|bastard|chutiya|bhenchod|madarchod|behenchod|gandu|harami|kamina|kutt[aei])\b/i

/**
 * Clean the model's reply: drop reasoning tags, quotes, markdown and labels; keep at most two
 * sentences. Returns null if nothing usable (or something unkind) is left.
 */
export function cleanReply(raw: string): string | null {
  let text = raw.replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/<\/?think>/gi, '')
  const line = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l.length > 0)
  if (!line) return null
  text = line
    .replace(/^(roast pet|pet|assistant|reply|line)\s*:\s*/i, '')
    .replace(/[*_`#]+/g, '')
    .replace(/^["'“”‘’«»]+|["'“”‘’«»]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()

  // At most two sentences.
  const sentences = text.match(/[^.!?।]+[.!?।]+["'”’)]*\s*(\p{Extended_Pictographic}️?\s*)*|[^.!?।]+$/gu) ?? [text]
  text = sentences.slice(0, 2).join('').trim()

  if (text.length < 4 || text.length > 240) return null
  if (BANNED.test(text)) return null
  return text
}
