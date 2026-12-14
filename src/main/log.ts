import { app } from 'electron'
import { appendFileSync, existsSync, mkdirSync, renameSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'

/**
 * A simple log file: <logs folder>/roast-pet.log (on Windows %APPDATA%\Roast Pet\logs, on macOS
 * ~/Library/Logs/Roast Pet). Rotated at 1 MB, keeping one old file.
 *
 * Privacy: only log our own messages and errors. Never log window titles, URLs, app names
 * the user was in, roast text or anything else about what the user did.
 */

const MAX_BYTES = 1_000_000
let file: string | null = null
let writes = 0

function logFile(): string | null {
  if (file) return file
  try {
    const dir = app.getPath('logs')
    mkdirSync(dir, { recursive: true })
    file = join(dir, 'roast-pet.log')
  } catch {
    return null
  }
  return file
}

function rotate(path: string): void {
  try {
    if (existsSync(path) && statSync(path).size > MAX_BYTES) {
      const old = path.replace(/\.log$/, '.old.log')
      rmSync(old, { force: true })
      renameSync(path, old)
    }
  } catch {
    // Never let logging break the app.
  }
}

function describe(err: unknown): string {
  if (err instanceof Error) return err.stack ?? `${err.name}: ${err.message}`
  if (err === undefined) return ''
  try {
    return typeof err === 'string' ? err : JSON.stringify(err)
  } catch {
    return String(err)
  }
}

function write(level: 'INFO' | 'WARN' | 'ERROR', message: string, err?: unknown): void {
  const detail = describe(err)
  const line = `${new Date().toISOString()} ${level} ${message}${detail ? ` | ${detail}` : ''}\n`
  if (!app.isPackaged) (level === 'ERROR' ? console.error : level === 'WARN' ? console.warn : console.log)(line.trimEnd())
  const path = logFile()
  if (!path) return
  try {
    if (writes++ % 50 === 0) rotate(path)
    appendFileSync(path, line)
  } catch {
    // Disk full or read-only: keep running without a log.
  }
}

export const log = {
  info: (message: string): void => write('INFO', message),
  warn: (message: string, err?: unknown): void => write('WARN', message, err),
  error: (message: string, err?: unknown): void => write('ERROR', message, err)
}

/** Log crashes instead of showing an error dialog; the pet keeps going where it can. */
export function installCrashLogging(): void {
  process.on('uncaughtException', (err) => log.error('Uncaught exception', err))
  process.on('unhandledRejection', (reason) => log.error('Unhandled promise rejection', reason))
  app.on('child-process-gone', (_e, details) => {
    if (details.reason !== 'clean-exit') log.warn(`${details.type} process gone: ${details.reason} (exit ${details.exitCode})`)
  })
}

export const logFolder = (): string => app.getPath('logs')
