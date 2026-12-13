import { setupInteraction } from './interaction'
import { createPlaceholderPet } from './placeholder'

const canvas = document.getElementById('pet') as HTMLCanvasElement
const pet = createPlaceholderPet(canvas)
setupInteraction(canvas, pet)
