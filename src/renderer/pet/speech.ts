import type { Mood } from '@shared/types'
import type { BlobPet } from './blob/blob-pet'
import type { Blipper } from './sound'

const MAX_QUEUE = 4
const BUBBLE_MARGIN = 8
const GAP_ABOVE_HEAD = 24 // room for the tail between the bubble and the pet's head
const MAX_FONT = 15
const MIN_FONT = 11.5

interface Line {
  text: string
  mood?: Mood
  afterMood?: Mood
  /** A reminder: the bubble shows Done / Snooze and waits for an answer. */
  reminderId?: string
}

/** How long a reminder bubble waits for Done / Snooze before it closes (it comes back later). */
const REMINDER_WAIT_MS = 90_000

const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
const isLetter = (s: string): boolean => /[\p{L}\p{N}]/u.test(s)

/** Typing delay after a character: pause at the end of sentences and at commas. */
function delayAfter(grapheme: string): number {
  if (/[.!?।]/.test(grapheme)) return 230
  if (/[,;:]/.test(grapheme)) return 110
  if (/\p{Extended_Pictographic}/u.test(grapheme)) return 70
  return 30
}

/** How long a finished bubble stays up: longer text, longer read. */
const readingTimeMs = (text: string): number => Math.min(12000, Math.max(3500, 2200 + text.length * 55))

/**
 * Speech bubbles above the pet.
 *
 * The bubble lives inside the pet window, which main always keeps fully on screen, so the
 * bubble can never end up off screen. Text is set with textContent only (never parsed as HTML),
 * which matters once lines come from an AI model.
 */
export class Speech {
  private readonly bubble: HTMLElement
  private readonly typed: HTMLElement
  private readonly untyped: HTMLElement
  private readonly queue: Line[] = []
  private current: Line | null = null
  private typing = false
  private timer: ReturnType<typeof setTimeout> | null = null
  private hovered = false
  private thinkingOn = false
  private thinkingSafety: ReturnType<typeof setTimeout> | null = null
  private thinkingHide: ReturnType<typeof setTimeout> | null = null

  constructor(
    private readonly pet: BlobPet,
    private readonly sound: Blipper,
    private readonly wake: () => void
  ) {
    this.bubble = document.getElementById('bubble')!
    this.typed = this.bubble.querySelector('.typed')!
    this.untyped = this.bubble.querySelector('.untyped')!
    this.bubble.addEventListener('click', (e) => {
      const button = (e.target as HTMLElement).closest('button[data-action]')
      const id = this.current?.reminderId
      if (button && id) {
        e.stopPropagation()
        window.roastPet.reminderAction(id, button.getAttribute('data-action') === 'done' ? 'done' : 'snooze')
      }
      this.dismiss()
    })
  }

  /** Say something. mood shows while talking; afterMood shows briefly once the line is out. */
  say(text: string, mood?: Mood, options: { afterMood?: Mood; reminderId?: string } = {}): void {
    const clean = text.replace(/\s+/g, ' ').trim()
    if (!clean) return
    if (this.queue.length >= MAX_QUEUE) this.queue.shift()
    this.queue.push({ text: clean, mood, afterMood: options.afterMood, reminderId: options.reminderId })
    if (!this.current) this.next()
  }

  get isTalking(): boolean {
    return this.current !== null || this.thinkingOn
  }

  /**
   * Show the thinking dots while an AI line is being written. When the line arrives right after,
   * the dots turn straight into it instead of the bubble closing and reopening.
   */
  setThinking(on: boolean): void {
    this.pet.setThinking(on)
    if (on === this.thinkingOn) return
    this.thinkingOn = on
    if (this.thinkingSafety) clearTimeout(this.thinkingSafety)
    this.thinkingSafety = null
    if (on) {
      // Main always turns it off, but never leave the pet stuck pondering.
      this.thinkingSafety = setTimeout(() => this.setThinking(false), 20_000)
      if (this.current) return // already talking: the dots would hide the line
      if (this.thinkingHide) clearTimeout(this.thinkingHide)
      this.bubble.classList.add('thinking')
      this.layout()
      this.bubble.hidden = false
      this.bubble.classList.remove('leaving', 'pop')
      void this.bubble.offsetWidth
      this.bubble.classList.add('pop')
    } else if (!this.current && this.bubble.classList.contains('thinking')) {
      this.thinkingHide = setTimeout(() => {
        this.thinkingHide = null
        if (this.current) return
        this.bubble.classList.add('leaving')
        this.thinkingHide = setTimeout(() => {
          this.bubble.hidden = true
          this.bubble.classList.remove('leaving', 'thinking')
        }, 180)
      }, 120)
    }
    this.wake()
  }

  /** Is this window point on the visible bubble? (so the window takes clicks there) */
  hitTest(x: number, y: number): boolean {
    if (!this.current) return false
    const r = this.bubble.getBoundingClientRect()
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom + 16
  }

  setHovered(hovered: boolean): void {
    this.hovered = hovered
  }

  /** Close the current bubble now (e.g. clicked). Queued lines still follow. */
  dismiss(): void {
    const line = this.current
    if (!line || this.bubble.classList.contains('leaving')) return
    this.clearTimer()
    if (this.typing && line.mood) this.pet.clearMood()
    this.typing = false
    this.bubble.classList.remove('pop')
    this.bubble.classList.add('leaving')
    this.timer = setTimeout(() => {
      this.bubble.hidden = true
      this.bubble.classList.remove('leaving')
      this.current = null
      this.timer = setTimeout(() => this.next(), 350)
    }, 180)
  }

  private next(): void {
    this.clearTimer()
    const line = this.queue.shift()
    if (!line) return
    this.current = line
    if (this.thinkingHide) clearTimeout(this.thinkingHide)
    this.thinkingHide = null
    this.bubble.classList.remove('thinking', 'actions-ready')
    this.bubble.classList.toggle('has-actions', line.reminderId !== undefined)
    const graphemes = Array.from(segmenter.segment(line.text), (s) => s.segment)

    // Hold the talking mood for the whole time the bubble is up.
    const typingMs = graphemes.reduce((ms, g) => ms + delayAfter(g), 0)
    if (line.mood) this.pet.setMood(line.mood, typingMs + (line.afterMood ? 0 : readingTimeMs(line.text)))

    this.typed.textContent = ''
    this.untyped.textContent = line.text
    this.layout()
    this.bubble.hidden = false
    this.bubble.classList.remove('leaving', 'pop')
    void this.bubble.offsetWidth // restart the pop animation
    this.bubble.classList.add('pop')

    this.typing = true
    let i = 0
    let letters = 0
    const typeNext = (): void => {
      if (!this.typing) return
      if (i >= graphemes.length) return this.finishedTyping(line)
      const g = graphemes[i++]
      this.typed.textContent += g
      this.untyped.textContent = graphemes.slice(i).join('')
      if (isLetter(g) && letters++ % 2 === 0) {
        this.sound.blip(this.pet.getMood())
        this.pet.speakPulse()
        this.wake()
      }
      this.timer = setTimeout(typeNext, delayAfter(g))
    }
    this.timer = setTimeout(typeNext, 160) // let the bubble pop in first
  }

  private finishedTyping(line: Line): void {
    this.typing = false
    if (line.afterMood) this.pet.setMood(line.afterMood, 2200)
    if (line.reminderId) this.bubble.classList.add('actions-ready')
    this.wake()
    const hideAt = performance.now() + (line.reminderId ? REMINDER_WAIT_MS : readingTimeMs(line.text))
    const check = (): void => {
      // Don't vanish while the user is reading it with the cursor on it.
      if (this.hovered || performance.now() < hideAt) this.timer = setTimeout(check, 500)
      else this.dismiss()
    }
    this.timer = setTimeout(check, 500)
  }

  /** Size the font to fit the space above the pet, then centre the bubble over the pet. */
  private layout(): void {
    const b = this.bubble
    const winW = window.innerWidth
    const headY = this.pet.restingHeadY()
    const maxHeight = headY - GAP_ABOVE_HEAD - BUBBLE_MARGIN

    b.style.setProperty('--accent', this.pet.accentColor())
    let size = MAX_FONT
    b.style.setProperty('--font-size', `${size}px`)
    while (b.offsetHeight > maxHeight && size > MIN_FONT) {
      size -= 0.5
      b.style.setProperty('--font-size', `${size}px`)
    }

    const petX = winW / 2
    const w = b.offsetWidth
    const left = Math.min(Math.max(petX - w / 2, BUBBLE_MARGIN), winW - w - BUBBLE_MARGIN)
    const tailX = Math.min(Math.max(petX - left, 20), w - 20)
    b.style.left = `${left}px`
    b.style.top = `${Math.max(BUBBLE_MARGIN, headY - GAP_ABOVE_HEAD - b.offsetHeight)}px`
    b.style.bottom = 'auto'
    b.style.setProperty('--tail-x', `${tailX}px`)
  }

  private clearTimer(): void {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
  }
}
