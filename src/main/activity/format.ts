import type { DaySummary } from '@shared/types'

/** 3725 -> "1h 2m", 420 -> "7m", 40 -> "40s". */
export function formatDuration(seconds: number): string {
  const s = Math.round(seconds)
  if (s < 60) return `${s}s`
  const h = Math.floor(s / 3600)
  const m = Math.round((s % 3600) / 60)
  return h ? `${h}h ${m}m` : `${m}m`
}

/** A short one-line summary, e.g. for the pet to say. */
export function describeDay(summary: DaySummary, top = 3): string {
  if (summary.totalSeconds < 60) return "Abhi tak kuch track nahi hua. I'm watching though 👀"
  const tops = summary.entries
    .slice(0, top)
    .map((e) => `${e.name} ${formatDuration(e.seconds)}`)
    .join(', ')
  const { productive, distracting } = summary.byCategory
  return `Today so far 📊 ${tops}. Productive ${formatDuration(productive)} · distracting ${formatDuration(distracting)}.`
}
