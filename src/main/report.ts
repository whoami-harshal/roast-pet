import { app, clipboard, ClipboardItem, dialog, type BrowserWindow } from 'electron'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { stageFor, type DaySummary, type ReportData } from '@shared/types'
import { getTodaySummary, localDay } from './activity/db'
import type { Progress } from './progress/progress'
import { getSettings } from './settings'
import { loadState, updateState, type SaidLine } from './store'
import { log } from './log'

const GAMES = ['Steam', 'Epic Games', 'Xbox', 'Riot / Valorant / League', 'Minecraft', 'Roblox', 'Other games']
const STREAMING = ['Netflix', 'Prime Video', 'Hotstar', 'Disney+', 'Crunchyroll', 'VLC', 'PowerDVD']
const NICE_TRIGGERS = ['welcome_back', 'productive_session', 'poked']

/** Funny title for the top distraction. */
function distractionTitle(name: string): string {
  if (GAMES.includes(name)) return 'Professional Gamer (Unpaid)'
  if (STREAMING.includes(name)) return 'Professional Binge Watcher'
  const titles: Record<string, string> = {
    YouTube: 'Certified YouTube Scholar',
    Instagram: 'Reels Research Fellow',
    'X / Twitter': 'Chief Tweet Officer',
    Reddit: 'Reddit PhD Candidate',
    TikTok: 'Scroll Olympics Gold Medalist',
    Twitch: 'Twitch Chat Regular',
    Discord: 'Discord Mod of Nothing',
    Facebook: 'Facebook Historian',
    Pinterest: 'Chief Pinning Officer',
    Snapchat: 'Streak Keeper (Wrong Kind)'
  }
  return titles[name] ?? `Certified ${name} Enthusiast`
}

/** Productive share of the time that was either productive or distracting. */
export function scoreOf(summary: DaySummary): number | null {
  const p = summary.byCategory.productive
  const d = summary.byCategory.distracting
  if (p + d < 10 * 60) return null
  return Math.round((100 * p) / (p + d))
}

function scoreLabel(score: number | null): string {
  if (score === null) return 'Not enough data (yet)'
  if (score >= 90) return 'Absolute machine'
  if (score >= 75) return 'Locked in'
  if (score >= 55) return 'Respectable'
  if (score >= 35) return 'It was a vibe'
  if (score >= 15) return 'Emotional damage'
  return 'Down bad'
}

function titleFor(summary: DaySummary, score: number | null, switching: boolean): string {
  if (summary.totalSeconds < 10 * 60) return 'Mysteriously Absent'
  const topDistraction = summary.entries.find((e) => e.category === 'distracting' && e.seconds >= 20 * 60)
  if (score !== null && score >= 85 && summary.byCategory.productive >= 2 * 3600) return 'Locked-In Legend'
  if (score !== null && score >= 70) return 'Certified Grinder'
  if (topDistraction && (score === null || score < 50)) return distractionTitle(topDistraction.name)
  if (switching) return 'Professional Tab Hoarder'
  if (topDistraction) return distractionTitle(topDistraction.name)
  if (score !== null && score < 40) return 'Procrastination Pro'
  return 'Balanced-ish Human'
}

/** The roast worth sharing: a roast (not praise), AI-written if possible, not too long. */
function bestRoast(lines: SaidLine[]): string | null {
  const rank = (l: SaidLine): number =>
    (NICE_TRIGGERS.includes(l.trigger) ? 0 : 10) + (l.source === 'ai' ? 3 : 0) + Math.min(l.text.length, 140) / 70
  const pool = lines.filter((l) => l.text.length <= 180)
  if (!pool.length) return null
  return pool.reduce((best, l) => (rank(l) > rank(best) ? l : best)).text
}

export function todaysLines(): SaidLine[] {
  const said = loadState().saidToday
  return said && said.day === localDay() ? said.lines : []
}

/** Remember a line the pet said, for the report. Only today's lines are kept. */
export function rememberLine(line: SaidLine): void {
  const lines = [...todaysLines(), line].slice(-40)
  updateState({ saidToday: { day: localDay(), lines } })
}

export function buildReport(progress: Progress): ReportData {
  const summary = getTodaySummary()
  const settings = getSettings()
  const lines = todaysLines()
  const score = scoreOf(summary)
  const level = progress.level
  return {
    day: summary.day,
    petName: settings.petName,
    userName: settings.userName,
    totalSeconds: summary.totalSeconds,
    byCategory: summary.byCategory,
    top: summary.entries.slice(0, 4).map((e) => ({ name: e.name, category: e.category, seconds: e.seconds })),
    score,
    scoreLabel: scoreLabel(score),
    title: titleFor(summary, score, lines.some((l) => l.trigger === 'app_switching') || progress.isUnlockedToday('tab_hoarder')),
    bestRoast: bestRoast(lines),
    level,
    stage: stageFor(level),
    accessories: progress.worn(),
    theme: settings.petTheme,
    streak: progress.streak,
    achievementsToday: progress.unlockedToday().map((a) => ({ emoji: a.emoji, title: a.title }))
  }
}

// ---------- Save / copy the rendered card ----------

const PNG_DATA_URL = /^data:image\/png;base64,[A-Za-z0-9+/=]+$/

function decode(dataUrl: unknown): Buffer | null {
  if (typeof dataUrl !== 'string' || dataUrl.length > 30_000_000 || !PNG_DATA_URL.test(dataUrl)) return null
  return Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64')
}

export async function saveReportImage(win: BrowserWindow | null, dataUrl: unknown): Promise<boolean> {
  const png = decode(dataUrl)
  if (!png) return false
  const options = {
    title: 'Save your Roast Report',
    defaultPath: join(app.getPath('pictures'), `Roast-Report-${localDay()}.png`),
    filters: [{ name: 'PNG image', extensions: ['png'] }]
  }
  const result = win ? await dialog.showSaveDialog(win, options) : await dialog.showSaveDialog(options)
  if (result.canceled || !result.filePath) return false
  writeFileSync(result.filePath, png)
  return true
}

export async function copyReportImage(dataUrl: unknown): Promise<boolean> {
  const png = decode(dataUrl)
  if (!png) return false
  try {
    await clipboard.write([new ClipboardItem({ 'image/png': new Blob([new Uint8Array(png)], { type: 'image/png' }) })])
    return true
  } catch (err) {
    log.error('Could not copy the report', err)
    return false
  }
}
