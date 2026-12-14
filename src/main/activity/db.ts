import { app } from 'electron'
import Database from 'better-sqlite3'
import { join } from 'node:path'
import type { Category, DaySummary, UsageEntry } from '@shared/types'
import { log } from '../log'

/**
 * Local usage database (activity.db in the userData folder).
 *
 * Stores only: date, app/site name, category, seconds. No window titles, no URLs, nothing else.
 * Time is collected in memory and written once a minute, so the disk isn't touched every 5 s.
 */

const KEEP_DAYS = 30
const FLUSH_EVERY_MS = 60_000

type Db = InstanceType<typeof Database>

let db: Db | null = null
let flushTimer: NodeJS.Timeout | null = null
const pending = new Map<string, { day: string; name: string; kind: 'app' | 'site'; category: Category; seconds: number }>()

/** Local calendar date as YYYY-MM-DD. */
export function localDay(date = new Date()): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function open(): Db {
  if (db) return db
  db = new Database(join(app.getPath('userData'), 'activity.db'))
  db.pragma('journal_mode = WAL')
  db.exec(`
    CREATE TABLE IF NOT EXISTS usage (
      day      TEXT NOT NULL,
      name     TEXT NOT NULL,
      kind     TEXT NOT NULL CHECK (kind IN ('app', 'site')),
      category TEXT NOT NULL CHECK (category IN ('productive', 'distracting', 'neutral')),
      seconds  REAL NOT NULL DEFAULT 0,
      PRIMARY KEY (day, name, kind)
    )
  `)
  deleteOldData()
  flushTimer = setInterval(flush, FLUSH_EVERY_MS)
  return db
}

/** Count `seconds` of use for an app or site today. */
export function addUsage(entry: { name: string; kind: 'app' | 'site'; category: Category }, seconds: number): void {
  open()
  const day = localDay()
  const key = `${day}\u0000${entry.kind}\u0000${entry.name}`
  const row = pending.get(key)
  if (row) {
    row.seconds += seconds
    row.category = entry.category
  } else {
    pending.set(key, { day, ...entry, seconds })
  }
}

/** Write collected time to disk. Called every minute, before reading, and on quit. */
export function flush(): void {
  if (db && prunedDay !== localDay()) deleteOldData()
  if (!db || pending.size === 0) return
  const upsert = db.prepare(`
    INSERT INTO usage (day, name, kind, category, seconds) VALUES (@day, @name, @kind, @category, @seconds)
    ON CONFLICT (day, name, kind) DO UPDATE SET seconds = seconds + excluded.seconds, category = excluded.category
  `)
  const rows = [...pending.values()]
  pending.clear()
  try {
    db.transaction(() => rows.forEach((r) => upsert.run(r)))()
  } catch (err) {
    log.error('Failed to save activity', err)
  }
}

/** Totals per app/site and per category for a day (today by default). */
export function getDaySummary(day = localDay()): DaySummary {
  const database = open()
  flush()
  const rows = database
    .prepare('SELECT name, kind, category, seconds FROM usage WHERE day = ? ORDER BY seconds DESC')
    .all(day) as UsageEntry[]
  const byCategory: Record<Category, number> = { productive: 0, distracting: 0, neutral: 0 }
  let totalSeconds = 0
  for (const r of rows) {
    r.seconds = Math.round(r.seconds)
    byCategory[r.category] += r.seconds
    totalSeconds += r.seconds
  }
  return { day, totalSeconds, byCategory, entries: rows }
}

/** Total tracked seconds per day, newest first. */
export function getDayTotals(): { day: string; totalSeconds: number }[] {
  const database = open()
  flush()
  const rows = database
    .prepare('SELECT day, SUM(seconds) AS totalSeconds FROM usage GROUP BY day ORDER BY day DESC')
    .all() as { day: string; totalSeconds: number }[]
  return rows.map((r) => ({ day: r.day, totalSeconds: Math.round(r.totalSeconds) }))
}

export function getTodaySummary(): DaySummary {
  return getDaySummary(localDay())
}

let prunedDay = ''

/** Keep only the last 30 days. Runs on start and then once a day (from flush). */
function deleteOldData(): void {
  prunedDay = localDay()
  const cutoff = new Date()
  cutoff.setDate(cutoff.getDate() - KEEP_DAYS)
  db?.prepare('DELETE FROM usage WHERE day < ?').run(localDay(cutoff))
}

/** Erase everything the tracker has stored (for the "delete all" button in Step 8). */
export function deleteAllActivity(): void {
  pending.clear()
  open().exec('DELETE FROM usage')
}

export function closeActivityDb(): void {
  if (flushTimer) clearInterval(flushTimer)
  flushTimer = null
  flush()
  db?.close()
  db = null
}
