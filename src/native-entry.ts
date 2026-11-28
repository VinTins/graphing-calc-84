import type { Calculator } from './calculator'

// A zero-width character lets phone keyboards issue Backspace even before any native text was typed.
const anchor = '\u200b'
const editingKeys = new Map([
  ['ArrowUp', 'up'], ['ArrowDown', 'down'], ['ArrowLeft', 'left'], ['ArrowRight', 'right'],
  ['Enter', 'enter'], ['Escape', 'clear'], ['Delete', 'delete'],
])

export function bindNativeEntry(field: HTMLInputElement, calculator: Calculator): () => void {
  let home = calculator.store.state.home
  let start = home.cursor
  let length = 0
  let updating = false
  const viewport = window.visualViewport

  function updateViewport() {
    const style = document.documentElement.style
    const focused=document.activeElement
    const engineering=focused instanceof HTMLInputElement&&focused.closest('.engineering-panel')
    const keyboard = (focused === field||engineering) && viewport?.scale === 1 &&
      viewport.height < document.documentElement.clientHeight - 1
    if (keyboard) {
      style.setProperty('--keyboard-viewport-height', Math.floor(viewport.height) + 'px')
      style.setProperty('--keyboard-viewport-offset', Math.floor(viewport.offsetTop) + 'px')
    } else {
      style.removeProperty('--keyboard-viewport-height')
      style.removeProperty('--keyboard-viewport-offset')
    }
  }

  function commit() {
    home = calculator.store.state.home
    start = home.cursor
    length = 0
    field.value = anchor
    field.setSelectionRange(1, 1)
  }

  function edit() {
    const anchored = field.value.startsWith(anchor)
    const source = anchored ? field.value.slice(1) : field.value
    const offset = Math.max(0, (field.selectionEnd ?? field.value.length) - Number(anchored))
    if (!anchored) {
      field.value = anchor + source
      field.setSelectionRange(offset + 1, offset + 1)
    }
    updating = true
    try {
      length = calculator.replaceTypedInput(start, length, source, offset)
      home = calculator.store.state.home
    } finally {
      updating = false
    }
  }

  function press(id: string) {
    commit()
    calculator.press(id)
  }

  function backspace() {
    commit()
    calculator.backspaceTypedInput()
  }

  field.addEventListener('focus', () => { commit(); updateViewport() })
  field.addEventListener('blur', () => { commit(); updateViewport() })
  field.addEventListener('keydown', event => {
    if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return
    const id = editingKeys.get(event.key)
    if (id) {
      event.preventDefault()
      press(id)
    } else if (event.key === 'Backspace' && field.value === anchor) {
      event.preventDefault()
      backspace()
    }
  })
  field.addEventListener('beforeinput', event => {
    if (event.isComposing) return
    if (event.inputType === 'insertLineBreak' || event.inputType === 'insertParagraph') {
      event.preventDefault()
      press('enter')
    } else if (event.inputType === 'deleteContentBackward' && field.value === anchor && event.cancelable) {
      event.preventDefault()
      backspace()
    }
  })
  field.addEventListener('input', event => {
    const input = event as InputEvent
    if (input.isComposing) return
    if (input.inputType === 'deleteContentBackward' && !field.value && length === 0) backspace()
    else edit()
  })
  field.addEventListener('compositionend', edit)
  field.addEventListener('paste', event => {
    if (!event.clipboardData) return
    event.preventDefault()
    const source = event.clipboardData.getData('text/plain').replace(/[\r\n]+/gu, ' ')
    const left = Math.max(1, field.selectionStart ?? field.value.length)
    field.setRangeText(source, left, Math.max(left, field.selectionEnd ?? left), 'end')
    edit()
  })
  calculator.store.subscribe(() => {
    if (!updating && home !== calculator.store.state.home) commit()
  })
  viewport?.addEventListener('resize', updateViewport)
  viewport?.addEventListener('scroll', updateViewport)
  document.addEventListener('focusin',event=>{
    if (event.target instanceof HTMLInputElement&&event.target.closest('.engineering-panel')) updateViewport()
  })
  document.addEventListener('focusout',event=>{
    if (event.target instanceof HTMLInputElement&&event.target.closest('.engineering-panel')) queueMicrotask(updateViewport)
  })
  commit()
  return commit
}
