// Temporary placeholder pet: a plain circle. Step 3 replaces this with the animated blob.
// It only redraws when something changes, so it costs no CPU while idle.

export interface PetView {
  /** Is this point (CSS pixels, relative to the window) on the pet? */
  hitTest: (x: number, y: number) => boolean
  setHovered: (hovered: boolean) => void
  setDragging: (dragging: boolean) => void
}

export function createPlaceholderPet(canvas: HTMLCanvasElement): PetView {
  const ctx = canvas.getContext('2d')!
  let hovered = false
  let dragging = false

  const radius = 56
  const center = (): { x: number; y: number } => ({
    x: canvas.clientWidth / 2,
    y: canvas.clientHeight - radius - 16
  })

  function draw(): void {
    const dpr = window.devicePixelRatio || 1
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    // Size the backing store to the screen's pixel density so it stays sharp on high-DPI displays.
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, w, h)

    const { x, y } = center()
    const r = dragging ? radius * 1.06 : radius
    const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r)
    g.addColorStop(0, '#d6eeff')
    g.addColorStop(0.55, hovered ? '#7cbcff' : '#5aa9ff')
    g.addColorStop(1, '#2b6fd6')
    ctx.shadowColor = 'rgba(90, 169, 255, 0.6)'
    ctx.shadowBlur = hovered ? 22 : 14
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
    ctx.shadowBlur = 0

    // Two dots for eyes so it reads as a creature.
    ctx.fillStyle = '#10203a'
    for (const dx of [-18, 18]) {
      ctx.beginPath()
      ctx.ellipse(x + dx, y - 8, 6, 9, 0, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  draw()
  window.addEventListener('resize', draw)
  // Redraw when the window moves to a monitor with a different scale factor.
  const watchDpr = (): void => {
    matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`).addEventListener(
      'change',
      () => {
        draw()
        watchDpr()
      },
      { once: true }
    )
  }
  watchDpr()

  return {
    hitTest(px, py) {
      const { x, y } = center()
      return (px - x) ** 2 + (py - y) ** 2 <= radius ** 2
    },
    setHovered(v) {
      if (v !== hovered) {
        hovered = v
        draw()
      }
    },
    setDragging(v) {
      if (v !== dragging) {
        dragging = v
        draw()
      }
    }
  }
}
