import { PET_WINDOW } from '@shared/types'
import type { BlobPet } from './blob/blob-pet'
import { rand } from './blob/math'

/**
 * What the pet does on its own: looks around when you're not moving the mouse, wanders
 * along the bottom of the screen now and then, and dozes off while you're away.
 * Timer-based, so it costs nothing between events.
 */
export class Behavior {
  private lastCursorMoveAt = performance.now()
  private cursor = { x: 0, y: 0 }
  private daydreaming = false
  private userAway = false
  private walkTimer: ReturnType<typeof setTimeout> | null = null

  constructor(
    private readonly pet: BlobPet,
    private readonly wake: () => void,
    private readonly isTalking: () => boolean = () => false
  ) {
    setInterval(() => this.glanceAround(), 1800)
    this.scheduleWalk()
  }

  noteCursor(x: number, y: number): void {
    const moved = Math.abs(x - this.cursor.x) + Math.abs(y - this.cursor.y) > 2
    this.cursor = { x, y }
    if (moved) {
      this.lastCursorMoveAt = performance.now()
      this.daydreaming = false
    }
    if (!this.daydreaming) this.pet.lookAt(x, y)
  }

  setUserAway(away: boolean): void {
    if (away === this.userAway) return
    this.userAway = away
    this.pet.setBaseMood(away ? 'sleepy' : 'idle')
    if (!away) {
      // Wake up with a little stretch-hop.
      this.pet.hop(280)
      this.pet.blinkNow()
    }
    this.wake()
  }

  /** Walk now (if possible). Used by the dev menu; normally walks happen on their own. */
  walkNow(): void {
    void this.tryWalk()
  }

  /** When the mouse has been still for a while, the pet glances at random spots. */
  private glanceAround(): void {
    if (this.userAway || this.pet.isBusy) return
    const still = performance.now() - this.lastCursorMoveAt > 6000
    if (!still) return
    if (Math.random() < 0.55) {
      this.daydreaming = true
      this.pet.lookAt(rand(-400, PET_WINDOW.width + 400), rand(-300, PET_WINDOW.height + 50))
      this.wake()
    } else if (this.daydreaming && Math.random() < 0.4) {
      this.pet.lookAt(this.cursor.x, this.cursor.y)
      this.wake()
    }
  }

  private scheduleWalk(): void {
    if (this.walkTimer) clearTimeout(this.walkTimer)
    this.walkTimer = setTimeout(() => void this.tryWalk(), rand(35_000, 80_000))
  }

  private async tryWalk(): Promise<void> {
    this.scheduleWalk()
    const mood = this.pet.getMood()
    if (this.userAway || this.pet.isBusy || this.isTalking() || (mood !== 'idle' && mood !== 'happy')) return

    const placement = await window.roastPet.getPlacement()
    if (!placement) return
    const { window: win, workArea: area } = placement
    const bottom = area.y + area.height
    const onTheFloor = Math.abs(win.y + win.height - bottom) <= 4
    if (!onTheFloor) {
      // Somewhere up on the screen: just a happy hop in place.
      this.pet.hop(240)
      this.wake()
      return
    }

    const roomLeft = win.x - area.x
    const roomRight = area.x + area.width - win.width - win.x
    let dir = Math.random() < roomRight / Math.max(1, roomLeft + roomRight) ? 1 : -1
    let room = dir > 0 ? roomRight : roomLeft
    if (room < 40) {
      dir = -dir
      room = dir > 0 ? roomRight : roomLeft
    }
    const distance = Math.min(room, rand(100, 320))
    if (distance < 30) return

    let x = win.x
    this.pet.walkBy(
      distance,
      dir,
      (dx) => {
        x += dx
        window.roastPet.moveTo(Math.round(x), win.y)
      },
      () => window.roastPet.moveEnd()
    )
    this.wake()
  }
}
