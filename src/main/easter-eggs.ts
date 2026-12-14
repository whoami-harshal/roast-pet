import type { Mood, PetCommand } from '@shared/types'
import { localDay } from './activity/db'
import type { ActivitySample } from './activity/tracker'
import { loadState, updateState } from './store'

const GAMES = ['Steam', 'Epic Games', 'Xbox', 'Riot / Valorant / League', 'Minecraft', 'Roblox', 'Other games']

interface Egg {
  key: string
  lines: string[]
  mood: Mood
  afterMood?: Mood
  command?: PetCommand['type']
  achievement?: string
}

/** Opening these apps or sites gets a reaction (each at most once a day). */
function eggForApp(name: string): Egg | null {
  if (GAMES.includes(name)) {
    return {
      key: 'game',
      lines: [
        'Ooh, gaming? Take me with you! 🎮',
        `${name}? Okay, but I'm player two. 🕹️`,
        "Gamer mode activated. I'll pretend I didn't see this. 👀"
      ],
      mood: 'happy',
      afterMood: 'laughing',
      command: 'dance',
      achievement: 'player_one'
    }
  }
  switch (name) {
    case 'GitHub':
      return { key: 'github', lines: ['GitHub! Go get those green squares 🟩', 'Ooh, GitHub. Commit something beautiful. 💚'], mood: 'happy', command: 'celebrate' }
    case 'ChatGPT':
      return {
        key: 'chatgpt',
        lines: ["ChatGPT? I'm right HERE. 😤", 'Asking another AI? Wow. Okay. Cool. Fine. 🙂'],
        mood: 'angry',
        afterMood: 'laughing',
        achievement: 'jealous'
      }
    case 'Claude':
      return { key: 'claude', lines: ['Claude, huh? Fine. At least it\'s family. 😌'], mood: 'judging', afterMood: 'happy', achievement: 'jealous' }
    case 'Stack Overflow':
      return { key: 'stackoverflow', lines: ['Stack Overflow! Copy-paste responsibly. 👀', 'Ah yes, the ancient scrolls. 📜'], mood: 'judging' }
    case 'LeetCode':
      return { key: 'leetcode', lines: ["LeetCode? Sharma ji's son is shaking. 🧠", 'LeetCode grind! Two Sum, here we go. 💪'], mood: 'happy' }
    case 'Spotify':
      return { key: 'spotify', lines: ['Ooh, music! 🎶', 'Put on a banger, I have moves. 💃'], mood: 'happy', command: 'dance' }
    default:
      return null
  }
}

/** Things that depend on the date and time. */
function eggForTime(at: Date, hatchedAt: number | undefined): Egg | null {
  const h = at.getHours()
  const m = at.getMinutes()
  if (h % 12 === 11 && m === 11) {
    return {
      key: h < 12 ? 'wish-am' : 'wish-pm',
      lines: ["11:11, make a wish! ✨ Mine is that you close one tab.", '11:11! Quick, wish for fewer meetings. ✨'],
      mood: 'happy',
      command: 'celebrate',
      achievement: 'wish'
    }
  }
  if (at.getMonth() === 0 && at.getDate() === 1) {
    return { key: 'new-year', lines: ['Happy New Year! 🎆 New year, same tabs?'], mood: 'laughing', command: 'celebrate' }
  }
  if (hatchedAt) {
    const born = new Date(hatchedAt)
    const years = at.getFullYear() - born.getFullYear()
    if (years > 0 && born.getMonth() === at.getMonth() && born.getDate() === at.getDate()) {
      return {
        key: 'birthday',
        lines: [`It's my birthday! 🎂 I hatched ${years} year${years === 1 ? '' : 's'} ago today. Cake?`],
        mood: 'laughing',
        command: 'celebrate'
      }
    }
  }
  if (at.getDay() === 5 && h >= 17 && h < 22) {
    return { key: 'friday', lines: ["It's Friday evening! Close the laptop and go live a little. 🎉"], mood: 'laughing', command: 'dance' }
  }
  if (at.getDay() === 1 && h >= 8 && h < 11) {
    return { key: 'monday', lines: ["Monday again? Let's get it over with. ☕"], mood: 'sleepy', afterMood: 'idle' }
  }
  return null
}

export interface EasterEggDeps {
  /** Say a non-roast line (returns false if the pet may not talk right now). */
  say: (text: string, mood: Mood, afterMood?: Mood, always?: boolean) => boolean
  command: (command: PetCommand) => void
  unlock: (achievement: string) => void
}

/**
 * Little surprises: reactions to opening a game, GitHub, another AI or music, and to dates and
 * times like 11:11 or the pet's birthday. Each fires at most once a day. Falling asleep on the
 * taskbar while you're away lives in the pet page (behavior.ts).
 */
export class EasterEggs {
  private lastName: string | null = null

  constructor(private readonly deps: EasterEggDeps) {}

  onSample(sample: ActivitySample): void {
    if (sample.away) return
    const name = sample.current?.name ?? null
    if (name && name !== this.lastName) {
      const egg = eggForApp(name)
      if (egg) this.fire(egg)
    }
    if (name) this.lastName = name
    const timeEgg = eggForTime(new Date(sample.at), loadState().hatchedAt)
    if (timeEgg) this.fire(timeEgg)
  }

  /** The user shook the pet while dragging it. */
  onShaken(): void {
    this.deps.command({ type: 'dizzy' })
    const lines = ["Stop shaking me! I'm jelly, not a smoothie! 🫨", 'Whoa whoa whoa. The room is spinning. 😵‍💫', 'I am NOT a snow globe! 🫨']
    this.deps.say(lines[Math.floor(Math.random() * lines.length)], 'angry', 'laughing', true)
    this.deps.unlock('smoothie')
  }

  private fire(egg: Egg): void {
    const shown = loadState().eggsShown ?? {}
    const today = localDay()
    if (shown[egg.key] === today) return
    const text = egg.lines[Math.floor(Math.random() * egg.lines.length)]
    if (!this.deps.say(text, egg.mood, egg.afterMood)) return
    // Keep only today's keys, so the record never grows.
    const kept = Object.fromEntries(Object.entries(shown).filter(([, day]) => day === today))
    updateState({ eggsShown: { ...kept, [egg.key]: today } })
    if (egg.command) this.deps.command({ type: egg.command } as PetCommand)
    if (egg.achievement) this.deps.unlock(egg.achievement)
  }
}
