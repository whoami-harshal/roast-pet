import type { Mood } from '@shared/types'
import { Behavior } from './behavior'
import { BlobPet } from './blob/blob-pet'
import { setupInteraction } from './interaction'
import { startRenderLoop } from './loop'
import { Blipper } from './sound'
import { Speech } from './speech'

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

// Triple-click: the pet answers with a line from the roast library (picked in main).
setupInteraction(canvas, pet, behavior, speech, wake, () => window.roastPet.poked(), (fx) => sound.effect(fx))

window.roastPet.onCommand((command) => {
  switch (command.type) {
    case 'mood':
      pet.setMood(command.mood, command.holdMs)
      if (command.mood === 'sad') sound.effect('sad')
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
    case 'thinking':
      speech.setThinking(command.on)
      break
    case 'appearance':
      pet.setAppearance(command.scale, command.theme)
      break
    case 'reminder':
      speech.say(command.text, command.mood, { reminderId: command.id })
      break
    case 'accessories':
      pet.setAccessories(command.items)
      break
    case 'celebrate':
      pet.celebrate()
      sound.effect('tada')
      break
    case 'dance':
      pet.dance()
      sound.effect('boing')
      break
    case 'dizzy':
      pet.makeDizzy()
      break
    case 'hatch':
      pet.hatch()
      setTimeout(() => sound.effect('pop'), 550)
      break
    case 'appear':
      pet.appear()
      sound.effect('pop')
      break
  }
  wake()
})
