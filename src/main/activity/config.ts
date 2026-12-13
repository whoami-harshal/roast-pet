import { app } from 'electron'
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Category } from '@shared/types'

/**
 * Which apps and sites count as productive or distracting, plus the privacy blocklist.
 * Saved as activity-config.json in the userData folder so the user can edit it (the settings
 * window will in Step 8). Anything not listed is "neutral".
 *
 * Matching is case-insensitive. An app rule matches if any `match` string is part of the app's
 * name, or equals its executable name (e.g. "code" for Code.exe). A site rule matches if any
 * `match` string appears in the browser tab's title (or the page's host, where available).
 */
export interface AppRule {
  name: string
  match: string[]
  category: Category
}

export interface SiteRule {
  name: string
  match: string[]
  category: Category
  /** Video/streaming: keep counting even with no mouse/keyboard input (you're watching). */
  media?: boolean
}

export interface ActivityConfig {
  version: 1
  apps: AppRule[]
  sites: SiteRule[]
  /** Apps whose window titles are read to work out which website is open. */
  browsers: string[]
  privacy: {
    /** Never recorded at all, not even the name. */
    blockedApps: string[]
    /** If any of these words appear in a window title, that moment is not recorded. */
    blockedKeywords: string[]
  }
}

const P: Category = 'productive'
const D: Category = 'distracting'
const N: Category = 'neutral'

export const DEFAULT_CONFIG: ActivityConfig = {
  version: 1,
  apps: [
    // Making things
    { name: 'VS Code', match: ['visual studio code', 'code', 'code - insiders'], category: P },
    { name: 'Visual Studio', match: ['microsoft visual studio', 'devenv'], category: P },
    { name: 'Cursor', match: ['cursor'], category: P },
    { name: 'JetBrains IDE', match: ['intellij', 'idea64', 'pycharm', 'webstorm', 'clion', 'rider', 'goland', 'phpstorm', 'rustrover', 'datagrip'], category: P },
    { name: 'Android Studio', match: ['android studio', 'studio64'], category: P },
    { name: 'Xcode', match: ['xcode'], category: P },
    { name: 'Sublime Text', match: ['sublime text', 'sublime_text'], category: P },
    { name: 'Notepad++', match: ['notepad++'], category: P },
    { name: 'Terminal', match: ['windows terminal', 'windowsterminal', 'terminal', 'iterm2', 'warp', 'powershell', 'pwsh', 'cmd', 'mintty', 'git bash'], category: P },
    { name: 'Claude', match: ['claude'], category: P },
    { name: 'Word', match: ['microsoft word', 'winword'], category: P },
    { name: 'Excel', match: ['microsoft excel', 'excel'], category: P },
    { name: 'PowerPoint', match: ['microsoft powerpoint', 'powerpnt'], category: P },
    { name: 'OneNote', match: ['onenote'], category: P },
    { name: 'Pages / Numbers / Keynote', match: ['pages', 'numbers', 'keynote'], category: P },
    { name: 'Notion', match: ['notion'], category: P },
    { name: 'Obsidian', match: ['obsidian'], category: P },
    { name: 'Figma', match: ['figma'], category: P },
    { name: 'Adobe apps', match: ['photoshop', 'illustrator', 'premiere pro', 'after effects', 'indesign', 'lightroom'], category: P },
    { name: 'Blender', match: ['blender'], category: P },
    { name: 'DaVinci Resolve', match: ['davinci resolve', 'resolve'], category: P },
    { name: 'Python IDLE', match: ['idle (python', 'pythonw'], category: P },
    // Talking to people: neither good nor bad
    { name: 'Microsoft Teams', match: ['microsoft teams', 'ms-teams', 'teams'], category: N },
    { name: 'Zoom', match: ['zoom'], category: N },
    { name: 'Slack', match: ['slack'], category: N },
    { name: 'Outlook', match: ['outlook', 'olk'], category: N },
    { name: 'Spotify', match: ['spotify'], category: N },
    { name: 'File Explorer', match: ['windows explorer', 'explorer', 'finder'], category: N },
    // Fun
    { name: 'Discord', match: ['discord'], category: D },
    { name: 'Steam', match: ['steam', 'steamwebhelper'], category: D },
    { name: 'Epic Games', match: ['epic games', 'epicgameslauncher'], category: D },
    { name: 'Xbox', match: ['xbox', 'gamebar'], category: D },
    { name: 'Riot / Valorant / League', match: ['riot client', 'valorant', 'league of legends'], category: D },
    { name: 'Minecraft', match: ['minecraft', 'javaw'], category: D },
    { name: 'Roblox', match: ['roblox'], category: D },
    { name: 'Other games', match: ['counter-strike', 'cs2', 'dota', 'fortnite', 'pubg', 'gta', 'genshin', 'apex legends', 'call of duty', 'ea sports fc', 'clash', 'solitaire', 'candy crush'], category: D },
    { name: 'Netflix', match: ['netflix'], category: D },
    { name: 'Prime Video', match: ['prime video'], category: D },
    { name: 'VLC', match: ['vlc media player', 'vlc'], category: D },
    { name: 'PowerDVD', match: ['powerdvd'], category: D },
    { name: 'Instagram', match: ['instagram'], category: D }
  ],
  sites: [
    // Productive
    { name: 'GitHub', match: ['github'], category: P },
    { name: 'GitLab', match: ['gitlab'], category: P },
    { name: 'Stack Overflow', match: ['stack overflow', 'stackoverflow'], category: P },
    { name: 'MDN', match: ['mdn web docs', 'developer.mozilla.org'], category: P },
    { name: 'LeetCode', match: ['leetcode'], category: P },
    { name: 'Codeforces', match: ['codeforces'], category: P },
    { name: 'HackerRank', match: ['hackerrank'], category: P },
    { name: 'GeeksforGeeks', match: ['geeksforgeeks'], category: P },
    { name: 'W3Schools', match: ['w3schools'], category: P },
    { name: 'Google Docs', match: ['google docs', 'google sheets', 'google slides', 'docs.google.com'], category: P },
    { name: 'Notion', match: ['notion'], category: P },
    { name: 'Figma', match: ['figma'], category: P },
    { name: 'Overleaf', match: ['overleaf'], category: P },
    { name: 'Kaggle', match: ['kaggle'], category: P },
    { name: 'Coursera / Udemy', match: ['coursera', 'udemy', 'edx', 'khan academy'], category: P },
    { name: 'ChatGPT', match: ['chatgpt'], category: P },
    { name: 'Claude', match: ['claude'], category: P },
    { name: 'Jira / Confluence', match: ['jira', 'confluence'], category: P },
    { name: 'Linear', match: ['linear'], category: P },
    { name: 'Localhost', match: ['localhost', '127.0.0.1'], category: P },
    // Neutral
    { name: 'Gmail', match: ['gmail'], category: N },
    { name: 'Outlook', match: ['outlook'], category: N },
    { name: 'Google Search', match: ['google search'], category: N },
    { name: 'Wikipedia', match: ['wikipedia'], category: N },
    { name: 'Google Calendar', match: ['google calendar'], category: N },
    // Distracting
    { name: 'YouTube', match: ['youtube'], category: D, media: true },
    { name: 'Instagram', match: ['instagram'], category: D },
    { name: 'Facebook', match: ['facebook'], category: D },
    { name: 'X / Twitter', match: ['twitter', ' / x', 'x.com'], category: D },
    { name: 'Reddit', match: ['reddit'], category: D },
    { name: 'Netflix', match: ['netflix'], category: D, media: true },
    { name: 'Prime Video', match: ['prime video', 'primevideo'], category: D, media: true },
    { name: 'Hotstar', match: ['hotstar'], category: D, media: true },
    { name: 'Disney+', match: ['disney+', 'disneyplus'], category: D, media: true },
    { name: 'Crunchyroll', match: ['crunchyroll'], category: D, media: true },
    { name: 'Twitch', match: ['twitch'], category: D, media: true },
    { name: 'TikTok', match: ['tiktok'], category: D },
    { name: 'Snapchat', match: ['snapchat'], category: D },
    { name: 'Pinterest', match: ['pinterest'], category: D },
    { name: '9GAG', match: ['9gag'], category: D },
    { name: 'Cricket scores', match: ['cricbuzz', 'espncricinfo'], category: D },
    { name: 'Shopping', match: ['amazon.in', 'amazon.com', 'flipkart', 'myntra', 'meesho', 'ajio'], category: D }
  ],
  browsers: ['google chrome', 'chrome', 'microsoft edge', 'msedge', 'firefox', 'brave', 'opera', 'safari', 'arc', 'vivaldi', 'zen', 'chromium'],
  privacy: {
    blockedApps: [
      '1password', 'bitwarden', 'lastpass', 'keepass', 'keepassxc', 'dashlane', 'keeper', 'nordpass', 'proton pass', 'keychain access', 'passwords',
      'whatsapp', 'signal', 'telegram', 'messages', 'messenger'
    ],
    blockedKeywords: [
      // Private browsing
      'incognito', 'inprivate', 'private browsing', 'private window',
      // Money
      'bank', 'banking', 'netbanking', 'net banking', 'credit card', 'debit card', 'paypal', 'paytm', 'phonepe', 'google pay', 'gpay', 'upi',
      'sbi', 'hdfc', 'icici', 'axis bank', 'kotak', 'zerodha', 'groww', 'demat',
      // Secrets and private chats
      'password', 'passwords', 'whatsapp', 'telegram', 'signal'
    ]
  }
}

const configPath = (): string => join(app.getPath('userData'), 'activity-config.json')

let current: ActivityConfig | null = null

/** The active config. Created from the defaults on first run; the user's edits are kept after that. */
export function getActivityConfig(): ActivityConfig {
  if (current) return current
  current = DEFAULT_CONFIG
  try {
    if (existsSync(configPath())) {
      const parsed = JSON.parse(readFileSync(configPath(), 'utf8')) as Partial<ActivityConfig>
      current = {
        ...DEFAULT_CONFIG,
        ...parsed,
        privacy: { ...DEFAULT_CONFIG.privacy, ...parsed.privacy }
      }
    } else {
      saveActivityConfig(DEFAULT_CONFIG)
    }
  } catch (err) {
    // A broken file must never stop the pet; fall back to defaults and leave the file for the user to fix.
    console.error('activity-config.json is invalid, using defaults', err)
  }
  return current
}

export function saveActivityConfig(config: ActivityConfig): void {
  current = config
  try {
    const tmp = `${configPath()}.tmp`
    writeFileSync(tmp, JSON.stringify(config, null, 2))
    renameSync(tmp, configPath())
  } catch (err) {
    console.error('Failed to save activity config', err)
  }
}

/** Re-read the file (after the user edits it). */
export function reloadActivityConfig(): ActivityConfig {
  current = null
  return getActivityConfig()
}
