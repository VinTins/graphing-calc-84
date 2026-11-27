import { arrows, keyRows, type Key } from './keys'

export const REPEAT_DELAY = 400
export const REPEAT_INTERVAL = 80

const arrowsById: Readonly<Record<string, string>> = {
  up: 'Up', down: 'Down', left: 'Left', right: 'Right',
}
const keyboard: Readonly<Record<string, string>> = {
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
  Enter: 'enter', Delete: 'delete', Escape: 'clear',
  '+': 'add', '-': 'subtract', '*': 'multiply', '/': 'divide', '^': 'power',
  '(': 'open', ')': 'close', '.': 'decimal', ',': 'comma',
}

export function createKeypad(container: HTMLElement, press: (id: string) => void): void {
  const buttons = new Map<string, HTMLButtonElement>()
  let held: { button: HTMLButtonElement; pointer: number } | undefined
  let delay: number | undefined
  let repeat: number | undefined

  function stop() {
    clearTimeout(delay)
    clearInterval(repeat)
    held?.button.classList.remove('pressed')
    held = undefined
  }

  function buttonFor(spec: Key): HTMLButtonElement {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'key' + (spec.group ? ' key-' + spec.group : '')
    button.dataset.key = spec.id
    button.setAttribute('aria-label', [
      arrowsById[spec.id] ?? spec.label,
      spec.second ? '2nd ' + spec.second : '',
      spec.alpha ? 'Alpha ' + spec.alpha : '',
    ].filter(Boolean).join(', '))
    buttons.set(spec.id, button)

    if (spec.group !== 'arrow') {
      const legends = document.createElement('span')
      legends.className = 'legends'
      legends.setAttribute('aria-hidden', 'true')
      const second = document.createElement('span')
      second.className = 'legend-second'
      second.textContent = spec.second ?? ''
      const alpha = document.createElement('span')
      alpha.className = 'legend-alpha'
      alpha.textContent = spec.alpha ?? ''
      legends.append(second, alpha)
      button.append(legends)
    }
    const cap = document.createElement('span')
    cap.className = 'cap'
    cap.textContent = spec.label
    button.append(cap)

    button.addEventListener('pointerdown', event => {
      if (event.button !== 0 || held) return
      event.preventDefault()
      button.setPointerCapture(event.pointerId)
      held = { button, pointer: event.pointerId }
      button.classList.add('pressed')
      try { navigator.vibrate?.(10) } catch { /* Vibration is optional. */ }
      press(spec.id)
      if (spec.group === 'arrow') {
        delay = window.setTimeout(() => {
          press(spec.id)
          repeat = window.setInterval(() => press(spec.id), REPEAT_INTERVAL)
        }, REPEAT_DELAY)
      }
    })
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      button.addEventListener(type, event => {
        if ((event as PointerEvent).pointerId === held?.pointer) stop()
      })
    }
    button.addEventListener('click', event => {
      if (event.detail === 0) press(spec.id)
    })
    return button
  }

  for (const [row, specs] of keyRows.entries()) {
    for (const [col, spec] of specs.entries()) {
      const button = buttonFor(spec)
      button.style.gridRow = String(row + 1)
      button.style.gridColumn = String(col + 1)
      container.append(button)
    }
  }
  const pad = document.createElement('div')
  pad.className = 'dpad'
  for (const arrow of arrows) pad.append(buttonFor(arrow))
  container.append(pad)

  container.addEventListener('contextmenu', event => event.preventDefault())
  window.addEventListener('blur', stop)
  window.addEventListener('pagehide', stop)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop()
  })
  document.addEventListener('keydown', event => {
    if (event.target instanceof HTMLInputElement || event.ctrlKey || event.metaKey || event.altKey) return
    if ((event.key === 'Enter' || event.key === ' ') && event.target instanceof HTMLButtonElement) return
    const id = keyboard[event.key] ?? (/^\d$/u.test(event.key) ? event.key : '')
    if (!id) return
    event.preventDefault()
    if (event.repeat && !arrowsById[id]) return
    buttons.get(id)?.classList.add('pressed')
    press(id)
  })
  document.addEventListener('keyup', event => {
    const id = keyboard[event.key] ?? event.key
    buttons.get(id)?.classList.remove('pressed')
  })
}
