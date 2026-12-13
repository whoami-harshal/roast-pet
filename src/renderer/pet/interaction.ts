import type { PetView } from './placeholder'

/**
 * Click-through + dragging for the pet window.
 *
 * The window ignores the mouse by default (clicks fall through to whatever is underneath).
 * Main streams the global cursor position to us; when the cursor is over the pet we tell main
 * to start taking clicks, and when it leaves we hand clicks back to the desktop.
 */
export function setupInteraction(canvas: HTMLCanvasElement, pet: PetView): void {
  const api = window.roastPet
  let interactive = false
  let dragging = false

  function setInteractive(value: boolean): void {
    if (value === interactive) return
    interactive = value
    api.setInteractive(value)
    pet.setHovered(value)
  }

  function stopDrag(): void {
    if (!dragging) return
    dragging = false
    api.dragEnd()
    pet.setDragging(false)
  }

  api.onCursor(({ x, y }) => {
    if (!dragging) setInteractive(pet.hitTest(x, y))
  })

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !pet.hitTest(e.clientX, e.clientY)) return
    // Capture keeps pointer events coming to us even if the cursor outruns the window.
    canvas.setPointerCapture(e.pointerId)
    dragging = true
    pet.setDragging(true)
    api.dragStart()
  })
  canvas.addEventListener('pointerup', (e) => {
    stopDrag()
    setInteractive(pet.hitTest(e.clientX, e.clientY))
  })
  canvas.addEventListener('pointercancel', stopDrag)
  canvas.addEventListener('lostpointercapture', stopDrag)
  window.addEventListener('blur', stopDrag)

  canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault()
    if (pet.hitTest(e.clientX, e.clientY)) api.showContextMenu()
  })
}
