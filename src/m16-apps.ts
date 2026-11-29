import type { Calculator } from './calculator'
import type { CalculatorStore } from './calculator-state'
import { formatAnswer } from './format'
import { findFormula, formulaCategories, formulaInputLimit, formulas, solveFormula, variableUnits,
  type FormulaField } from './formulas'
import { changeSessions, resetFormula, selectedSession, sessionNameLimit } from './m16-state'

function selector(panel: HTMLElement) {
  return <T extends HTMLElement = HTMLElement>(selector: string) => panel.querySelector<T>(selector)!
}

export function bindFormulaApp(panel: HTMLElement, launch: HTMLButtonElement, calculator: Calculator): void {
  const { store } = calculator, find = selector(panel)
  const category = find<HTMLSelectElement>('.formula-category')
  const choices = find<HTMLSelectElement>('.formula-selection')
  const form = find<HTMLFormElement>('form'), fields = find('.formula-fields')
  const equation = find('.formula-equation'), answer = find('.formula-answer')
  category.append(...formulaCategories.map(name => new Option(name, name)))
  let rendered = ''
  let editors: { value: HTMLInputElement; unit: HTMLSelectElement }[] = []

  function edit(index: number, patch: Partial<FormulaField>): void {
    const { formula } = store.state
    store.patch({ formula: { ...formula, submitted: false,
      fields: formula.fields.map((field, key) => key === index ? { ...field, ...patch } : field) } })
  }

  function paint(): void {
    const { screen, modes, formula } = store.state
    launch.hidden = screen.kind !== 'menu' || screen.fromProgram === true || screen.tab !== 0 ||
      (screen.group !== 'finance' && screen.group !== 'cas')
    panel.hidden = screen.kind !== 'formulas'
    if (panel.hidden) return
    panel.dataset.theme = modes.screenTheme
    const definition = findFormula(formula.id)!
    if (rendered !== definition.id) {
      rendered = definition.id
      category.value = definition.category
      choices.replaceChildren(...formulas.filter(item => item.category === definition.category)
        .map(item => new Option(item.title, item.id)))
      choices.value = definition.id
      equation.textContent = definition.equation
      fields.replaceChildren()
      editors = definition.variables.map((variable, index) => {
        const label = document.createElement('label')
        const row = document.createElement('div')
        row.className = 'formula-field'
        const value = document.createElement('input')
        value.id = 'formula-value-' + index
        value.inputMode = 'text'
        value.maxLength = formulaInputLimit
        value.autocomplete = 'off'
        value.spellcheck = false
        label.htmlFor = value.id
        label.textContent = variable.name + ' (' + variable.symbol + ')'
        const unit = document.createElement('select')
        unit.setAttribute('aria-label', 'Unit for ' + variable.name)
        unit.append(...variableUnits(variable).map(([name]) => new Option(name || 'Unitless', name)))
        unit.disabled = unit.options.length === 1
        value.addEventListener('input', () => edit(index, { value: value.value }))
        unit.addEventListener('change', () => edit(index, { unit: unit.value }))
        row.append(label, value, unit)
        fields.append(row)
        return { value, unit }
      })
    }
    editors.forEach(({ value, unit }, index) => {
      if (value.value !== formula.fields[index].value) value.value = formula.fields[index].value
      unit.value = formula.fields[index].unit
    })
    answer.dataset.result = ''
    if (!formula.submitted) { answer.textContent = ''; return }
    try {
      const result = solveFormula(definition, formula.fields)
      answer.textContent = result.variable.symbol + ' = ' + formatAnswer(result.value.toString(), modes) +
        (result.unit ? ' ' + result.unit : '')
    } catch (error) {
      answer.dataset.result = 'error'
      answer.textContent = error instanceof Error ? error.message : 'Unable to solve with these values.'
    }
  }

  launch.addEventListener('click', () => {
    calculator.clearModifier()
    store.patch({ screen: { kind: 'formulas' } })
  })
  find('.formula-exit').addEventListener('click', () => calculator.press('apps'))
  category.addEventListener('change', () => {
    const definition = formulas.find(item => item.category === category.value)
    if (definition) store.patch({ formula: resetFormula(definition) })
  })
  choices.addEventListener('change', () => {
    const definition = findFormula(choices.value)
    if (definition) store.patch({ formula: resetFormula(definition) })
  })
  form.addEventListener('submit', event => {
    event.preventDefault()
    store.patch({ formula: { ...store.state.formula, submitted: true } })
  })
  store.subscribe(paint)
  paint()
}

export function reopenSession(store: CalculatorStore): void {
  const { sessions, memory, cas } = store.state
  const session = selectedSession(sessions)
  if (!session) return
  const { ans: _ans, ansPresentation: _presentation, ...otherMemory } = memory
  const { ans: _casAns, ...otherCas } = cas
  store.patch({ screen: { kind: 'home' }, home: structuredClone(session.home),
    memory: { ...otherMemory, ...session.answer }, cas: { ...otherCas, ...(session.casAns ? { ans: session.casAns } : {}) } })
}

export function bindSessionsApp(panel: HTMLElement, calculator: Calculator): void {
  const { store } = calculator, find = selector(panel)
  const select = find<HTMLSelectElement>('select'), summary = find('.session-summary')
  const open = find<HTMLButtonElement>('.session-open'), rename = find<HTMLButtonElement>('.session-rename')
  const remove = find<HTMLButtonElement>('.session-delete'), dialog = find<HTMLDialogElement>('dialog')
  const name = find<HTMLInputElement>('.session-name'), submit = find<HTMLButtonElement>('.session-submit')
  const deletion = find('.session-delete-message'), error = find('.session-error')
  let action: 'save' | 'rename' | 'delete' = 'save'
  let optionsKey = ''
  name.maxLength = sessionNameLimit

  function paint(): void {
    const { screen, sessions, modes } = store.state
    panel.hidden = screen.kind !== 'sessions'
    if (panel.hidden) {
      if (dialog.open) dialog.close()
      return
    }
    panel.dataset.theme = modes.screenTheme
    const key = JSON.stringify(sessions.items.map(item => item.name))
    if (key !== optionsKey) {
      const options = sessions.items.map(item => new Option(item.name, item.name))
      select.replaceChildren(...(options.length ? options : [new Option('No saved sessions', '')]))
      optionsKey = key
    }
    select.value = sessions.selected ?? ''
    const session = selectedSession(sessions)
    select.disabled = open.disabled = rename.disabled = remove.disabled = !session
    const count = session?.home.transcript.length
    summary.textContent = count === undefined ? 'Save your current home history to return to it later.' :
      count + (count === 1 ? ' calculation' : ' calculations')
  }

  function showDialog(intent: typeof action): void {
    action = intent
    const session = selectedSession(store.state.sessions)
    const titles = { save: 'Save session', rename: 'Rename session', delete: 'Delete session?' }
    find('h3').textContent = titles[action]
    submit.textContent = action === 'save' ? 'Save' : action === 'rename' ? 'Rename' : 'Delete'
    name.value = intent === 'rename' ? session?.name ?? '' : ''
    find('.session-name-label').hidden = action === 'delete'
    deletion.hidden = action !== 'delete'
    deletion.textContent = action === 'delete' ? 'Remove ' + session?.name + ' from saved sessions?' : ''
    error.hidden = true
    dialog.showModal()
    if (action === 'delete') find('.session-cancel').focus()
    else name.select()
  }

  find('.sessions-exit').addEventListener('click', () => store.patch({ screen: { kind: 'mem', selected: 6 } }))
  find('.session-save').addEventListener('click', () => showDialog('save'))
  rename.addEventListener('click', () => showDialog('rename'))
  remove.addEventListener('click', () => showDialog('delete'))
  open.addEventListener('click', () => reopenSession(store))
  select.addEventListener('change', () => store.patch({ sessions: { ...store.state.sessions, selected: select.value } }))
  find('.session-cancel').addEventListener('click', () => dialog.close())
  dialog.querySelector('form')!.addEventListener('submit', event => {
    event.preventDefault()
    const { sessions, home, memory, cas } = store.state
    try {
      const next = changeSessions(sessions, action, name.value, () => ({
        home, answer: { ans: memory.ans, ...(memory.ansPresentation ? { ansPresentation: memory.ansPresentation } : {}) },
        ...(cas.ans ? { casAns: cas.ans } : {}),
      }))
      store.patch({ sessions: next })
      dialog.close()
    } catch (cause) {
      error.textContent = cause instanceof Error ? cause.message : 'The session could not be saved.'
      error.hidden = false
    }
  })
  store.subscribe(paint)
  paint()
}
