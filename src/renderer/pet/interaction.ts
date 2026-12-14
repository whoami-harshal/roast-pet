import type { BlobPet } from './blob/blob-pet'
import type { Effect } from './sound'
import type { Behavior } from './behavior'
import type { Speech } from './speech'

const DRAG_THRESHOLD_PX = 4
const MULTI_CLICK_MS = 320

/**
 * Mouse handling for the pet window: click-through, clicks (1: giggle, 2: spin, 3: onTripleClick),
 * and dragging. The speech bubble handles its own clicks.
 *
 * The window ignores the mouse by default (clicks fall through to whatever is underneath).
 * Main streams the global cursor position to us; when the cursor is over the pet we tell main
 * to start taking clicks, and when it leaves we hand clicks back to the desktop.
 */
export function setupInteraction(
  canvas: HTMLCanvasElement,
  pet: BlobPet,
  behavior: Behavior,
  speech: Speech,
  wake: () => void,
  onTripleClick: () => void,
  playEffect: (fx: Effect) => void = () => undefined
): void {
  const api = window.roastPet
  let interactive = false
  let lastClickAt = 0
  let clickCount = 0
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
    wake()
  }

  /** The window takes clicks over the pet or the bubble; everywhere else they pass through. */
  function updateHover(x: number, y: number): void {
    const overPet = pet.hitTest(x, y)
    const overBubble = !overPet && speech.hitTest(x, y)
    pet.setHovered(overPet)
    speech.setHovered(overBubble)
    setInteractive(overPet || overBubble)
  }

  api.onCursor(({ x, y }) => {
    // Near the pet (or over its bubble): smoother calm breathing; far away: fewer frames.
    pet.setAttention(Math.hypot(x - canvas.clientWidth / 2, y - pet.restingHeadY()) < 260)
    behavior.noteCursor(x, y)
    if (!press) updateHover(x, y)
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
      playEffect('squish')
    } else {
      pet.release()
      if (!cancelled && e) {
        const now = performance.now()
        clickCount = now - lastClickAt < MULTI_CLICK_MS ? clickCount + 1 : 1
        lastClickAt = now
        if (clickCount === 1) {
          pet.poke(e.clientX, e.clientY)
          playEffect('boing')
        } else if (clickCount === 2) pet.spin()
        else if (clickCount === 3) onTripleClick()
      }
    }
    if (e) updateHover(e.clientX, e.clientY)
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
