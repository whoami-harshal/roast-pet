import type { Mood } from '@shared/types'
import { Behavior } from './behavior'
import { BlobPet } from './blob/blob-pet'
import { setupInteraction } from './interaction'
import { startRenderLoop } from './loop'
import { Blipper } from './sound'
import { Speech } from './speech'
import { TEST_LINES } from './test-lines'

const canvas = document.getElementById('pet') as HTMLCanvasElement
const pet = new BlobPet()
const wake = startRenderLoop(canvas, pet)
const sound = new Blipper()
const speech = new Speech(pet, sound, wake)
const behavior = new Behavior(pet, wake, () => speech.isTalking)

/** Make the pet talk. Other parts of the page call this; main uses the 'say' command. */
export function say(text: string, mood?: Mood, afterMood?: Mood): void {
  speech.say(text, mood, { afterMood })
  wake()
}

// TEMPORARY (Step 4 test): triple-click the pet for a random line.
function sayTestLine(): void {
  const line = TEST_LINES[Math.floor(Math.random() * TEST_LINES.length)]
  say(line.text, line.mood, line.afterMood)
}

setupInteraction(canvas, pet, behavior, speech, wake, sayTestLine)

window.roastPet.onCommand((command) => {
  switch (command.type) {
    case 'mood':
      pet.setMood(command.mood, command.holdMs)
      break
    case 'userIdle':
      behavior.setUserAway(command.idle)
      break
    case 'walk':
      behavior.walkNow()
      break
    case 'say':
      say(command.text, command.mood, command.afterMood)
      break
    case 'sound':
      sound.enabled = command.enabled
      break
  }
  wake()
})
