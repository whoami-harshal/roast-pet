import { basename, extname } from 'node:path'
import type { Category } from '@shared/types'
import type { ActivityConfig } from './config'

/** What the user is doing right now, reduced to a name. Titles never leave this module. */
export type Activity =
  | { kind: 'app' | 'site'; name: string; category: Category; media: boolean }
  | { kind: 'private' }

export interface WindowInfo {
  title: string
  ownerName: string
  ownerPath: string
  url?: string
}

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const patternCache = new Map<string, RegExp>()

/** Whole-word, case-insensitive match ("code" matches "Visual Studio Code" but not "Xcode"). */
function containsWord(haystack: string, needle: string): boolean {
  let re = patternCache.get(needle)
  if (!re) {
    const n = needle.toLowerCase()
    // Only enforce a word boundary at ends of the needle that are letters/digits,
    // so needles like " / x" or "disney+" still work.
    const before = /^[\p{L}\p{N}]/u.test(n) ? '(?<![\\p{L}\\p{N}])' : ''
    const after = /[\p{L}\p{N}]$/u.test(n) ? '(?![\\p{L}\\p{N}])' : ''
    re = new RegExp(`${before}${escape(n)}${after}`, 'u')
    patternCache.set(needle, re)
  }
  return re.test(haystack)
}

function exeName(path: string): string {
  const file = basename(path || '')
  return file.slice(0, file.length - extname(file).length).toLowerCase()
}

function matchesApp(match: string[], name: string, exe: string): boolean {
  return match.some((m) => exe === m.toLowerCase() || containsWord(name, m))
}

// Browsers put their own name at the end of the title ("Page - YouTube - Google Chrome").
const TITLE_SEPARATORS = /\s+[-–—|·•:]\s+/

/**
 * Works out which app or site is in front. Returns null for "nothing worth recording"
 * (no window, the pet itself) and { kind: 'private' } for anything on the privacy blocklist.
 */
export function classify(win: WindowInfo | undefined, config: ActivityConfig, selfPath: string): Activity | null {
  if (!win) return null
  const name = (win.ownerName || '').toLowerCase()
  const exe = exeName(win.ownerPath)
  if (!name && !exe) return null
  if (win.ownerPath && win.ownerPath.toLowerCase() === selfPath.toLowerCase()) return null

  // Privacy first: blocked apps and sensitive titles are never recorded, not even their names.
  const title = (win.title || '').toLowerCase()
  const url = (win.url || '').toLowerCase()
  if (matchesApp(config.privacy.blockedApps, name, exe)) return { kind: 'private' }
  if (config.privacy.blockedKeywords.some((k) => containsWord(title, k) || containsWord(url, k))) {
    return { kind: 'private' }
  }

  const isBrowser = matchesApp(config.browsers, name, exe)
  if (isBrowser) {
    const site = findSite(title, url, config)
    if (site) return { kind: 'site', name: site.name, category: site.category, media: !!site.media }
    // An unlisted site: record only that the browser was used, never which page.
    return { kind: 'site', name: 'Other websites', category: 'neutral', media: false }
  }

  const rule = config.apps.find((r) => matchesApp(r.match, name, exe))
  if (rule) return { kind: 'app', name: rule.name, category: rule.category, media: false }
  return { kind: 'app', name: win.ownerName || exe, category: 'neutral', media: false }
}

function findSite(title: string, url: string, config: ActivityConfig): ActivityConfig['sites'][number] | undefined {
  if (url) {
    let host = ''
    try {
      host = new URL(url).hostname
    } catch {
      /* not a URL */
    }
    const byHost = host && config.sites.find((s) => s.match.some((m) => containsWord(host, m)))
    if (byHost) return byHost
  }
  // The site's name is usually the last part of the title, so check from the end:
  // "GitHub tutorial - YouTube" is YouTube, not GitHub.
  const parts = title.split(TITLE_SEPARATORS)
  for (let i = parts.length - 1; i >= 0; i--) {
    const site = config.sites.find((s) => s.match.some((m) => containsWord(parts[i], m)))
    if (site) return site
  }
  return config.sites.find((s) => s.match.some((m) => containsWord(title, m)))
}
