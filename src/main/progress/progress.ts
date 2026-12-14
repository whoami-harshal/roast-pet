import { EventEmitter } from 'node:events'
import { EVOLUTION, stageFor, xpForLevel, type Accessory, type ProgressView } from '@shared/types'
import { getTodaySummary, localDay } from '../activity/db'
import type { ActivitySample } from '../activity/tracker'
import { loadState, updateState, type ProgressState } from '../store'
import { ACHIEVEMENTS, achievementById, type AchievementDef } from './achievements'

/** A day counts for the streak once it has this much productive time. */
export const STREAK_GOAL_MIN = 60
const ACHIEVEMENT_XP = 25
const STREAK_DAY_XP = 20
const REMINDER_XP = 2
/** Focus run for "Locked In", and how much distraction breaks it. */
const LOCKED_IN_S = 90 * 60
const RUN_BREAK_S = 120

export type Evolution = (typeof EVOLUTION)[number]

export interface ProgressEvents {
  levelUp: [level: number, evolution: Evolution | undefined]
  achievement: [AchievementDef]
  streak: [count: number]
  streakBroken: [lost: number]
}

const fresh = (): ProgressState => ({
  xp: 0,
  xpSeconds: 0,
  streak: { count: 0, best: 0, lastDay: '' },
  achievements: {},
  pokes: 0,
  remindersDone: 0,
  hidden: []
})

export function levelFor(xp: number): number {
  let level = 1
  while (xp >= xpForLevel(level + 1)) level++
  return level
}

function yesterday(): string {
  const d = new Date()
  d.setDate(d.getDate() - 1)
  return localDay(d)
}

/**
 * The pet's long-term game: XP from productive time, levels that unlock accessories,
 * a daily productive streak and achievements. Kept in state.json and saved once a minute.
 */
export class Progress extends EventEmitter<ProgressEvents> {
  private s: ProgressState
  private dirty = false
  private productiveRun = 0
  private distractRun = 0
  private timer: NodeJS.Timeout | null = null

  constructor() {
    super()
    this.s = { ...fresh(), ...loadState().progress }
  }

  start(): void {
    if (this.timer) return
    this.timer = setInterval(() => this.tick(), 60_000)
    setTimeout(() => this.tick(), 3000)
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
    this.save()
  }

  get level(): number {
    return levelFor(this.s.xp)
  }

  get streak(): number {
    return this.s.streak.count
  }

  /** Accessories the pet has unlocked and is wearing. */
  worn(): Accessory[] {
    const level = this.level
    return EVOLUTION.filter((e) => level >= e.level && !this.s.hidden.includes(e.accessory)).map((e) => e.accessory)
  }

  setWorn(id: Accessory, worn: boolean): void {
    this.s.hidden = this.s.hidden.filter((x) => x !== id)
    if (!worn) this.s.hidden.push(id)
    this.dirty = true
    this.save()
  }

  isUnlocked(id: string): boolean {
    return id in this.s.achievements
  }

  isUnlockedToday(id: string): boolean {
    return this.unlockedToday().some((a) => a.id === id)
  }

  /** Achievements unlocked since the start of today. */
  unlockedToday(): AchievementDef[] {
    const start = new Date()
    start.setHours(0, 0, 0, 0)
    return ACHIEVEMENTS.filter((a) => (this.s.achievements[a.id] ?? 0) >= start.getTime())
  }

  // ---------- Inputs ----------

  onSample(sample: ActivitySample): void {
    const cur = sample.current
    if (!cur || sample.away || !sample.counted) return
    if (cur.category === 'productive') {
      this.s.xpSeconds += sample.counted
      this.productiveRun += sample.counted
      this.distractRun = 0
      const hour = new Date(sample.at).getHours()
      if (hour >= 2 && hour < 5) this.unlock('3am_coder')
      if (hour >= 5 && hour < 7) this.unlock('early_bird')
      if (this.productiveRun >= LOCKED_IN_S) this.unlock('locked_in')
      if (this.s.xpSeconds >= 60) {
        const gained = Math.floor(this.s.xpSeconds / 60)
        this.s.xpSeconds -= gained * 60
        this.addXp(gained)
      }
      this.dirty = true
    } else if (cur.category === 'distracting') {
      this.distractRun += sample.counted
      if (this.distractRun > RUN_BREAK_S) this.productiveRun = 0
    }
  }

  onTrigger(id: string): void {
    if (id === 'app_switching') this.unlock('tab_hoarder')
  }

  onPoke(): void {
    this.s.pokes++
    this.dirty = true
    if (this.s.pokes >= 25) this.unlock('poke_master')
  }

  onReminderDone(): void {
    this.s.remindersDone++
    this.addXp(REMINDER_XP)
    if (this.s.remindersDone >= 10) this.unlock('hydrated')
  }

  unlock(id: string): void {
    const def = achievementById(id)
    if (!def || this.isUnlocked(id)) return
    this.s.achievements[id] = Date.now()
    this.dirty = true
    this.emit('achievement', def)
    this.addXp(ACHIEVEMENT_XP)
    this.save()
  }

  addXp(amount: number): void {
    if (amount <= 0) return
    const before = this.level
    this.s.xp += amount
    this.dirty = true
    const after = this.level
    for (let l = before + 1; l <= after; l++) {
      this.emit(
        'levelUp',
        l,
        EVOLUTION.find((e) => e.level === l)
      )
    }
    if (after >= 5) this.unlock('level_5')
    if (after >= 12) this.unlock('royalty')
  }

  // ---------- Once a minute ----------

  /** Daily checks: streak, broken streak and the "whole day" achievements. */
  tick(): void {
    const today = localDay()
    const streak = this.s.streak
    // Missed a whole day: the streak is gone.
    if (streak.count > 0 && streak.lastDay !== today && streak.lastDay !== yesterday()) {
      const lost = streak.count
      streak.count = 0
      this.dirty = true
      this.emit('streakBroken', lost)
    }

    const summary = getTodaySummary()
    const productive = summary.byCategory.productive
    if (productive >= STREAK_GOAL_MIN * 60 && streak.lastDay !== today) {
      streak.count = streak.lastDay === yesterday() ? streak.count + 1 : 1
      streak.lastDay = today
      streak.best = Math.max(streak.best, streak.count)
      this.dirty = true
      this.emit('streak', streak.count)
      this.addXp(STREAK_DAY_XP)
      if (streak.count >= 3) this.unlock('streak_3')
      if (streak.count >= 7) this.unlock('streak_7')
    }
    if (productive >= 4 * 3600) this.unlock('deep_work')
    if (summary.byCategory.distracting >= 3 * 3600) this.unlock('touch_grass')
    if (summary.entries.some((e) => e.category === 'distracting' && e.seconds >= 3600)) this.unlock('doomscroller')
    this.save()
  }

  save(): void {
    if (!this.dirty) return
    this.dirty = false
    updateState({ progress: this.s })
  }

  view(): ProgressView {
    const level = this.level
    const productiveMinutesToday = Math.floor(getTodaySummary().byCategory.productive / 60)
    return {
      level,
      xp: this.s.xp,
      levelStartXp: xpForLevel(level),
      nextLevelXp: xpForLevel(level + 1),
      stage: stageFor(level),
      accessories: EVOLUTION.map((e) => ({
        id: e.accessory,
        emoji: e.emoji,
        label: e.label,
        level: e.level,
        unlocked: level >= e.level,
        worn: level >= e.level && !this.s.hidden.includes(e.accessory)
      })),
      streak: {
        count: this.s.streak.count,
        best: this.s.streak.best,
        productiveMinutesToday,
        goalMinutes: STREAK_GOAL_MIN
      },
      achievements: ACHIEVEMENTS.map((a) => ({
        id: a.id,
        emoji: a.emoji,
        title: a.title,
        desc: a.desc,
        secret: !!a.secret,
        unlockedAt: this.s.achievements[a.id]
      }))
    }
  }
}
