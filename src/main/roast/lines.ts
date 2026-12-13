import type { Mood, Personality } from '@shared/types'
import type { TriggerId, TriggerVars } from './rules'

/** trigger -> personality -> lines */
export type LineLibrary = Record<TriggerId, Record<Personality, string[]>>

const PLACEHOLDER = /\{(app|minutes|time|count)\}/g

/** Fill {app}, {minutes}, {time}, {count}. Missing values get a sensible stand-in. */
export function fillLine(line: string, vars: TriggerVars): string {
  return line.replace(PLACEHOLDER, (_m, key: keyof TriggerVars) => {
    const value = vars[key]
    if (value !== undefined && value !== '') return String(value)
    return { app: 'that app', minutes: 'so many', time: 'this late', count: 'so many' }[key]
  })
}

/**
 * Pick a line at random, avoiding the ones said recently. `recent` is updated in place and
 * kept short, so every line comes back around eventually.
 */
export function pickLine(lines: string[], recent: string[], keep = 12): string {
  const fresh = lines.filter((l) => !recent.includes(l))
  const pool = fresh.length ? fresh : lines
  const line = pool[Math.floor(Math.random() * pool.length)]
  recent.push(line)
  while (recent.length > keep) recent.shift()
  return line
}

/** The face the pet makes while saying a line, and right after it. */
export function moodFor(trigger: TriggerId, personality: Personality): { mood: Mood; afterMood?: Mood } {
  const base: Record<TriggerId, { mood: Mood; afterMood?: Mood }> = {
    distracted_long: { mood: 'judging', afterMood: 'laughing' },
    app_switching: { mood: 'judging', afterMood: 'laughing' },
    late_night: { mood: 'judging', afterMood: 'sleepy' },
    welcome_back: { mood: 'happy' },
    productive_session: { mood: 'happy' },
    repeat_site: { mood: 'angry', afterMood: 'laughing' },
    poked: { mood: 'judging', afterMood: 'laughing' }
  }
  const pick = { ...base[trigger] }
  if (personality === 'wholesome') {
    // Gentle teasing gets a kind face, and no laughing at you afterwards.
    if (pick.mood !== 'happy') pick.mood = 'happy'
    if (pick.afterMood === 'laughing') delete pick.afterMood
  } else if (personality === 'desi_mom' && pick.mood === 'judging') {
    pick.mood = 'angry'
  } else if (personality === 'gym_bro' && pick.mood === 'judging') {
    pick.mood = 'angry'
    pick.afterMood = 'happy'
  }
  return pick
}
