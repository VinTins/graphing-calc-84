import type { HomeState, MemoryState } from './calculator-state'
import { isCasExpression } from './cas-state'
import { findFormula, formulaInputLimit, formulas, variableUnits, type Formula, type FormulaField } from './formulas'
import type { Slice } from './state-store'
import { record } from './state-values'

export interface FormulaState {
  id: string
  fields: FormulaField[]
  submitted: boolean
}

export const resetFormula = (formula: Formula): FormulaState => ({
  id: formula.id, fields: formula.variables.map(variable => ({ value: '', unit: variableUnits(variable)[0][0] })),
  submitted: false,
})
export const initialFormula = () => resetFormula(formulas[0])

export const formulaSlice: Slice<FormulaState> = {
  initial: initialFormula,
  read(value) {
    const { id, fields, submitted } = record(value)
    const formula = findFormula(id)
    if (!formula || !Array.isArray(fields) || fields.length !== formula.variables.length || typeof submitted !== 'boolean')
      throw new Error('Invalid saved formula.')
    const sanitized = fields.map((field, index) => {
      const { value, unit } = record(field)
      if (typeof value !== 'string' || value.length > formulaInputLimit || typeof unit !== 'string' ||
          !variableUnits(formula.variables[index]).some(([name]) => name === unit)) throw new Error('Invalid saved formula field.')
      return { value, unit }
    })
    return { id: formula.id, fields: sanitized, submitted }
  },
}

interface SessionSnapshot {
  home: HomeState
  answer: Pick<MemoryState, 'ans' | 'ansPresentation'>
  casAns?: string
}
export interface SavedSession extends SessionSnapshot {
  name: string
}
export interface SessionsState {
  selected: string | null
  items: SavedSession[]
}

export const sessionNameLimit = 48
const limit = 30
export const initialSessions = (): SessionsState => ({ items: [], selected: null })
export const selectedSession = (state: SessionsState) => state.items.find(session => session.name === state.selected)
const validName = (name: unknown): name is string =>
  typeof name === 'string' && !!name && name.length <= sessionNameLimit && name.trim() === name && !/[\u0000-\u001F\u007F]/u.test(name)

export function changeSessions(state: SessionsState, action: 'save' | 'rename' | 'delete', draft: string,
    snapshot: () => SessionSnapshot): SessionsState {
  const selected = selectedSession(state)
  if (action === 'delete') {
    if (!selected) return state
    const index = state.items.indexOf(selected)
    const items = state.items.filter(session => session !== selected)
    return { items, selected: items[Math.min(index, items.length - 1)]?.name ?? null }
  }
  const name = draft.normalize().trim()
  if (!validName(name)) throw new Error('Enter a session name of up to 48 characters.')
  if (state.items.some(session => session.name.toLowerCase() === name.toLowerCase() &&
      (action === 'save' || session !== selected))) throw new Error('A session with this name already exists.')
  if (action === 'rename') {
    if (!selected) return state
    return { items: state.items.map(session => session === selected ? { ...session, name } : session), selected: name }
  }
  if (state.items.length >= limit) throw new Error('You can save up to 30 sessions.')
  return { items: [...state.items, { ...structuredClone(snapshot()), name }], selected: name }
}

export function sessionSlice(home: Slice<HomeState>, memory: Slice<MemoryState>): Slice<SessionsState> {
  return {
    initial: initialSessions,
    read(value) {
      const { items, selected } = record(value)
      if (!Array.isArray(items) || items.length > limit) throw new Error('Invalid saved sessions.')
      const names = new Set<string>()
      const sessions = items.map((item): SavedSession => {
        const raw = record(item)
        if (!validName(raw.name) || names.has(raw.name.toLowerCase()) ||
            raw.casAns !== undefined && !isCasExpression(raw.casAns)) throw new Error('Invalid saved session.')
        names.add(raw.name.toLowerCase())
        const { ans, ansPresentation } = memory.read({ ...record(raw.answer), variables: {} })
        return {
          name: raw.name, home: home.read(raw.home), answer: { ans, ...(ansPresentation ? { ansPresentation } : {}) },
          ...(typeof raw.casAns === 'string' ? { casAns: raw.casAns } : {}),
        }
      })
      if (sessions.length ? !sessions.some(session => session.name === selected) : selected !== null)
        throw new Error('Invalid saved session selection.')
      return { items: sessions, selected: selected as string | null }
    },
  }
}
