import type { BlobPet } from './blob/blob-pet'

/**
 * Render loop that only works as hard as it needs to: 60 fps for physics (hops, drags, jiggles),
 * 30 fps for eyes, blinks and mood fades, and a low frame rate for breathing when calm
 * (see BlobPet.frameRate). requestAnimationFrame also stops by itself while the window is hidden.
 *
 * Returns wake(): call it after any input so the next frame happens immediately.
 */
export function startRenderLoop(canvas: HTMLCanvasElement, pet: BlobPet): () => void {
  // Windows: drawing the small canvas on the CPU is cheaper per frame than sending it to the GPU
  // (measured ~15% less CPU in total). macOS Retina screens have 4x the pixels: keep the GPU there.
  const cpuCanvas = navigator.userAgent.includes('Windows')
  const ctx = canvas.getContext('2d', { willReadFrequently: cpuCanvas })!
  let last = performance.now()
  let rafId = 0
  let timeoutId: ReturnType<typeof setTimeout> | null = null

  function fitCanvas(): void {
    const dpr = window.devicePixelRatio || 1
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    // Size the backing store to the screen's pixel density so it stays sharp on high-DPI displays.
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    pet.resize(w, h)
  }

  function frame(now: number): void {
    rafId = 0
    // Capped so a long pause (hidden window) does not make the physics jump; it substeps internally.
    const dt = Math.min(0.2, Math.max(0, (now - last) / 1000))
    last = now
    pet.update(dt)
    fitCanvas()
    pet.draw(ctx)
    schedule()
  }

  function schedule(): void {
    if (rafId || timeoutId) return
    const fps = pet.frameRate()
    if (fps >= 60) {
      rafId = requestAnimationFrame(frame)
    } else {
      // Wait out the rest of this frame's time slot, then draw on the next vsync.
      const wait = Math.max(0, 1000 / fps - (performance.now() - last))
      timeoutId = setTimeout(() => {
        timeoutId = null
        rafId = requestAnimationFrame(frame)
      }, wait)
    }
  }

  function wake(): void {
    if (timeoutId) {
      clearTimeout(timeoutId)
      timeoutId = null
    }
    schedule()
  }

  window.addEventListener('resize', wake)
  // Moved to a screen with a different scale (e.g. laptop 150% -> monitor 100%): resize the
  // canvas backing store so the pet stays sharp. The query is re-armed for the new ratio each time.
  const watchDpr = (): void => {
    matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`).addEventListener(
      'change',
      () => {
        wake()
        watchDpr()
      },
      { once: true }
    )
  }
  watchDpr()
  fitCanvas()
  schedule()
  return wake
}
