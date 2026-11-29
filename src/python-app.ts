import type { Calculator } from './calculator'
import { currentScript, editScriptList, pythonInputLimit, pythonNameLimit, pythonOutputLimit,
  pythonSourceLimit, replacePythonScript, type PythonOutput, type PythonState } from './python-state'

export function bindPythonApp(panel: HTMLElement, launch: HTMLButtonElement, calculator: Calculator): void {
  const store = calculator.store
  const find = <T extends HTMLElement = HTMLElement>(selector: string) => panel.querySelector<T>(selector)!
  const status = find('.python-status'), editor = find('.python-editor'), consoleView = find('.python-console')
  const scripts = find<HTMLSelectElement>('select'), code = find<HTMLTextAreaElement>('.python-code')
  const input = find<HTMLTextAreaElement>('#python-input'), stdin = find<HTMLDetailsElement>('.python-stdin')
  const output = find('pre')
  const replyForm = find<HTMLFormElement>('.python-reply'), reply = find<HTMLInputElement>('#python-reply')
  const newScript = find<HTMLButtonElement>('.python-new'), rename = find<HTMLButtonElement>('.python-rename')
  const remove = find<HTMLButtonElement>('.python-delete'), run = find<HTMLButtonElement>('.python-run')
  const showOutput = find<HTMLButtonElement>('.python-show-output'), edit = find<HTMLButtonElement>('.python-edit')
  const stop = find<HTMLButtonElement>('.python-stop'), rerun = find<HTMLButtonElement>('.python-rerun')
  const dialog = find<HTMLDialogElement>('.python-dialog'), name = find<HTMLInputElement>('.python-name')
  const message = find('.python-delete-message'), formError = find('.python-dialog-error')
  const submit = find<HTMLButtonElement>('.python-dialog-submit')
  code.maxLength = pythonSourceLimit
  input.maxLength = pythonInputLimit
  name.maxLength = pythonNameLimit + 3

  let worker: Worker | undefined
  let ready = false
  let unavailable = false
  let running: string | undefined
  let waiting = false
  let transcript = ''
  let dialogAction: 'create' | 'rename' | 'delete' = 'create'
  let optionNames = ''

  const save = (state: PythonState) => store.patch({ python: state })

  function paint(): void {
    const { screen, modes, python } = store.state
    launch.hidden = screen.kind !== 'menu' || screen.fromProgram === true || screen.tab !== 0 ||
      (screen.group !== 'finance' && screen.group !== 'cas')
    panel.hidden = screen.kind !== 'python'
    if (panel.hidden) {
      if (dialog.open) dialog.close()
      return
    }
    panel.dataset.theme = modes.screenTheme
    editor.hidden = python.view === 'output'
    consoleView.hidden = !editor.hidden

    const names = python.scripts.map(script => script.name)
    const nextNames = names.join(',')
    if (nextNames !== optionNames || !scripts.options.length) {
      scripts.replaceChildren(...(names.length ? names.map(name => new Option(name + '.py', name)) :
        [new Option('No scripts', '')]))
      optionNames = nextNames
    }
    scripts.value = python.selected ?? ''
    const script = currentScript(python)
    if (code.value !== (script?.source ?? '')) code.value = script?.source ?? ''
    if (input.value !== (script?.input ?? '')) input.value = script?.input ?? ''
    scripts.disabled = rename.disabled = remove.disabled = code.disabled = input.disabled = !script
    run.disabled = !script?.source.trim()
    showOutput.disabled = !script?.output
    edit.disabled = !!running
    stop.hidden = !running
    replyForm.hidden = !waiting
    rerun.hidden = !!running
    rerun.disabled = run.disabled
    status.textContent = unavailable ? 'Python could not load. Run to retry.' :
      worker && !ready ? 'Loading Python…' : waiting ? 'Waiting for input…' : running ? 'Running…' : ''
    output.dataset.result = running ? '' : script?.output?.kind ?? ''
    const text = running ? transcript : script?.output ? script.output.text || 'Finished with no output.' : 'No output yet.'
    if (output.textContent !== text) {
      output.textContent = text
      output.scrollTop = running ? output.scrollHeight : 0
    }
  }

  function finish(result: PythonOutput): void {
    const filename = running
    running = undefined
    waiting = false
    transcript = ''
    if (filename) save(replacePythonScript(store.state.python, filename, result.text.length <= pythonOutputLimit ?
      { output: result } : { output: { ...result, text: result.text.slice(0, pythonOutputLimit) } }))
    else paint()
  }

  function endWorker(): void {
    worker?.terminate()
    worker = undefined
    ready = false
  }

  function failed(): void {
    endWorker()
    unavailable = true
    finish({ kind: 'error', text: 'Python could not start or the worker stopped. Run again to retry.' })
  }

  function startWorker(): Worker | undefined {
    if (worker) return worker
    unavailable = false
    try {
      const current = new Worker(import.meta.env.BASE_URL + 'python/worker.mjs', { type: 'module', name: 'Pyodide' })
      worker = current
      current.onmessage = ({ data }) => {
        if (current !== worker) return
        if (data.type === 'ready') {
          ready = true
          paint()
        } else if (data.type === 'input' && running) {
          transcript = data.text
          waiting = true
          reply.value = ''
          paint()
          reply.focus()
        } else if (data.type === 'result' && running) finish(data.output)
        else if (data.type === 'unavailable') failed()
      }
      current.onerror = event => {
        if (current !== worker) return
        event.preventDefault()
        failed()
      }
      current.onmessageerror = () => { if (current === worker) failed() }
    } catch {
      failed()
    }
    paint()
    return worker
  }

  function stopScript(): void {
    endWorker()
    finish({ kind: 'stopped', text: transcript ? transcript.trimEnd() + '\nStopped.' : 'Stopped.' })
  }

  function runScript(): void {
    const python = store.state.python
    const script = currentScript(python)
    if (running || !script?.source.trim()) return
    running = script.name
    save({ ...python, view: 'output' })
    try {
      startWorker()?.postMessage({ source: script.source, input: script.input, filename: script.name + '.py' })
    } catch {
      failed()
    }
  }

  function showDialog(action: typeof dialogAction): void {
    dialogAction = action
    const script = currentScript(store.state.python)
    const deleting = action === 'delete'
    find('h3').textContent = action === 'create' ? 'New script' : action === 'rename' ? 'Rename script' : 'Delete script?'
    name.value = action === 'rename' ? script?.name ?? '' : ''
    find('.python-name-label').hidden = deleting
    message.hidden = !deleting
    message.textContent = deleting ? script?.name + '.py will be removed.' : ''
    formError.hidden = true
    submit.textContent = action === 'create' ? 'Create' : action === 'rename' ? 'Rename' : 'Delete'
    dialog.showModal()
    if (!deleting) name.select()
    else find('.python-dialog-cancel').focus()
  }

  launch.addEventListener('click', () => {
    calculator.clearModifier()
    store.patch({ screen: { kind: 'python' } })
    startWorker()
  })
  find('.python-exit').addEventListener('click', () => {
    if (running) stopScript()
    calculator.press('apps')
  })
  scripts.addEventListener('change', () => {
    save({ ...store.state.python, selected: scripts.value })
    stdin.open = false
  })
  for (const [field, key] of [[code, 'source'], [input, 'input']] as const)
    field.addEventListener('input', () => {
      const python = store.state.python
      if (python.selected) save(replacePythonScript(python, python.selected, { [key]: field.value }))
    })
  newScript.addEventListener('click', () => showDialog('create'))
  rename.addEventListener('click', () => showDialog('rename'))
  remove.addEventListener('click', () => showDialog('delete'))
  find('.python-dialog-cancel').addEventListener('click', () => dialog.close())
  dialog.querySelector('form')!.addEventListener('submit', event => {
    event.preventDefault()
    try {
      save(editScriptList(store.state.python, dialogAction, name.value))
      dialog.close()
      if (dialogAction === 'create') code.focus()
    } catch (cause) {
      formError.textContent = cause instanceof Error ? cause.message : 'The script could not be saved.'
      formError.hidden = false
    }
  })
  showOutput.addEventListener('click', () => save({ ...store.state.python, view: 'output' }))
  edit.addEventListener('click', () => save({ ...store.state.python, view: 'editor' }))
  run.addEventListener('click', runScript)
  rerun.addEventListener('click', runScript)
  stop.addEventListener('click', stopScript)
  replyForm.addEventListener('submit', event => {
    event.preventDefault()
    if (!worker || !waiting) return
    worker.postMessage({ type: 'reply', value: reply.value })
    waiting = false
    paint()
  })

  store.subscribe(paint)
  paint()
}
