import { Behavior } from './behavior'
import { BlobPet } from './blob/blob-pet'
import { setupInteraction } from './interaction'
import { startRenderLoop } from './loop'

const canvas = document.getElementById('pet') as HTMLCanvasElement
const pet = new BlobPet()
const wake = startRenderLoop(canvas, pet)
const behavior = new Behavior(pet, wake)
setupInteraction(canvas, pet, behavior, wake)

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
  }
  wake()
})
