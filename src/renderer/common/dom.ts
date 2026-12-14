// Tiny DOM helper shared by the onboarding and report pages.
// textContent only: user text is never parsed as HTML.

export type Child = Node | string | null | undefined | false
export type Props = Record<string, unknown> & { class?: string; text?: string; on?: Record<string, (e: Event) => void> }

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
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

/** Shows a short message in the page's #toast element. */
export function toast(text: string): void {
  const el = document.getElementById('toast')
  if (!el) return
  el.textContent = text
  el.classList.add('show')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => el.classList.remove('show'), 1800)
}
