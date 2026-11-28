import { arrows, keyRows, type Key } from './keys'
import type { Modifier } from './calculator'

export const REPEAT_DELAY = 400
export const REPEAT_INTERVAL = 80
export const SECOND_HOLD_DELAY = 500

const arrowsById: Readonly<Record<string, string>> = {
  up: 'Up arrow', down: 'Down arrow', left: 'Left arrow', right: 'Right arrow',
}
const spoken:Readonly<Record<string,string>>={
  '2nd':'Second function','ALPHA':'Alpha','A-LOCK':'Alpha lock','Y=':'Y equals','X,T,θ,n':'Graph variable X, T, theta, or n',
  'STO→':'Store','RCL':'Recall','PRGM':'Program','VARS':'Variables','DISTR':'Distribution','TBLSET':'Table setup',
  'DEL':'Delete','INS':'Insert','SIN':'Sine','COS':'Cosine','TAN':'Tangent','SIN⁻¹':'Inverse sine',
  'COS⁻¹':'Inverse cosine','TAN⁻¹':'Inverse tangent','x⁻¹':'Reciprocal','x²':'Square','√':'Square root','^':'Power',
  '10^x':'Ten to a power','e^x':'E to a power','EE':'Scientific exponent','π':'Pi','θ':'Theta',
  '÷':'Divide','×':'Multiply','−':'Subtract','(−)':'Negative sign','+':'Plus','(':'Open parenthesis',')':'Close parenthesis',
  '[':'Open bracket',']':'Close bracket','{':'Open brace','}':'Close brace','.':'Decimal point',',':'Comma',
  '"':'Quotation mark',':':'Colon','?':'Question mark','MEM':'Memory','ANS':'Answer','ENTRY':'Previous entry',
}
const speak=(label:string)=>spoken[label]??label

export function keyAccessibleName(spec:Key):string {
  return [arrowsById[spec.id]??speak(spec.label),spec.second?'Second '+speak(spec.second):'',
    spec.alpha?'Alpha '+speak(spec.alpha):''].filter(Boolean).join(', ')
}
const keyboard: Readonly<Record<string, string>> = {
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
  Enter: 'enter', Delete: 'delete', Escape: 'clear',
  '+': 'add', '-': 'subtract', '*': 'multiply', '/': 'divide', '^': 'power',
  '(': 'open', ')': 'close', '.': 'decimal', ',': 'comma',
}

export function createKeypad(container: HTMLElement, press: (id: string, holdForSecond?: boolean) => void,
  longPressEnabled: () => boolean): (modifier:Modifier)=>void {
  const buttons = new Map<string, HTMLButtonElement>()
  let held: { button: HTMLButtonElement; pointer: number; pendingTap: boolean } | undefined
  let delay: number | undefined
  let repeat: number | undefined

  const vibrate = () => {
    try { navigator.vibrate?.(10) } catch { /* Vibration is optional. */ }
  }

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
    button.setAttribute('aria-label',keyAccessibleName(spec))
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
    cap.setAttribute('aria-hidden','true')
    cap.textContent = spec.label
    button.append(cap)

    button.addEventListener('pointerdown', event => {
      if (event.button !== 0 || held) return
      event.preventDefault()
      button.setPointerCapture(event.pointerId)
      const pendingTap = !!spec.second && longPressEnabled()
      const gesture = { button, pointer: event.pointerId, pendingTap }
      held = gesture
      button.classList.add('pressed')
      vibrate()
      if (pendingTap) {
        delay = window.setTimeout(() => {
          gesture.pendingTap = false
          vibrate()
          press(spec.id, true)
        }, SECOND_HOLD_DELAY)
      } else press(spec.id)
      if (spec.group === 'arrow') {
        delay = window.setTimeout(() => {
          press(spec.id)
          repeat = window.setInterval(() => press(spec.id), REPEAT_INTERVAL)
        }, REPEAT_DELAY)
      }
    })
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      button.addEventListener(type, event => {
        if ((event as PointerEvent).pointerId !== held?.pointer) return
        const tap = type === 'pointerup' && held.pendingTap
        stop()
        if (tap) press(spec.id)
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
      button.style.setProperty('--key-row',String(row+1))
      button.style.setProperty('--key-column',String(col+1))
      button.style.setProperty('--landscape-row',String(row%5+1))
      button.style.setProperty('--landscape-column',String(col+(row<5?1:7)))
      container.append(button)
    }
    if(row===1) {
      const pad=document.createElement('div')
      pad.className='dpad'
      pad.setAttribute('role','group')
      pad.setAttribute('aria-label','Direction pad')
      for(const arrow of arrows)pad.append(buttonFor(arrow))
      container.append(pad)
    }
  }

  container.addEventListener('contextmenu', event => event.preventDefault())
  window.addEventListener('blur', stop)
  window.addEventListener('pagehide', stop)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop()
  })
  document.addEventListener('keydown', event => {
    if (event.target instanceof HTMLElement&&event.target.closest('input, select, textarea, dialog[open]') ||
        event.ctrlKey || event.metaKey || event.altKey) return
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
  return modifier=>{
    buttons.get('second')?.setAttribute('aria-pressed',String(modifier==='second'))
    buttons.get('alpha')?.setAttribute('aria-pressed',String(modifier==='alpha'||modifier==='lock'))
  }
}
