import { errorNames, isSavedNumber, type ErrorName } from './math'
import { record } from './migrations'
import { StateStore, type Slice } from './state-store'
import { isToken, isVariable } from './tokens'

export const HISTORY_LIMIT = 50

export interface Calculation {
  tokens: string[]
  result: string
}

export interface HomeState {
  input: string[]
  cursor: number
  insert: boolean
  entries: string[][]
  transcript: Calculation[]
  recallIndex: number | null
  selection: number | null
}

export interface MemoryState {
  ans: string
  variables: Record<string, string>
}

export type Screen =
  | { kind: 'home' }
  | { kind: 'off' }
  | { kind: 'mem' | 'reset'; selected: number }
  | { kind: 'error'; code: ErrorName; at: number; selected: number }

const home: Slice<HomeState> = {
  initial: () => ({
    input: [],
    cursor: 0,
    insert: false,
    entries: [],
    transcript: [],
    recallIndex: null,
    selection: null,
  }),
  read(value) {
    const data = record(value)
    const input = tokens(data.input)
    const entries = array(data.entries).map(tokens)
    const transcript = array(data.transcript).map(item => {
      const line = record(item)
      return { tokens: tokens(line.tokens), result: savedNumber(line.result) }
    })
    if (typeof data.insert !== 'boolean') throw new Error('Invalid insert state.')
    return {
      input,
      entries,
      transcript,
      cursor: index(data.cursor, input.length),
      insert: data.insert,
      recallIndex: data.recallIndex === null ? null : index(data.recallIndex, entries.length - 1),
      selection: data.selection === null ? null : index(data.selection, transcript.length * 2 - 1),
    }
  },
}

const memory: Slice<MemoryState> = {
  initial: () => ({ ans: '0', variables: {} }),
  read(value) {
    const data = record(value)
    const variables = Object.fromEntries(Object.entries(record(data.variables)).map(([name, amount]) => {
      if (!isVariable(name)) throw new Error('Invalid saved variable.')
      return [name, savedNumber(amount)]
    }))
    return { ans: savedNumber(data.ans), variables }
  },
}

const screen: Slice<Screen> = {
  initial: () => ({ kind: 'home' }),
  read(value) {
    const data = record(value)
    if (data.kind === 'home' || data.kind === 'off') return { kind: data.kind }
    if (data.kind === 'mem' || data.kind === 'reset') {
      return { kind: data.kind, selected: index(data.selected, data.kind === 'mem' ? 2 : 1) }
    }
    if (data.kind === 'error' && errorNames.includes(data.code as ErrorName)) {
      return {
        kind: 'error',
        code: data.code as ErrorName,
        at: index(data.at, Number.MAX_SAFE_INTEGER),
        selected: index(data.selected, 1),
      }
    }
    throw new Error('Invalid saved screen.')
  },
}

function array(value: unknown): unknown[] {
  if (!Array.isArray(value)) throw new Error('Invalid saved list.')
  return value
}

function tokens(value: unknown): string[] {
  const list = array(value)
  if (!list.every(isToken)) throw new Error('Invalid saved token.')
  return [...list]
}

function savedNumber(value: unknown): string {
  if (!isSavedNumber(value)) throw new Error('Invalid saved number.')
  return value
}

function index(value: unknown, maximum: number): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > maximum) {
    throw new Error('Invalid saved position.')
  }
  return value
}

const slices = { home, memory, screen }

export type CalculatorStore = StateStore<typeof slices>
export const createCalculatorStore = (): CalculatorStore => new StateStore(slices)
