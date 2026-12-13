import type { RoastPetApi } from '../shared/types'

declare global {
  interface Window {
    roastPet: RoastPetApi
  }
}

export {}
