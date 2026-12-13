import type { BlobPet } from './blob/blob-pet'
import type { Behavior } from './behavior'

const DRAG_THRESHOLD_PX = 4
const DOUBLE_CLICK_MS = 320

/**
 * Mouse handling for the pet window: click-through, click / double-click, and dragging.
 *
 * The window ignores the mouse by default (clicks fall through to whatever is underneath).
 * Main streams the global cursor position to us; when the cursor is over the pet we tell main
 * to start taking clicks, and when it leaves we hand clicks back to the desktop.
 */
export function setupInteraction(canvas: HTMLCanvasElement, pet: BlobPet, behavior: Behavior, wake: () => void): void {
  const api = window.roastPet
  let interactive = false
  let lastClickAt = 0
  let press: {
    pointerId: number
    downX: number
    downY: number
    lastX: number
    lastY: number
    lastT: number
    vx: number
    vy: number
    moved: boolean
  } | null = null

  function setInteractive(value: boolean): void {
    if (value === interactive) return
    interactive = value
    api.setInteractive(value)
    pet.setHovered(value)
    wake()
  }

  api.onCursor(({ x, y }) => {
    behavior.noteCursor(x, y)
    if (!press) setInteractive(pet.hitTest(x, y))
    wake()
  })

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !pet.hitTest(e.clientX, e.clientY)) return
    // Capture keeps pointer events coming to us even if the cursor outruns the window.
    canvas.setPointerCapture(e.pointerId)
    const now = performance.now()
    press = {
      pointerId: e.pointerId,
      downX: e.screenX,
      downY: e.screenY,
      lastX: e.screenX,
      lastY: e.screenY,
      lastT: now,
      vx: 0,
      vy: 0,
      moved: false
    }
    pet.press(e.clientX, e.clientY)
    api.dragStart()
    wake()
  })

  canvas.addEventListener('pointermove', (e) => {
    if (!press || e.pointerId !== press.pointerId) return
    const now = performance.now()
    const dt = Math.max(1, now - press.lastT) / 1000
    // Smoothed cursor velocity on screen; the window follows the cursor, so this is the pet's velocity.
    press.vx = press.vx * 0.6 + ((e.screenX - press.lastX) / dt) * 0.4
    press.vy = press.vy * 0.6 + ((e.screenY - press.lastY) / dt) * 0.4
    press.lastX = e.screenX
    press.lastY = e.screenY
    press.lastT = now
    if (!press.moved && Math.hypot(e.screenX - press.downX, e.screenY - press.downY) > DRAG_THRESHOLD_PX) {
      press.moved = true
    }
    if (press.moved) pet.dragMove(press.vx, press.vy)
    wake()
  })

  function finish(e: PointerEvent | null, cancelled: boolean): void {
    if (!press) return
    const { moved } = press
    press = null
    api.dragEnd()
    if (moved) {
      pet.drop()
    } else {
      pet.release()
      if (!cancelled && e) {
        const now = performance.now()
        if (now - lastClickAt < DOUBLE_CLICK_MS) {
          pet.spin()
          lastClickAt = 0
        } else {
          pet.poke(e.clientX, e.clientY)
          lastClickAt = now
        }
      }
    }
    if (e) setInteractive(pet.hitTest(e.clientX, e.clientY))
    wake()
  }

  canvas.addEventListener('pointerup', (e) => finish(e, false))
  canvas.addEventListener('pointercancel', (e) => finish(e, true))
  canvas.addEventListener('lostpointercapture', (e) => finish(e, true))
  window.addEventListener('blur', () => finish(null, true))

  canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault()
    if (pet.hitTest(e.clientX, e.clientY)) api.showContextMenu()
  })
}
