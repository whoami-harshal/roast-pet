import type { Personality } from '@shared/types'
import { h } from '../common/dom'

// First launch: a glowing egg hatches, the pet asks for its name and yours, you pick its
// personality, and it explains privacy on one friendly screen. Nothing is tracked before
// the user presses "Let's go!".

const api = window.roastPet
const stage = document.getElementById('stage')!
const steps = document.getElementById('steps')!

const result = { petName: '', userName: '', personality: 'mix' as Personality | 'mix' }
const TOTAL = 5

function show(step: number, screen: HTMLElement): void {
  steps.replaceChildren(...Array.from({ length: TOTAL }, (_, i) => h('i', { class: i === step ? 'on' : i < step ? 'done' : '' })))
  stage.replaceChildren(screen)
  screen.querySelector<HTMLElement>('input, .btn.primary')?.focus()
}

const baby = (small = false): HTMLElement => h('div', { class: `baby${small ? ' small static' : ''}` }, h('i'), h('i'), h('b'))

// ---------- 1. The egg ----------

function eggScreen(): HTMLElement {
  let taps = 0
  const cracks = [
    'M80 18 L74 40 L84 52 L76 70',
    'M40 70 L54 82 L48 98 L62 108 L58 124',
    'M120 78 L108 94 L118 108 L104 122 L110 140'
  ].map((d) => {
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    p.setAttribute('d', d)
    return p
  })
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 160 205')
  svg.append(...cracks)

  const egg = h('button', { class: 'egg', 'aria-label': 'Tap the egg' }, h('div', { class: 'half top' }), h('div', { class: 'half bottom' }), svg)
  const nest = h('div', { class: 'nest' }, h('div', { class: 'glow' }), h('div', { class: 'flash' }), baby(), egg)
  const title = h('h1', { text: 'Something is hatching…' })
  const sub = h('p', { class: 'hint', text: 'Tap the egg' })
  const next = h('div', { class: 'actions' })

  egg.addEventListener('click', () => {
    if (taps >= 3) return
    taps++
    egg.classList.remove('tapped')
    void egg.offsetWidth // restart the shake animation
    egg.classList.add('tapped')
    cracks[taps - 1].classList.add('show')
    if (taps === 1) sub.textContent = 'Again!'
    if (taps === 2) sub.textContent = 'One more…'
    if (taps === 3) setTimeout(hatch, 450)
  })

  function hatch(): void {
    nest.classList.add('hatched')
    for (let i = 0; i < 16; i++) {
      const angle = (i / 16) * Math.PI * 2
      const dist = 110 + Math.random() * 60
      nest.append(
        h('span', {
          class: 'sparkle',
          text: ['✨', '⭐', '💫', '🫧'][i % 4],
          style: `left:50%;top:55%;--dx:${Math.cos(angle) * dist}px;--dy:${Math.sin(angle) * dist}px;animation-delay:${Math.random() * 0.2}s`
        })
      )
    }
    setTimeout(() => {
      title.textContent = "Hi! I'm… wait."
      sub.className = 'sub'
      sub.textContent = "I don't have a name yet. Can you give me one?"
      next.append(h('button', { class: 'btn primary big', text: 'Name me', on: { click: () => show(1, nameScreen()) } }))
      next.querySelector<HTMLElement>('button')?.focus()
    }, 1200)
  }

  return h('div', { class: 'screen' }, nest, title, sub, next)
}

// ---------- 2. Its name ----------

function nameScreen(): HTMLElement {
  const input = h('input', { class: 'input name-input', placeholder: 'Blobby', maxlength: '24', value: result.petName, 'aria-label': 'Pet name' })
  const go = (): void => {
    result.petName = input.value.trim() || 'Blobby'
    show(2, youScreen())
  }
  input.addEventListener('keydown', (e) => e.key === 'Enter' && go())
  const ideas = ['Blobby', 'Mochi', 'Jelly', 'Bean', 'Goober', 'Pudding', 'Chutney']
  return h(
    'div',
    { class: 'screen' },
    baby(true),
    h('h1', { text: "What's my name?" }),
    h('p', { class: 'sub', text: 'Pick something you can yell at me.' }),
    input,
    h(
      'div',
      { class: 'chips' },
      ...ideas.map((n) => h('button', { class: 'chip preset', text: n, on: { click: () => ((input.value = n), input.focus()) } }))
    ),
    h('div', { class: 'actions' }, h('button', { class: 'btn primary big', text: "That's me!", on: { click: go } }))
  )
}

// ---------- 3. Your name ----------

function youScreen(): HTMLElement {
  const input = h('input', { class: 'input name-input', placeholder: 'Your name', maxlength: '24', value: result.userName, 'aria-label': 'Your name' })
  const go = (): void => {
    result.userName = input.value.trim()
    show(3, personalityScreen())
  }
  input.addEventListener('keydown', (e) => e.key === 'Enter' && go())
  return h(
    'div',
    { class: 'screen' },
    baby(true),
    h('h1', { text: `${result.petName}! I love it. And you are?` }),
    h('p', { class: 'sub', text: 'So I know who to roast. It stays on this computer.' }),
    input,
    h(
      'div',
      { class: 'actions' },
      h('button', { class: 'btn ghost big', text: 'Back', on: { click: () => show(1, nameScreen()) } }),
      h('button', { class: 'btn primary big', text: 'Next', on: { click: go } })
    )
  )
}

// ---------- 4. Personality ----------

const PERSONALITIES: { value: Personality | 'mix'; emoji: string; title: string; desc: string }[] = [
  { value: 'mix', emoji: '🎲', title: 'Surprise me', desc: 'A different one every time.' },
  { value: 'savage', emoji: '😈', title: 'Savage', desc: 'Sharp, witty, (almost) no mercy.' },
  { value: 'wholesome', emoji: '🥹', title: 'Wholesome', desc: 'Gentle teasing, lots of love.' },
  { value: 'desi_mom', emoji: '🩴', title: 'Desi Mom', desc: 'Scolds with love. Knows Sharma ji.' },
  { value: 'gym_bro', emoji: '💪', title: 'Gym Bro', desc: 'Everything is gains, bro.' },
  { value: 'professor', emoji: '🎓', title: 'Professor', desc: "Dry, formal, very disappointed." }
]

function personalityScreen(): HTMLElement {
  const grid = h('div', { class: 'choices compact', role: 'radiogroup' })
  const buttons = PERSONALITIES.map((p) => {
    const b = h(
      'button',
      { class: 'choice', role: 'radio' },
      h('span', { class: 'emoji', text: p.emoji }),
      h('span', { class: 'title', text: p.title }),
      h('span', { class: 'desc', text: p.desc })
    )
    b.addEventListener('click', () => {
      result.personality = p.value
      mark()
    })
    grid.append(b)
    return b
  })
  const mark = (): void =>
    buttons.forEach((b, i) => {
      b.classList.toggle('selected', PERSONALITIES[i].value === result.personality)
      b.setAttribute('aria-checked', String(PERSONALITIES[i].value === result.personality))
    })
  mark()
  return h(
    'div',
    { class: 'screen' },
    h('h1', { text: 'Who should I be?' }),
    h('p', { class: 'sub', text: 'You can change this any time in Settings.' }),
    grid,
    h(
      'div',
      { class: 'actions' },
      h('button', { class: 'btn ghost big', text: 'Back', on: { click: () => show(2, youScreen()) } }),
      h('button', { class: 'btn primary big', text: 'Next', on: { click: () => show(4, privacyScreen()) } })
    )
  )
}

// ---------- 5. Privacy ----------

function privacyScreen(): HTMLElement {
  const items: [string, string, string][] = [
    ['👀', 'I notice which app or website you are in, and for how long.', 'That is how I know when to roast you.'],
    ['🙈', 'I never store window titles, web addresses, what you type or screenshots.', 'Just names like "YouTube, 40 min".'],
    ['🔒', 'Banking, passwords, private windows and chats are ignored completely.', 'You can add more in Settings → Privacy.'],
    ['💻', 'Everything stays on this computer.', 'AI roasts run locally. Cloud AI is off unless you turn it on. Update checks only ask GitHub for the newest version.'],
    ['🗑️', 'See everything I know, or delete it all, any time.', 'Settings → What the pet knows.']
  ]
  const go = h('button', {
    class: 'btn primary big',
    text: "Let's go!",
    on: {
      click: () => {
        go.disabled = true
        api.finishOnboarding(result)
      }
    }
  })
  return h(
    'div',
    { class: 'screen' },
    h('h1', { text: 'One promise before we start' }),
    h(
      'div',
      { class: 'promise' },
      ...items.map(([emoji, text, small], i) =>
        h('div', { class: 'item', style: `animation-delay:${0.08 * i}s` }, h('span', { text: emoji }), h('div', {}, text, h('small', { text: small })))
      )
    ),
    h(
      'div',
      { class: 'actions' },
      h('button', { class: 'btn ghost big', text: 'Back', on: { click: () => show(3, personalityScreen()) } }),
      go
    )
  )
}

show(0, eggScreen())
