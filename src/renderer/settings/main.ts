import type {
  ActivityConfig,
  AppRule,
  Category,
  DataOverview,
  OllamaInfo,
  Personality,
  PetMode,
  PetSize,
  PetTheme,
  ProgressView,
  Reminder,
  RoastIntensity,
  RoastLanguage,
  SettingsPatch,
  SettingsView,
  SiteRule
} from '@shared/types'

const api = window.roastPet

// ---------- Tiny DOM helpers (textContent only: user text is never parsed as HTML) ----------

type Child = Node | string | null | undefined | false
type Props = Record<string, unknown> & { class?: string; text?: string; on?: Record<string, (e: Event) => void> }

function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag)
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue
    if (key === 'class') el.className = String(value)
    else if (key === 'text') el.textContent = String(value)
    else if (key === 'on') for (const [ev, fn] of Object.entries(value as Record<string, EventListener>)) el.addEventListener(ev, fn)
    else if (key === 'style') el.setAttribute('style', String(value))
    else if (key in el && typeof value !== 'string') (el as unknown as Record<string, unknown>)[key] = value
    else el.setAttribute(key, value === true ? '' : String(value))
  }
  for (const c of children) if (c) el.append(c)
  return el
}

let toastTimer: ReturnType<typeof setTimeout> | undefined
function toast(text: string): void {
  const el = document.getElementById('toast')!
  el.textContent = text
  el.classList.add('show')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => el.classList.remove('show'), 1800)
}

function confirmModal(title: string, text: string, ok: string, danger = false): Promise<boolean> {
  return new Promise((resolve) => {
    const root = document.getElementById('modal-root')!
    const close = (answer: boolean): void => {
      root.replaceChildren()
      document.removeEventListener('keydown', onKey)
      resolve(answer)
    }
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') close(false)
    }
    document.addEventListener('keydown', onKey)
    const okBtn = h('button', { class: danger ? 'btn danger' : 'btn primary', text: ok, on: { click: () => close(true) } })
    root.append(
      h(
        'div',
        { class: 'modal-backdrop', on: { click: (e) => e.target === e.currentTarget && close(false) } },
        h(
          'div',
          { class: 'modal', role: 'dialog', 'aria-modal': 'true' },
          h('h3', { text: title }),
          h('p', { text }),
          h('div', { class: 'actions' }, h('button', { class: 'btn ghost', text: 'Cancel', on: { click: () => close(false) } }), okBtn)
        )
      )
    )
    okBtn.focus()
  })
}

// ---------- Building blocks ----------

function card(title: string, desc: string | null, ...children: Child[]): HTMLElement {
  return h('section', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', { text: title }), desc && h('p', { class: 'card-desc', text: desc })), ...children)
}

function row(label: string, hint: string | null, ...controls: Child[]): HTMLElement {
  return h(
    'div',
    { class: 'row' },
    h('div', {}, h('div', { class: 'row-label', text: label }), hint && h('div', { class: 'row-hint', text: hint })),
    h('div', { class: 'row-control' }, ...controls)
  )
}

function toggle(checked: boolean, onChange: (v: boolean) => void, label: string, disabled = false): HTMLButtonElement {
  const el = h('button', { class: 'toggle', role: 'switch', 'aria-checked': String(checked), 'aria-label': label, disabled })
  el.addEventListener('click', () => {
    const next = el.getAttribute('aria-checked') !== 'true'
    el.setAttribute('aria-checked', String(next))
    onChange(next)
  })
  return el
}

function segmented<T extends string>(options: [T, string][], value: T, onChange: (v: T) => void): HTMLElement {
  const el = h('div', { class: 'segmented', role: 'radiogroup' })
  el.style.setProperty('--n', String(options.length))
  const select = (i: number): void => {
    el.style.setProperty('--i', String(i))
    el.querySelectorAll('button').forEach((b, j) => {
      b.classList.toggle('on', i === j)
      b.setAttribute('aria-checked', String(i === j))
    })
  }
  options.forEach(([v, label], i) =>
    el.append(
      h('button', {
        role: 'radio',
        text: label,
        on: {
          click: () => {
            select(i)
            onChange(v)
          }
        }
      })
    )
  )
  select(Math.max(0, options.findIndex(([v]) => v === value)))
  return el
}

interface Choice<T> {
  value: T
  emoji: string
  title: string
  desc: string
  sample?: string
}

function choices<T extends string>(items: Choice<T>[], value: T, onChange: (v: T) => boolean | void): HTMLElement {
  const el = h('div', { class: 'choices', role: 'radiogroup' })
  const buttons = items.map((item) => {
    const b = h(
      'button',
      { class: 'choice', role: 'radio' },
      h('span', { class: 'emoji', text: item.emoji }),
      h('span', { class: 'title', text: item.title }),
      h('span', { class: 'desc', text: item.desc }),
      item.sample && h('span', { class: 'sample', text: item.sample })
    )
    b.addEventListener('click', () => {
      if (onChange(item.value) === false) return
      mark(item.value)
    })
    el.append(b)
    return b
  })
  const mark = (v: T): void =>
    buttons.forEach((b, i) => {
      b.classList.toggle('selected', items[i].value === v)
      b.setAttribute('aria-checked', String(items[i].value === v))
    })
  mark(value)
  return el
}

function chipEditor(list: string[], placeholder: string, onChange: (list: string[]) => void): HTMLElement {
  const items = [...list]
  const chips = h('div', { class: 'chips' })
  const draw = (): void => {
    chips.replaceChildren(
      ...items.map((item, i) =>
        h(
          'span',
          { class: 'chip' },
          item,
          h('button', {
            'aria-label': `Remove ${item}`,
            text: '✕',
            on: {
              click: () => {
                items.splice(i, 1)
                draw()
                onChange(items)
              }
            }
          })
        )
      )
    )
    if (!items.length) chips.append(h('span', { class: 'row-hint', text: 'Nothing here yet.' }))
  }
  const input = h('input', { class: 'input', placeholder })
  const add = (): void => {
    const v = input.value.trim()
    if (!v || items.some((x) => x.toLowerCase() === v.toLowerCase())) return
    items.push(v)
    input.value = ''
    draw()
    onChange(items)
  }
  input.addEventListener('keydown', (e) => e.key === 'Enter' && add())
  draw()
  return h('div', {}, chips, h('div', { class: 'add-row' }, input, h('button', { class: 'btn', text: 'Add', on: { click: add } })))
}

const fmtTime = (ms: number): string => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })

function fmtWhen(ms: number): string {
  const d = new Date(ms)
  const today = new Date()
  const tomorrow = new Date()
  tomorrow.setDate(today.getDate() + 1)
  if (d.toDateString() === today.toDateString()) return `today ${fmtTime(ms)}`
  if (d.toDateString() === tomorrow.toDateString()) return `tomorrow ${fmtTime(ms)}`
  return d.toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
}

function fmtDuration(seconds: number): string {
  const m = Math.round(seconds / 60)
  if (m < 1) return `${Math.round(seconds)}s`
  if (m < 60) return `${m}m`
  return `${Math.floor(m / 60)}h ${m % 60}m`
}

// ---------- State ----------

let view: SettingsView

async function patch(p: SettingsPatch, message = 'Saved'): Promise<void> {
  view = await api.updateSettings(p)
  toast(message)
}

// ---------- Pages ----------

const MODES: Choice<PetMode>[] = [
  { value: 'roast', emoji: '🔥', title: 'Roast', desc: 'Roasts you for slacking, hypes you up when you work.' },
  { value: 'reminder', emoji: '⏰', title: 'Reminder buddy', desc: 'No comments on your apps. Just your reminders.' },
  { value: 'coach', emoji: '🧘', title: 'Focus coach', desc: 'Kind, practical nudges instead of roasts.' },
  { value: 'mixed', emoji: '✨', title: 'Mixed', desc: 'Roasts, praise and reminders. The full pet.' }
]

function nameInput(value: string, placeholder: string, onSave: (v: string) => void): HTMLInputElement {
  const input = h('input', { class: 'input', value, placeholder, maxlength: '24', style: 'width:200px' })
  input.addEventListener('change', () => onSave(input.value.trim()))
  input.addEventListener('keydown', (e) => e.key === 'Enter' && input.blur())
  return input
}

function generalPage(): HTMLElement {
  const cooldownValue = h('span', { class: 'slider-value', text: `${view.roastCooldownMinutes} min` })
  const cooldown = h('input', { type: 'range', min: '5', max: '60', step: '5', value: String(view.roastCooldownMinutes) })
  const fill = (): void => cooldown.style.setProperty('--fill', `${((Number(cooldown.value) - 5) / 55) * 100}%`)
  fill()
  cooldown.addEventListener('input', () => {
    cooldownValue.textContent = `${cooldown.value} min`
    fill()
  })
  cooldown.addEventListener('change', () => void patch({ roastCooldownMinutes: Number(cooldown.value) }))

  const q = view.quietHours
  const from = h('input', { class: 'input', type: 'time', value: q.from, disabled: !q.enabled })
  const to = h('input', { class: 'input', type: 'time', value: q.to, disabled: !q.enabled })
  from.addEventListener('change', () => void patch({ quietHours: { from: from.value } }))
  to.addEventListener('change', () => void patch({ quietHours: { to: to.value } }))

  return h(
    'div',
    {},
    h('h1', { text: 'General' }),
    h('p', { class: 'lead', text: 'What your pet is for, and when it may speak up.' }),
    card('Mode', null, choices(MODES, view.mode, (mode) => void patch({ mode }, 'Mode updated'))),
    card(
      'Names',
      'Only used on this computer (never sent to an AI).',
      row('Pet name', null, nameInput(view.petName, 'Blobby', (petName) => void patch({ petName }, 'Name saved'))),
      row('Your name', 'Shown on your Roast Report.', nameInput(view.userName, 'Your name', (userName) => void patch({ userName }, 'Name saved')))
    ),
    card(
      'Behaviour',
      null,
      h(
        'div',
        { class: 'row' },
        h(
          'div',
          { style: 'flex:1' },
          h('div', { class: 'row-label' }, 'At most one roast every ', cooldownValue),
          h('div', { class: 'row-hint', text: 'Praise and reminders have their own timing.' }),
          h('div', { class: 'slider-wrap' }, cooldown)
        )
      ),
      row('Sound', 'Little blips and boings.', toggle(view.soundOn, (soundOn) => void patch({ soundOn }), 'Sound')),
      row(
        'Do not disturb in fullscreen',
        'Hides during fullscreen games, videos and presentations. Anything it wanted to say waits.',
        toggle(view.dndFullscreen, (dndFullscreen) => void patch({ dndFullscreen }), 'Do not disturb in fullscreen')
      ),
      row(
        'Start with my computer',
        view.launchOnStartupAvailable ? 'Opens quietly in the tray when you log in.' : 'Works in the installed app (not in this development build).',
        toggle(view.launchOnStartup, (launchOnStartup) => void patch({ launchOnStartup }), 'Start with my computer', !view.launchOnStartupAvailable)
      ),
      row(
        'Check for updates',
        view.updatesAvailable
          ? `Asks GitHub every few hours if there's a newer version. Nothing about you is sent. You have v${view.version}.`
          : 'Works in the installed app (not in this development build).',
        toggle(view.autoUpdate, (autoUpdate) => void patch({ autoUpdate }), 'Check for updates', !view.updatesAvailable)
      ),
      row(
        'Quiet hours',
        'No roasts or repeating reminders. One-time reminders still come.',
        from,
        h('span', { class: 'row-hint', text: 'to' }),
        to,
        toggle(
          q.enabled,
          (enabled) => {
            from.disabled = !enabled
            to.disabled = !enabled
            void patch({ quietHours: { enabled } })
          },
          'Quiet hours'
        )
      )
    )
  )
}

const PERSONALITY_CHOICES: Choice<Personality | 'mix'>[] = [
  { value: 'mix', emoji: '🎲', title: 'Mix', desc: 'A different one every time.', sample: '"Surprise me."' },
  { value: 'savage', emoji: '😈', title: 'Savage', desc: 'Sharp, witty, no mercy (well, a little).', sample: '"Your attention span just left the chat."' },
  { value: 'wholesome', emoji: '🥹', title: 'Wholesome', desc: 'Gentle teasing, lots of love.', sample: '"You\'ve got this, one tab at a time."' },
  { value: 'desi_mom', emoji: '🩴', title: 'Desi Mom', desc: 'Scolds with love. Knows Sharma ji ka beta.', sample: '"Beta, laptop band karo!"' },
  { value: 'gym_bro', emoji: '💪', title: 'Gym Bro', desc: 'Everything is gains, bro.', sample: '"No half reps, champ."' },
  { value: 'professor', emoji: '🎓', title: 'Disappointed Professor', desc: 'Dry, formal, grading you.', sample: '"I\'m not angry. I\'m disappointed."' }
]

function personalityPage(): HTMLElement {
  const levels: RoastIntensity[] = ['mild', 'medium', 'spicy']
  const names = ['Gentle tease', 'Cheeky', 'Emotional damage 💀']
  const slider = h('input', { type: 'range', min: '0', max: '2', step: '1', value: String(levels.indexOf(view.ai.intensity)), 'aria-label': 'Roast intensity' })
  const labels = h('div', { class: 'slider-labels' }, ...names.map((n) => h('span', { text: n })))
  const paint = (): void => {
    const i = Number(slider.value)
    slider.style.setProperty('--fill', `${i * 50}%`)
    labels.querySelectorAll('span').forEach((s, j) => s.classList.toggle('on', i === j))
  }
  paint()
  slider.addEventListener('input', paint)
  slider.addEventListener('change', () => void patch({ ai: { intensity: levels[Number(slider.value)] } }))

  return h(
    'div',
    {},
    h('h1', { text: 'Personality' }),
    h('p', { class: 'lead', text: 'Who your pet is and how hard it goes.' }),
    card('Personality', null, choices(PERSONALITY_CHOICES, view.personality, (personality) => void patch({ personality }, 'Personality updated'))),
    card(
      'Roast intensity',
      'How spicy AI roasts get. On "Gentle tease", Mix also skips the Savage personality.',
      h('div', { class: 'slider-wrap' }, slider, labels)
    ),
    card(
      'Language',
      'For AI-written lines. The pre-written lines are a mix of English and Hinglish.',
      segmented<RoastLanguage>(
        [
          ['english', 'English'],
          ['hinglish', 'Hinglish'],
          ['hindi', 'हिन्दी Hindi']
        ],
        view.ai.language,
        (language) => void patch({ ai: { language } })
      )
    )
  )
}

const THEMES: { value: PetTheme; name: string; c1: string; c2: string }[] = [
  { value: 'sky', name: 'Sky', c1: '#a6dcff', c2: '#4f97f5' },
  { value: 'mint', name: 'Mint', c1: '#b5f5d8', c2: '#3cc48f' },
  { value: 'grape', name: 'Grape', c1: '#e7d4ff', c2: '#a56cf0' },
  { value: 'peach', name: 'Peach', c1: '#ffd9bd', c2: '#ff8a5c' },
  { value: 'bubblegum', name: 'Bubblegum', c1: '#ffd3ea', c2: '#f472b6' },
  { value: 'sunny', name: 'Sunny', c1: '#fff0b8', c2: '#ffbf2e' }
]
const PREVIEW_SIZE: Record<PetSize, [number, number]> = { small: [86, 72], medium: [110, 92], large: [130, 109] }

function lookPage(): HTMLElement {
  const blob = h('div', { class: 'mini-blob' }, h('i'), h('i'))
  const paint = (): void => {
    const t = THEMES.find((x) => x.value === view.petTheme) ?? THEMES[0]
    blob.style.setProperty('--c1', t.c1)
    blob.style.setProperty('--c2', t.c2)
    const [w, hgt] = PREVIEW_SIZE[view.petSize]
    blob.style.width = `${w}px`
    blob.style.height = `${hgt}px`
  }
  paint()

  const swatches = h('div', { class: 'swatches' })
  const drawSwatches = (): void =>
    swatches.replaceChildren(
      ...THEMES.map((t) =>
        h(
          'div',
          {},
          h('button', {
            class: `swatch${view.petTheme === t.value ? ' selected' : ''}`,
            style: `background: radial-gradient(circle at 35% 30%, ${t.c1}, ${t.c2} 75%)`,
            'aria-label': t.name,
            on: {
              click: async () => {
                await patch({ petTheme: t.value }, `${t.name} it is`)
                drawSwatches()
                paint()
              }
            }
          }),
          h('div', { class: 'swatch-label', text: t.name })
        )
      )
    )
  drawSwatches()

  return h(
    'div',
    {},
    h('h1', { text: 'Look' }),
    h('p', { class: 'lead', text: 'Make the blob yours. Moods still change its colour for a moment.' }),
    card(
      'Your pet',
      null,
      h(
        'div',
        { class: 'look' },
        h('div', { class: 'preview' }, blob),
        h(
          'div',
          {},
          h('div', { class: 'row-label', text: 'Size' }),
          h(
            'div',
            { style: 'margin: 8px 0 20px' },
            segmented<PetSize>(
              [
                ['small', 'Small'],
                ['medium', 'Medium'],
                ['large', 'Large']
              ],
              view.petSize,
              async (petSize) => {
                await patch({ petSize })
                paint()
              }
            )
          ),
          h('div', { class: 'row-label', text: 'Colour', style: 'margin-bottom:10px' }),
          swatches
        )
      )
    )
  )
}

// ---------- Reminders ----------

let reminders: Reminder[] = []

const PRESETS: { emoji: string; text: string; every: number }[] = [
  { emoji: '💧', text: 'Drink water', every: 60 },
  { emoji: '🧘', text: 'Stretch for a minute', every: 45 },
  { emoji: '👀', text: 'Look away from the screen for 20 seconds', every: 20 },
  { emoji: '🚶', text: 'Get up and walk a little', every: 120 }
]

function describeSchedule(r: Reminder): string {
  if (r.repeat === 'once') return `Once, ${fmtWhen(r.at ?? r.nextAt)}`
  if (r.repeat === 'daily') return `Every day at ${r.time}`
  const m = r.everyMinutes ?? 60
  return m % 60 === 0 ? `Every ${m === 60 ? 'hour' : `${m / 60} hours`}` : `Every ${m} min`
}

async function saveReminders(list: Reminder[], message: string): Promise<void> {
  reminders = await api.saveReminders(list)
  toast(message)
}

function remindersPage(): HTMLElement {
  const list = h('div', {})
  const drawList = (): void => {
    list.replaceChildren()
    if (!reminders.length) {
      list.append(h('div', { class: 'empty', text: 'No reminders yet. Add one below or pick a quick one.' }))
      return
    }
    for (const r of reminders) {
      const icon = r.repeat === 'once' ? '📌' : r.repeat === 'daily' ? '📅' : '🔁'
      list.append(
        h(
          'div',
          { class: `reminder${r.enabled ? '' : ' off'}` },
          h('span', { class: 'r-icon', text: icon }),
          h(
            'div',
            {},
            h('div', { class: 'r-text', text: r.text }),
            h('div', { class: 'r-when', text: r.enabled ? `${describeSchedule(r)} · next ${fmtWhen(r.nextAt)}` : `${describeSchedule(r)} · off` })
          ),
          toggle(
            r.enabled,
            async (enabled) => {
              await saveReminders(
                reminders.map((x) => (x.id === r.id ? { ...x, enabled, nextAt: enabled && x.repeat !== 'once' ? 0 : x.nextAt } : x)),
                enabled ? 'Reminder on' : 'Reminder off'
              )
              drawList()
            },
            `Turn ${r.text} on or off`
          ),
          h('button', {
            class: 'icon-btn',
            'aria-label': `Delete ${r.text}`,
            text: '🗑',
            on: {
              click: async () => {
                await saveReminders(
                  reminders.filter((x) => x.id !== r.id),
                  'Reminder deleted'
                )
                drawList()
              }
            }
          })
        )
      )
    }
  }
  drawList()

  // Add form
  const text = h('input', { class: 'input', placeholder: 'e.g. Drink water, Call mom back, Submit the report', maxlength: '120' })
  let kind: Reminder['repeat'] = 'interval'
  const soon = new Date(Date.now() + 60 * 60_000)
  soon.setMinutes(0, 0, 0)
  const pad = (n: number): string => String(n).padStart(2, '0')
  const at = h('input', {
    class: 'input',
    type: 'datetime-local',
    value: `${soon.getFullYear()}-${pad(soon.getMonth() + 1)}-${pad(soon.getDate())}T${pad(soon.getHours())}:00`
  })
  const every = h('input', { class: 'input small', type: 'number', min: '5', max: '1440', value: '60' })
  const daily = h('input', { class: 'input', type: 'time', value: '09:00' })
  const whenBox = h('div', { class: 'add-row', style: 'margin-top:10px' })
  const drawWhen = (): void => {
    whenBox.replaceChildren(
      ...(kind === 'once'
        ? [h('span', { class: 'row-hint', text: 'At' }), at]
        : kind === 'interval'
          ? [h('span', { class: 'row-hint', text: 'Every' }), every, h('span', { class: 'row-hint', text: 'minutes' })]
          : [h('span', { class: 'row-hint', text: 'Every day at' }), daily])
    )
  }
  drawWhen()
  const add = async (): Promise<void> => {
    const t = text.value.trim()
    if (!t) {
      text.focus()
      return
    }
    const r: Reminder = { id: crypto.randomUUID(), text: t, repeat: kind, enabled: true, nextAt: 0 }
    if (kind === 'once') {
      const when = new Date(at.value).getTime()
      if (!Number.isFinite(when)) return
      r.at = when
    } else if (kind === 'interval') r.everyMinutes = Number(every.value) || 60
    else r.time = daily.value || '09:00'
    await saveReminders([...reminders, r], 'Reminder added')
    text.value = ''
    drawList()
  }
  text.addEventListener('keydown', (e) => e.key === 'Enter' && void add())

  const presets = h(
    'div',
    { class: 'chips' },
    ...PRESETS.map((p) =>
      h('button', {
        class: 'chip preset',
        text: `${p.emoji} ${p.text} · ${p.every < 60 ? `${p.every} min` : p.every === 60 ? 'hourly' : `${p.every / 60} h`}`,
        on: {
          click: async () => {
            await saveReminders(
              [...reminders, { id: crypto.randomUUID(), text: p.text, repeat: 'interval', everyMinutes: p.every, enabled: true, nextAt: 0 }],
              'Reminder added'
            )
            drawList()
          }
        }
      })
    )
  )

  return h(
    'div',
    {},
    h('h1', { text: 'Reminders' }),
    h('p', { class: 'lead', text: 'Your pet delivers them in character. Tap Done or Snooze right in its bubble.' }),
    card('Your reminders', null, list),
    card(
      'Add a reminder',
      null,
      h(
        'div',
        { class: 'add-row', style: 'margin-top:0' },
        text,
        segmented<Reminder['repeat']>(
          [
            ['once', 'Once'],
            ['interval', 'Repeat'],
            ['daily', 'Daily']
          ],
          kind,
          (k) => {
            kind = k
            drawWhen()
          }
        )
      ),
      whenBox,
      h('div', { class: 'add-row' }, h('button', { class: 'btn primary', text: 'Add reminder', on: { click: () => void add() } })),
      h('div', { class: 'row-label', text: 'Quick add', style: 'margin:18px 0 10px' }),
      presets
    )
  )
}

// ---------- Apps & sites ----------

let config: ActivityConfig

async function saveConfig(message = 'Saved'): Promise<void> {
  await api.saveActivityConfig(config)
  toast(message)
}

function rulesCard(kind: 'apps' | 'sites'): HTMLElement {
  const isApps = kind === 'apps'
  const list = h('div', { class: 'rules' })
  const search = h('input', { class: 'input', placeholder: isApps ? 'Search apps…' : 'Search websites…', style: 'width:100%' })
  const draw = (): void => {
    const q = search.value.trim().toLowerCase()
    const rules = config[kind] as (AppRule | SiteRule)[]
    list.replaceChildren(
      ...rules
        .map((r, i) => ({ r, i }))
        .filter(({ r }) => !q || r.name.toLowerCase().includes(q) || r.match.some((m) => m.toLowerCase().includes(q)))
        .map(({ r, i }) => {
          const cat = h('div', { class: 'cat', role: 'radiogroup', 'aria-label': `${r.name} category` })
          const cats: [Category, string][] = [
            ['productive', 'Productive'],
            ['neutral', 'Neutral'],
            ['distracting', 'Distracting']
          ]
          for (const [c, label] of cats) {
            cat.append(
              h('button', {
                class: r.category === c ? 'on' : '',
                'data-cat': c,
                role: 'radio',
                'aria-checked': String(r.category === c),
                text: label,
                on: {
                  click: () => {
                    rules[i] = { ...r, category: c }
                    void saveConfig(`${r.name}: ${label.toLowerCase()}`)
                    draw()
                  }
                }
              })
            )
          }
          return h(
            'div',
            { class: 'rule' },
            h('div', {}, h('div', { class: 'rule-name', text: r.name }), h('div', { class: 'rule-match', text: `matches: ${r.match.join(', ')}`, title: r.match.join(', ') })),
            cat,
            h('button', {
              class: 'icon-btn',
              'aria-label': `Remove ${r.name}`,
              text: '✕',
              on: {
                click: () => {
                  rules.splice(i, 1)
                  void saveConfig(`${r.name} removed`)
                  draw()
                }
              }
            })
          )
        })
    )
  }
  search.addEventListener('input', draw)
  draw()

  const name = h('input', { class: 'input', placeholder: isApps ? 'Name, e.g. Figma' : 'Name, e.g. Hacker News' })
  const match = h('input', { class: 'input', placeholder: isApps ? 'Matches, e.g. figma' : 'Matches, e.g. news.ycombinator, hacker news' })
  let category: Category = 'distracting'
  const add = (): void => {
    const n = name.value.trim()
    const m = match.value
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    if (!n) return name.focus()
    const rule = { name: n, match: m.length ? m : [n.toLowerCase()], category }
    ;(config[kind] as (AppRule | SiteRule)[]).unshift(rule)
    name.value = ''
    match.value = ''
    search.value = ''
    void saveConfig(`${n} added`)
    draw()
  }
  return card(
    isApps ? 'Apps' : 'Websites',
    isApps
      ? 'Matched against the app name or its program file. Anything not listed counts as neutral.'
      : 'Matched against the tab title or address. Unknown sites are saved only as "Other websites".',
    h('div', { style: 'margin-bottom:10px' }, search),
    list,
    h(
      'div',
      { class: 'add-row' },
      name,
      match,
      (() => {
        const select = h('select', { class: 'input', 'aria-label': 'Category' })
        for (const [c, label] of [
          ['distracting', 'Distracting'],
          ['productive', 'Productive'],
          ['neutral', 'Neutral']
        ] as const)
          select.append(h('option', { value: c, text: label }))
        select.addEventListener('change', () => (category = select.value as Category))
        return select
      })(),
      h('button', { class: 'btn', text: 'Add', on: { click: add } })
    )
  )
}

function appsPage(): HTMLElement {
  return h(
    'div',
    {},
    h('h1', { text: 'Apps & sites' }),
    h('p', { class: 'lead', text: 'Decide what counts as work and what counts as slacking. Changes apply right away.' }),
    rulesCard('apps'),
    rulesCard('sites')
  )
}

function privacyPage(): HTMLElement {
  return h(
    'div',
    {},
    h('h1', { text: 'Privacy' }),
    h('p', { class: 'lead', text: 'Anything matching these is never recorded, not even its name.' }),
    card(
      'Never watch these apps',
      'Password managers and messaging apps are on this list by default.',
      chipEditor(config.privacy.blockedApps, 'App name, e.g. Signal', (list) => {
        config.privacy.blockedApps = list
        void saveConfig()
      })
    ),
    card(
      'Never record windows with these words',
      'Checked against the window title (whole words), e.g. bank, incognito, password.',
      chipEditor(config.privacy.blockedKeywords, 'Word, e.g. salary', (list) => {
        config.privacy.blockedKeywords = list
        void saveConfig()
      })
    )
  )
}

// ---------- AI ----------

const CLAUDE_MODELS: [string, string][] = [
  ['claude-opus-5-5', 'Claude Opus 5.5 (wittiest)'],
  ['claude-sonnet-5-5', 'Claude Sonnet 5.5 (faster)'],
  ['claude-haiku-5-5', 'Claude Haiku 5.5 (cheapest)']
]

function aiPage(): HTMLElement {
  const ollamaBox = h('div', {})
  const drawOllama = async (refresh = false): Promise<void> => {
    if (refresh) ollamaBox.replaceChildren(h('span', { class: 'pill', text: 'Checking…' }))
    const info: OllamaInfo = await api.getOllamaStatus()
    const select = h('select', { class: 'input', 'aria-label': 'Ollama model' })
    const names = info.models.length ? info.models : [view.ai.ollamaModel]
    for (const n of names) select.append(h('option', { value: n, text: n, selected: n === view.ai.ollamaModel || n === `${view.ai.ollamaModel}:latest` }))
    select.addEventListener('change', () => void patch({ ai: { ollamaModel: select.value } }, 'Model saved'))
    ollamaBox.replaceChildren(
      row(
        'Status',
        info.running ? `${info.models.length} model${info.models.length === 1 ? '' : 's'} installed` : 'Not running. The pet uses its pre-written lines meanwhile.',
        h('span', { class: info.running ? 'pill good' : 'pill bad', text: info.running ? 'Running' : 'Not found' }),
        h('button', { class: 'btn', text: 'Refresh', on: { click: () => void drawOllama(true) } })
      ),
      row('Model', 'Small 3–4B models are quick on a laptop CPU.', info.running && info.models.length ? select : h('span', { class: 'row-hint', text: 'None yet' })),
      !info.running || !info.models.length
        ? h(
            'div',
            { class: 'note' },
            h('span', { text: '💡' }),
            h(
              'div',
              {},
              'Install Ollama from ollama.com, then run ',
              h('code', { text: 'ollama pull llama3.2:3b' }),
              ' (or ',
              h('code', { text: 'qwen2.5:3b' }),
              ', ',
              h('code', { text: 'gemma3:4b' }),
              ' for better Hinglish).'
            )
          )
        : ''
    )
  }
  void drawOllama()

  const keyBox = h('div', {})
  const drawKey = (): void => {
    const input = h('input', { class: 'input', type: 'password', placeholder: 'sk-ant-…', autocomplete: 'off', style: 'width:260px' })
    const save = async (): Promise<void> => {
      if (!input.value.trim()) return
      const ok = await api.setClaudeKey(input.value)
      input.value = ''
      view = await api.getSettings()
      toast(ok ? 'Key saved and encrypted' : "Couldn't encrypt the key on this computer")
      drawKey()
    }
    input.addEventListener('keydown', (e) => e.key === 'Enter' && void save())
    const model = h('select', { class: 'input', 'aria-label': 'Claude model' })
    for (const [id, label] of CLAUDE_MODELS) model.append(h('option', { value: id, text: label, selected: id === view.ai.claudeModel }))
    model.addEventListener('change', () => void patch({ ai: { claudeModel: model.value } }, 'Model saved'))
    keyBox.replaceChildren(
      view.claudeKeySaved
        ? row(
            'API key',
            'Saved and encrypted on this device. It is never shown again.',
            h('span', { class: 'pill good', text: 'Saved' }),
            h('button', {
              class: 'btn danger',
              text: 'Remove',
              on: {
                click: async () => {
                  await api.setClaudeKey('')
                  view = await api.getSettings()
                  toast('Key removed')
                  render()
                }
              }
            })
          )
        : row('API key', 'Your own Anthropic API key. Billed to you, a fraction of a cent per roast.', input, h('button', { class: 'btn', text: 'Save', on: { click: () => void save() } })),
      row('Model', null, model)
    )
  }
  drawKey()

  const tryOut = h('div', {})
  const tryBtn = h('button', {
    class: 'btn primary',
    text: 'Make the pet say one',
    on: {
      click: async () => {
        tryBtn.disabled = true
        tryBtn.textContent = 'Thinking…'
        const r = await api.testAi()
        tryBtn.disabled = false
        tryBtn.textContent = 'Make the pet say one'
        tryOut.replaceChildren(
          h('div', { class: 'try-result' }, r.text, h('small', { text: r.source === 'ai' ? 'Written by AI just now' : 'A pre-written line (AI is off or not available)' }))
        )
      }
    }
  })

  return h(
    'div',
    {},
    h('h1', { text: 'AI roasts' }),
    h('p', { class: 'lead', text: 'Fresh lines written for your exact situation. If AI is unavailable, the pet quietly uses its 176 pre-written lines.' }),
    card(
      'Where lines come from',
      null,
      choices<'off' | 'ollama' | 'claude'>(
        [
          { value: 'off', emoji: '📚', title: 'Pre-written only', desc: 'No AI. Fast and fully offline.' },
          { value: 'ollama', emoji: '💻', title: 'Local AI (Ollama)', desc: 'Runs on this computer. Nothing leaves it.' },
          { value: 'claude', emoji: '☁️', title: 'Claude (cloud)', desc: 'Wittiest. Sends a short summary to Anthropic.' }
        ],
        view.ai.provider,
        (provider) => {
          if (provider !== 'claude') {
            void patch({ ai: { provider } })
            return
          }
          if (!view.claudeKeySaved) {
            toast('Add your API key below first')
            return false
          }
          void (async () => {
            const yes = await confirmModal(
              'Use Claude for roasts?',
              'For each roast, a short summary like "YouTube 47 min, VS Code 12 min, 1:10 AM" and the personality are sent to Anthropic. Window titles, URLs and anything private are never sent.',
              'Use Claude'
            )
            if (yes) await patch({ ai: { provider: 'claude' } }, 'Cloud roasts on')
            render()
          })()
          return false
        }
      )
    ),
    card('Local AI (Ollama)', null, ollamaBox),
    card('Claude (cloud)', 'Optional. Off unless you choose it above.', keyBox),
    card('Try it', 'Uses your current personality, language and intensity.', tryBtn, tryOut)
  )
}

// ---------- What the pet knows ----------

function dataPage(): HTMLElement {
  const root = h('div', {}, h('h1', { text: 'What the pet knows' }), h('p', { class: 'lead', text: 'Everything it stores is on this computer. Here it is, all of it.' }))
  void (async () => {
    const d: DataOverview = await api.getDataOverview()
    const max = Math.max(1, ...d.days.map((x) => x.totalSeconds))
    const dayName = (day: string): string => new Date(`${day}T12:00:00`).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })
    root.append(
      card(
        'Time per day',
        `${d.days.length} day${d.days.length === 1 ? '' : 's'} stored. Older than 30 days is deleted automatically.`,
        d.days.length
          ? h(
              'div',
              { class: 'bars' },
              ...d.days.slice(0, 14).map((x) =>
                h(
                  'div',
                  { class: 'bar-row' },
                  h('span', { text: dayName(x.day) }),
                  h('div', { class: 'bar' }, h('i', { style: `width:${(x.totalSeconds / max) * 100}%` })),
                  h('span', { class: 't', text: fmtDuration(x.totalSeconds) })
                )
              )
            )
          : h('div', { class: 'empty', text: 'Nothing stored yet.' })
      ),
      card(
        'Today, exactly as stored',
        'Only these four things per row: the day, an app or site name, its category and the seconds.',
        d.today.entries.length
          ? h(
              'div',
              {},
              ...d.today.entries.map((e) =>
                h(
                  'div',
                  { class: 'entry' },
                  h('span', { class: `dot ${e.category}` }),
                  h('span', { text: `${e.name}${e.kind === 'site' ? ' (site)' : ''}` }),
                  h('span', { class: 'row-hint', text: `${e.category} · ${fmtDuration(e.seconds)}` })
                )
              )
            )
          : h('div', { class: 'empty', text: 'Nothing yet today.' })
      ),
      card(
        'Never stored',
        null,
        h(
          'ul',
          { class: 'never' },
          ...['Window titles', 'Web addresses (URLs)', 'What you type', 'Screenshots', 'Files or messages', 'Private windows & banking'].map((t) => h('li', { text: t }))
        )
      ),
      card(
        'What an AI sees',
        d.aiProvider === 'claude'
          ? 'Cloud roasts are on: this kind of summary is sent to Anthropic for each roast.'
          : d.aiProvider === 'ollama'
            ? 'Local AI: this stays on your computer.'
            : 'AI is off: nothing is sent anywhere.',
        h('pre', { text: d.aiPreview })
      ),
      card(
        'Files',
        'Settings, reminders, progress and today\'s pet lines are in state.json, app rules in activity-config.json, times in activity.db.',
        h('pre', { text: d.folder }),
        h(
          'div',
          { class: 'add-row' },
          h('button', { class: 'btn', text: 'Open data folder', on: { click: () => api.showFolder('data') } }),
          h('button', { class: 'btn ghost', text: 'Open log folder', on: { click: () => api.showFolder('logs') } })
        )
      ),
      h(
        'section',
        { class: 'card danger-zone' },
        h(
          'div',
          { class: 'row', style: 'padding:0' },
          h('div', {}, h('h2', { text: 'Delete all activity data' }), h('p', { class: 'card-desc', text: 'Erases every stored app and site time and today\'s pet lines. Settings, reminders and progress stay.' })),
          h('button', {
            class: 'btn danger',
            text: 'Delete all',
            on: {
              click: async () => {
                const yes = await confirmModal('Delete all activity data?', 'Every stored app and site time will be erased. This cannot be undone.', 'Delete all', true)
                if (!yes) return
                await api.deleteAllData()
                toast('All activity data deleted')
                render()
              }
            }
          })
        )
      )
    )
  })()
  return root
}

// ---------- Progress ----------

function progressPage(): HTMLElement {
  const root = h('div', {}, h('h1', { text: 'Progress' }), h('p', { class: 'lead', text: 'Productive time earns XP. Level up and your pet evolves.' }))
  void (async () => {
    let p: ProgressView = await api.getProgress()
    const span = Math.max(1, p.nextLevelXp - p.levelStartXp)
    const pct = Math.min(100, ((p.xp - p.levelStartXp) / span) * 100)
    const streakPct = Math.min(100, (p.streak.productiveMinutesToday / p.streak.goalMinutes) * 100)

    const accessories = h('div', { class: 'gear' })
    const drawGear = (): void =>
      accessories.replaceChildren(
        ...p.accessories.map((a) =>
          h(
            'div',
            { class: `gear-item${a.unlocked ? '' : ' locked'}` },
            h('span', { class: 'gear-emoji', text: a.unlocked ? a.emoji : '🔒' }),
            h('div', {}, h('div', { class: 'row-label', text: a.label }), h('div', { class: 'row-hint', text: a.unlocked ? 'Unlocked' : `Level ${a.level}` })),
            a.unlocked
              ? toggle(
                  a.worn,
                  async (worn) => {
                    p = await api.setAccessoryWorn(a.id, worn)
                    toast(worn ? `${a.label} on` : `${a.label} off`)
                  },
                  `Wear ${a.label}`
                )
              : ''
          )
        )
      )
    drawGear()

    const unlocked = p.achievements.filter((a) => a.unlockedAt).length
    root.append(
      h(
        'section',
        { class: 'card level-card' },
        h(
          'div',
          { class: 'level-head' },
          h('div', { class: 'level-badge', text: String(p.level) }),
          h(
            'div',
            { style: 'flex:1' },
            h('div', { class: 'level-stage', text: p.stage }),
            h('div', { class: 'row-hint', text: `${p.xp - p.levelStartXp} / ${span} XP to level ${p.level + 1}` }),
            h('div', { class: 'xp-bar' }, h('i', { style: `width:${pct}%` }))
          )
        ),
        h('div', { class: 'row-hint', style: 'margin-top:12px', text: '1 XP per productive minute · 25 XP per achievement · 20 XP per streak day' })
      ),
      card('Evolution', 'Accessories unlock as you level up. Take any of them off if you like.', accessories),
      card(
        'Streak',
        `A day counts once you have ${p.streak.goalMinutes} productive minutes. Miss a day and your pet will be sad.`,
        h(
          'div',
          { class: 'streak' },
          h('div', { class: 'streak-num' }, h('span', { text: '🔥' }), String(p.streak.count)),
          h(
            'div',
            { style: 'flex:1' },
            h('div', { class: 'row-label', text: p.streak.count === 1 ? '1 day' : `${p.streak.count} days` }),
            h('div', { class: 'row-hint', text: `Best: ${p.streak.best} · Today: ${p.streak.productiveMinutesToday} / ${p.streak.goalMinutes} min` }),
            h('div', { class: 'xp-bar streak-bar' }, h('i', { style: `width:${streakPct}%` }))
          )
        )
      ),
      card(
        'Achievements',
        `${unlocked} of ${p.achievements.length} unlocked.`,
        h(
          'div',
          { class: 'badges' },
          ...p.achievements.map((a) => {
            const hidden = a.secret && !a.unlockedAt
            return h(
              'div',
              { class: `badge${a.unlockedAt ? ' got' : ''}`, title: a.unlockedAt ? `Unlocked ${new Date(a.unlockedAt).toLocaleDateString()}` : '' },
              h('span', { class: 'badge-emoji', text: hidden ? '❓' : a.emoji }),
              h('div', { class: 'badge-title', text: hidden ? 'Secret' : a.title }),
              h('div', { class: 'badge-desc', text: hidden ? 'Keep playing to find out.' : a.desc })
            )
          })
        )
      ),
      card(
        'Daily Roast Report',
        'A shareable card with your stats, a productivity score, a title and the best roast of the day.',
        row(
          'Show it every day at',
          'The pet presents it if you are around.',
          (() => {
            const t = h('input', { class: 'input', type: 'time', value: view.reportTime, disabled: !view.reportEnabled })
            t.addEventListener('change', () => void patch({ reportTime: t.value }))
            return h(
              'div',
              { class: 'row-control' },
              t,
              toggle(
                view.reportEnabled,
                (reportEnabled) => {
                  t.disabled = !reportEnabled
                  void patch({ reportEnabled })
                },
                'Daily report'
              )
            )
          })()
        ),
        h('div', { class: 'add-row' }, h('button', { class: 'btn primary', text: "See today's report", on: { click: () => api.openReport() } }))
      )
    )
  })()
  return root
}

// ---------- Navigation ----------

const PAGES: { id: string; icon: string; label: string; render: () => HTMLElement }[] = [
  { id: 'general', icon: '🏠', label: 'General', render: generalPage },
  { id: 'personality', icon: '🎭', label: 'Personality', render: personalityPage },
  { id: 'look', icon: '🫧', label: 'Look', render: lookPage },
  { id: 'progress', icon: '🏆', label: 'Progress', render: progressPage },
  { id: 'reminders', icon: '⏰', label: 'Reminders', render: remindersPage },
  { id: 'apps', icon: '📊', label: 'Apps & sites', render: appsPage },
  { id: 'privacy', icon: '🔒', label: 'Privacy', render: privacyPage },
  { id: 'ai', icon: '🤖', label: 'AI roasts', render: aiPage },
  { id: 'data', icon: '👀', label: 'What the pet knows', render: dataPage }
]

let current = PAGES[0].id

function render(): void {
  const page = PAGES.find((p) => p.id === current) ?? PAGES[0]
  const nav = document.getElementById('nav')!
  nav.replaceChildren(
    ...PAGES.map((p) =>
      h(
        'button',
        {
          class: `nav-item${p.id === page.id ? ' active' : ''}`,
          'aria-current': p.id === page.id ? 'page' : undefined,
          on: {
            click: () => {
              current = p.id
              render()
            }
          }
        },
        h('span', { class: 'icon', text: p.icon }),
        p.label
      )
    )
  )
  const main = document.getElementById('page')!
  main.replaceChildren(h('div', { class: 'page-inner' }, page.render()))
  main.scrollTop = 0
}

async function init(): Promise<void> {
  ;[view, config, reminders] = await Promise.all([api.getSettings(), api.getActivityConfig(), api.getReminders()])
  document.getElementById('version')!.textContent = `Version ${view.version} · all data stays on this device`
  render()
}

void init()
