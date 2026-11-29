import type { Slice } from './state-store'
import { record } from './state-values'

export const pythonNameLimit = 40
export const pythonSourceLimit = 65_536
export const pythonInputLimit = 8_192
export const pythonOutputLimit = 32_768
export const pythonScriptLimit = 100

export interface PythonOutput {
  kind: 'done' | 'error' | 'stopped'
  text: string
}
export interface PythonScript {
  name: string
  source: string
  input: string
  output: PythonOutput | null
}
export interface PythonState {
  scripts: PythonScript[]
  selected: string | null
  view: 'editor' | 'output'
}

export function initialPython(): PythonState {
  return { scripts: [], selected: null, view: 'editor' }
}

const validName = (name: unknown): name is string =>
  typeof name === 'string' && name.length <= pythonNameLimit && /^[A-Za-z_][A-Za-z0-9_]*$/u.test(name)

export const currentScript = (state: PythonState): PythonScript | undefined =>
  state.scripts.find(script => script.name === state.selected)

export function editScriptList(state: PythonState, action: 'create' | 'rename' | 'delete', value = ''): PythonState {
  if (action === 'delete') {
    const index = state.scripts.findIndex(script => script.name === state.selected)
    if (index < 0) return state
    const scripts = state.scripts.filter((_, position) => position !== index)
    return { scripts, selected: scripts[Math.min(index, scripts.length - 1)]?.name ?? null, view: 'editor' }
  }
  const name = value.trim().replace(/\.py$/iu, '')
  if (!validName(name)) throw new Error('Start the name with a letter or underscore. Use up to 40 letters, digits, or underscores.')
  if (state.scripts.some(script => script.name.toLowerCase() === name.toLowerCase() &&
      (action === 'create' || script.name !== state.selected))) throw new Error('A script with this name already exists.')
  if (action === 'create') {
    if (state.scripts.length === pythonScriptLimit) throw new Error('You can save up to 100 scripts.')
    return { scripts: [...state.scripts, { name, source: '', input: '', output: null }], selected: name, view: 'editor' }
  }
  if (!currentScript(state)) return state
  return { ...replacePythonScript(state, state.selected!, { name }), selected: name }
}

export function replacePythonScript(state: PythonState, name: string, changes: Partial<PythonScript>): PythonState {
  return { ...state, scripts: state.scripts.map(script => script.name === name ? { ...script, ...changes } : script) }
}

export const pythonSlice: Slice<PythonState> = {
  initial: initialPython,
  read(value) {
    const data = record(value)
    if (!Array.isArray(data.scripts) || data.scripts.length > pythonScriptLimit ||
        (data.view !== 'editor' && data.view !== 'output')) throw new Error('Invalid saved Python state.')
    const names = new Set<string>()
    const scripts = data.scripts.map((value):PythonScript => {
      const { name, source, input, output } = record(value)
      if (!validName(name) || names.has(name.toLowerCase()) ||
          typeof source !== 'string' || source.length > pythonSourceLimit ||
          typeof input !== 'string' || input.length > pythonInputLimit) throw new Error('Invalid saved Python script.')
      names.add(name.toLowerCase())
      if (output === null) return { name, source, input, output }
      const { kind, text } = record(output)
      if ((kind !== 'done' && kind !== 'error' && kind !== 'stopped') ||
          typeof text !== 'string' || text.length > pythonOutputLimit) throw new Error('Invalid saved Python output.')
      return { name, source, input, output: { kind, text } }
    })
    const selected = data.selected
    if (scripts.length ? !scripts.some(script => script.name === selected) : selected !== null || data.view !== 'editor')
      throw new Error('Invalid saved Python selection.')
    return { scripts, selected: selected as string | null, view: data.view }
  },
}
