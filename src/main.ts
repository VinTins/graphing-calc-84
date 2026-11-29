import { Calculator,type Modifier } from './calculator'
import { createCalculatorStore } from './calculator-state'
import { Display } from './display'
import { plotFrame } from './graph-math'
import { bindGraphTouch } from './graph-touch'
import { bindGraphSliders } from './slider-controls'
import { bindEngineeringPanel } from './engineering-panel'
import { createKeypad } from './keypad'
import { bindFormulaApp, bindSessionsApp } from './m16-apps'
import { bindNativeEntry } from './native-entry'
import { openPersistence, type Persistence } from './persistence'
import { bindPngSharing } from './png-share'
import { MAX_PROGRAM_FILE_BYTES,ProgramFileError,readProgramFile } from './program-file'
import { bindPythonApp } from './python-app'
import { bindSurfaceGestures } from './surface-gestures'
import { offerUpdates } from './updates'
import './style.css'

const store = createCalculatorStore()
const canvas = element('canvas', HTMLCanvasElement)
const keypad = element('.keypad', HTMLDivElement)
const readout = element('#readout', HTMLOutputElement)
const nativeEntry = element('.native-entry', HTMLInputElement)
const notice = element('#notice', HTMLDivElement)
const update = element('#update', HTMLButtonElement)
const themeColor = element('meta[name="theme-color"]', HTMLMetaElement)
const fileInput = element('#restore-file', HTMLInputElement)
const programFileInput = element('#program-file', HTMLInputElement)
let noticeTimer: number | undefined
let persistence: Persistence | undefined
let syncKeys:((modifier:Modifier)=>void)|undefined
let paintEngineering:(()=>void)|undefined

const calculator = new Calculator(store, {
  backup() {
    const json = persistence?.backup() ?? JSON.stringify(store.snapshot(), null, 2)
    downloadFile('graphing-calc-84-backup.json',new Blob([json],{type:'application/json'}))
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
  rememberShareScreen() { sharing.rememberScreen() },
  share() { sharing.shareFromMem() },
  importProgram() {
    programFileInput.value=''
    programFileInput.click()
  },
  saveProgram(name,data) {
    downloadFile(name+'.8xp',new Blob([data],{type:'application/octet-stream'}))
  },
}, () => {display.refresh();syncKeys?.(calculator.modifier);paintEngineering?.()}, showNotice)
const commitNativeEntry = bindNativeEntry(nativeEntry, calculator)
const display = new Display(canvas, readout, nativeEntry, store, () => calculator.modifier,()=>calculator.casStatus)
function refreshDisplay(): void {
  const theme = store.state.modes.screenTheme
  if (document.documentElement.dataset.theme !== theme) {
    document.documentElement.dataset.theme = theme
    themeColor.content = theme === 'MODERN LIGHT' ? '#e4ebf4' : '#1a1a1a'
  }
  display.refresh()
}
store.subscribe(refreshDisplay)
refreshDisplay()
const sharing = bindPngSharing(canvas, element('#share-png', HTMLDialogElement), store, downloadFile)
bindSurfaceGestures(canvas,(yaw,pitch,scale)=>calculator.moveSurface(yaw,pitch,scale))
bindGraphTouch(canvas,{
  frame:()=>plotFrame(store.state.modes),
  window:()=>calculator.touchGraphWindow(),
  move:(base,from,to,scale,remember)=>calculator.moveGraphByTouch(base,from,to,scale,remember),
  trace:position=>{
    const hit=display.nearestGraphPoint(position)
    if (hit) calculator.traceGraphByTouch(hit)
  },
  previous:()=>calculator.previousGraphByTouch(),
})
bindGraphSliders(element('#graph-sliders',HTMLDivElement),element('#slider-settings',HTMLDialogElement),calculator)
const engineeringPanel=bindEngineeringPanel(element('.engineering-panel',HTMLElement),
  element('.engineering-launch',HTMLButtonElement),calculator)
paintEngineering=engineeringPanel.paint
bindPythonApp(element('.python-app',HTMLElement),element('.python-launch',HTMLButtonElement),calculator)
bindFormulaApp(element('.formula-app',HTMLElement),element('.formulas-launch',HTMLButtonElement),calculator)
bindSessionsApp(element('.sessions-app',HTMLElement),calculator)

void start()

document.querySelector('.calculator')?.addEventListener('contextmenu', event => {
  if (event.target !== nativeEntry && !(event.target instanceof Element && event.target.closest('.app-panel'))) event.preventDefault()
})

async function start() {
  try {
    persistence = await openPersistence(store, { clock: window, storage: navigator.storage, onError: showNotice })
  } catch {
    showNotice('Local storage is unavailable. Use MEM to back up your work.')
  }
  calculator.resumeProgram()
  calculator.resumeCas()

  syncKeys = createKeypad(keypad, (id, holdForSecond) => {
    const modifier=holdForSecond?'second':calculator.modifier
    if (engineeringPanel.key(id,modifier)) {
      if (modifier!=='lock') calculator.clearModifier()
      return
    }
    commitNativeEntry()
    calculator.press(id, holdForSecond)
  }, () => store.state.modes.longPressSecond === 'ON')
  syncKeys(calculator.modifier)
  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0]
    if (file) void restoreFile(file)
  })
  programFileInput.addEventListener('change',()=>{
    const file=programFileInput.files?.[0]
    if(file)void importProgramFile(file)
  })
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    await offerUpdates(navigator.serviceWorker, import.meta.env.BASE_URL, update,
      async () => persistence ? persistence.flush() : false,
      () => window.location.reload(),
    ).catch(() => showNotice('Offline setup could not finish. Reload while online.'))
  }
}

function downloadFile(name:string,data:Blob) {
  const url=URL.createObjectURL(data),link=document.createElement('a')
  link.href=url
  link.download=name
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(()=>URL.revokeObjectURL(url),1_000)
}

async function importProgramFile(file:File) {
  try {
    if(file.size>MAX_PROGRAM_FILE_BYTES)throw new ProgramFileError('This file is too large for a single .8xp program.')
    const program=readProgramFile(new Uint8Array(await file.arrayBuffer()))
    calculator.importProgram(program)
    if(await persistence?.flush()!==false)showNotice('Imported '+program.name+'.8xp')
  } catch(error) {calculator.showProgramFileError(error)}
}

async function restoreFile(file: File) {
  try {
    const contents = await file.text()
    if (persistence) persistence.restore(contents)
    else store.restore(JSON.parse(contents) as unknown)
    calculator.clearModifier()
    calculator.resumeProgram()
    calculator.restoreCas()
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
