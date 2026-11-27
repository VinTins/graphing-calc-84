import { initialModes } from './modes'
import { isTemplate } from './templates'

export const SCHEMA_VERSION = 3

export type RecordValue = Record<string, unknown>

export function record(value: unknown): RecordValue {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('Expected a saved state object.')
  }
  return value as RecordValue
}

export interface SavedState {
  schemaVersion: number
  slices: RecordValue
}

const migrations: Record<number, (previous: RecordValue) => RecordValue> = {
  0(previous) {
    const { schemaVersion: _version, ...slices } = previous
    return { schemaVersion: 1, slices }
  },
  1(previous) {
    return { schemaVersion: 2, slices: { ...record(previous.slices), modes: initialModes() } }
  },
  2(previous) {
    const slices = record(previous.slices)
    const modes = record(slices.modes)
    if (modes.entry !== 'CLASSIC' && modes.entry !== 'MATHPRINT') throw new Error('Invalid saved entry mode.')
    // Schema 2 could carry Classic from M1. MathPrint templates prove the user switched back.
    const entryExplicit = modes.entry === 'CLASSIC' && hasMathPrintHistory(record(slices.home))
    const entry = entryExplicit ? 'CLASSIC' : 'MATHPRINT'
    return { schemaVersion: 3, slices: { ...slices, modes: { ...modes, entry, entryExplicit } } }
  },
}

function hasMathPrintHistory(home: RecordValue): boolean {
  const usesTemplates = (tokens: unknown): boolean => Array.isArray(tokens) &&
    tokens.some(token => typeof token === 'string' && isTemplate(token))
  return usesTemplates(home.input) || (Array.isArray(home.entries) && home.entries.some(usesTemplates)) ||
    (Array.isArray(home.transcript) && home.transcript.some(line => usesTemplates(record(line).tokens)))
}

export function migrateSavedState(value: unknown): SavedState {
  let current = record(value)
  while (current.schemaVersion !== SCHEMA_VERSION) {
    const version = current.schemaVersion
    const migrate = typeof version === 'number' && Number.isInteger(version) && version < SCHEMA_VERSION
      ? migrations[version]
      : undefined
    if (!migrate) throw new Error('This save uses an unsupported version.')
    current = migrate(current)
    if (current.schemaVersion !== Number(version) + 1) {
      throw new Error('The save could not be migrated.')
    }
  }
  return { schemaVersion: SCHEMA_VERSION, slices: record(current.slices) }
}
