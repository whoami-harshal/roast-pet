import type { Mood } from '@shared/types'

// TEMPORARY (Step 4 test): random lines for the triple-click test. Step 6 replaces these
// with the real roast library and triggers.
export const TEST_LINES: { text: string; mood: Mood; afterMood?: Mood }[] = [
  { text: 'Oye! Mujhe poke karna band karo, kaam karo 😤', mood: 'angry' },
  { text: 'Triple click? Itni energy assignment mein lagate toh topper hote 📚', mood: 'judging', afterMood: 'laughing' },
  { text: 'I am not a stress ball. …okay maybe a little 🫠', mood: 'happy' },
  { text: 'Beta, 2 ghante se screen dekh rahe ho. Paani piya? 💧', mood: 'judging' },
  { text: 'Fun fact: clicking me does not count as productivity 😌', mood: 'judging', afterMood: 'laughing' },
  { text: 'Hehe that tickles! Do it again. Actually no, go work 😂', mood: 'laughing' },
  { text: 'Your code has more bugs than my blob has wobble 🐛', mood: 'judging', afterMood: 'laughing' },
  { text: 'Chai break? Theek hai. But only ONE ☕', mood: 'happy' },
  { text: 'Main so raha tha… phir tum aaye 😴', mood: 'sleepy' },
  { text: 'Sharma ji ka beta ne aaj 3 LeetCode solve kiye. Bas bata raha hoon 🙂', mood: 'judging', afterMood: 'laughing' },
  { text: 'You clicked me 3 times. That is 3 more tasks than you finished today 💀', mood: 'judging', afterMood: 'laughing' },
  { text: 'Proud of you! Now close YouTube 🥲', mood: 'happy' }
]
