import type { Mood, Personality } from '@shared/types'

/**
 * How each personality delivers a reminder. {task} is what the user typed ("drink water").
 * The task is shown as typed, so the templates work with short commands or phrases.
 */
const ASK: Record<Personality, string[]> = {
  savage: [
    'Reminder: {task}. Yes, now. No, "in a minute" is not a time ⏰',
    'Hey. {task}. I\'m not asking twice. Okay, I am, but I\'ll be annoying about it 🙄',
    'Your past self wanted you to {task}. Don\'t let them down like you let me down 💀'
  ],
  wholesome: [
    'Gentle reminder: {task} 💛 You\'ve got this!',
    'Hey friend, time to {task} ✨ Future you says thanks!',
    'Little nudge: {task} 🌸 Take care of yourself!'
  ],
  desi_mom: [
    'Beta! {task}! Kitni baar bolna padega? 😤',
    '{task}, abhi ke abhi! Phir mat kehna mummy ne yaad nahi dilaya 🩴',
    'Suno! {task}. Sharma ji ka beta toh kab ka kar chuka 🙄'
  ],
  gym_bro: [
    'Champ! Time to {task}! Discipline is a muscle 💪',
    'Bro, {task}. NOW. Let\'s GOOO 🔥',
    'Reminder rep incoming: {task}! No skipping, legend 🏋️'
  ],
  professor: [
    'A reminder, as per your own syllabus: {task} 📚',
    'Please {task}. This will be on the exam 🎓',
    'Kindly attend to the following: {task}. Punctuality is graded 📝'
  ]
}

const DONE: Record<Personality, string[]> = {
  savage: ['Wow, you actually did it. Character development 👏', 'Done? Okay, I\'m mildly impressed. Mildly.'],
  wholesome: ['Yay, well done! 💛', 'Proud of you! ✨'],
  desi_mom: ['Shabaash beta! 🥹', 'Good! Aise hi baat maana karo 😌'],
  gym_bro: ['THAT\'S A PR, BRO! 🏆', 'Nice rep, champ! 💪'],
  professor: ['Acceptable. Full marks 📝', 'Excellent. Noted in your file 🎓']
}

const SNOOZE: Record<Personality, string[]> = {
  savage: ['Fine. 10 minutes. I\'m counting 👀', 'Snoozed. Procrastination level: expert 🙃'],
  wholesome: ['Okay! I\'ll remind you again in 10 minutes 💛', 'No worries, 10 more minutes ✨'],
  desi_mom: ['10 minute! Usse zyada nahi, samjhe? 😤', 'Theek hai, 10 minute. Phir main aaungi 🩴'],
  gym_bro: ['10 min rest between sets. Then we go 💪', 'Okay champ, 10 min. Then no excuses 🔥'],
  professor: ['An extension of 10 minutes. Don\'t make it a habit 📚', 'Very well. 10 minutes 🧐']
}

const pick = <T>(list: T[]): T => list[Math.floor(Math.random() * list.length)]

export function reminderLine(personality: Personality, task: string): { text: string; mood: Mood } {
  const clean = task.trim().replace(/[.!?]+$/, '')
  const mood: Mood = personality === 'desi_mom' || personality === 'gym_bro' ? 'angry' : personality === 'wholesome' ? 'happy' : 'judging'
  return { text: pick(ASK[personality]).replace('{task}', clean), mood }
}

export function reminderReply(personality: Personality, action: 'done' | 'snooze'): string {
  return pick((action === 'done' ? DONE : SNOOZE)[personality])
}
