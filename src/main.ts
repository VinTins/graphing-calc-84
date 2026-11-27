import { Calculator } from './calculator'
import { createCalculatorStore } from './calculator-state'
import { Display } from './display'
import { createKeypad } from './keypad'
import { openPersistence, type Persistence } from './persistence'
import { offerUpdates } from './updates'
import './style.css'

const store = createCalculatorStore()
const canvas = element('canvas', HTMLCanvasElement)
const keypad = element('.keypad', HTMLDivElement)
const readout = element('#readout', HTMLOutputElement)
const notice = element('#notice', HTMLDivElement)
const update = element('#update', HTMLButtonElement)
const fileInput = element('#restore-file', HTMLInputElement)
let noticeTimer: number | undefined
let persistence: Persistence | undefined

const calculator = new Calculator(store, {
  backup() {
    const json = persistence?.backup() ?? JSON.stringify(store.snapshot(), null, 2)
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
    const download = document.createElement('a')
    download.href = url
    download.download = 'graphing-calc-84-backup.json'
    document.body.append(download)
    download.click()
    download.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1_000)
  },
  restore() {
    fileInput.value = ''
    fileInput.click()
  },
  reset() {
    persistence?.allowReset()
    void persistence?.flush()
    showNotice('RAM reset complete.')
  },
}, () => display.refresh(), showNotice)
const display = new Display(canvas, readout, store, () => calculator.modifier)
store.subscribe(() => display.refresh())
display.refresh()

void start()

document.querySelector('.calculator')?.addEventListener('contextmenu', event => event.preventDefault())

async function start() {
  try {
    persistence = await openPersistence(store, { clock: window, storage: navigator.storage, onError: showNotice })
  } catch {
    showNotice('Local storage is unavailable. Use MEM to back up your work.')
  }
  calculator.resumeProgram()

  createKeypad(keypad, id => calculator.press(id))
  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0]
    if (file) void restoreFile(file)
  })
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    await offerUpdates(navigator.serviceWorker, import.meta.env.BASE_URL, update,
      async () => persistence ? persistence.flush() : false,
      () => window.location.reload(),
    ).catch(() => showNotice('Offline setup could not finish. Reload while online.'))
  }
}

async function restoreFile(file: File) {
  try {
    const contents = await file.text()
    if (persistence) persistence.restore(contents)
    else store.restore(JSON.parse(contents) as unknown)
    calculator.clearModifier()
    calculator.resumeProgram()
    const saved = await persistence?.flush()
    if (saved !== false) showNotice('Backup restored.')
  } catch {
    showNotice('Could not restore this backup. The file is invalid or unsupported.')
  }
}

function showNotice(message: string) {
  clearTimeout(noticeTimer)
  notice.textContent = message
  notice.hidden = false
  noticeTimer = window.setTimeout(() => { notice.hidden = true }, 4_000)
}

function element<T extends Element>(selector: string, type: new (...args: never[]) => T): T {
  const item = document.querySelector(selector)
  if (!(item instanceof type)) throw new Error('Missing ' + selector)
  return item
}
