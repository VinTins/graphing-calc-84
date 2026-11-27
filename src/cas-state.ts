import { casCallNames, casFunctions } from './cas-commands'
import { isSavedNumber } from './numbers'
import type { Slice } from './state-store'
import { record } from './state-values'
import { isUnitIdentifier } from './cas-units'

export interface CasBinding {
  name: string
  expression: string
  parameters?: string[]
  numericSnapshot?: string
}
export interface CasState { bindings: Record<string, CasBinding>; ans?: string }
export const initialCas = (): CasState => ({ bindings: {} })
export const casName = (token: string): string => token === 'θ' ? 'theta' : token.toLowerCase()
export const calculatorName = (name: string): string => name === 'theta' ? 'θ' : name.replace(/^gc_/u, '').toUpperCase()
export const isCasName = (value: unknown): value is string => typeof value === 'string' &&
  (/^[a-z]$/u.test(value) && !['e','i'].includes(value) || ['theta','gc_e','gc_i'].includes(value))

const words = new Set([
  ...Object.values(casFunctions), ...Object.values(casCallNames), 'pi','e','i','theta','euler_gamma','evalf','and','or','xor',
  'infinity','undef','true','false','rootof','conj','sign','abs','ceil','floor','logb',
  'convert','polynom','is_polynomial','ifte','quote','gc_integral_c','gc_ode_c','c_0','c_1',
  'gc_word','gc_bits','bitnot','mksa','usimplify','normal',
])

export function isCasExpression(value: unknown): value is string {
  if (typeof value !== 'string' || !value.length || value.length > 8_192) return false
  const pieces = value.match(/(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|[A-Za-z_][A-Za-z_0-9]*|[+*/^=<>!'\-()[\],]|\s+/gu)
  return pieces?.join('') === value && pieces.every(part =>
    !/^[A-Za-z_]/u.test(part) || isCasName(part) || words.has(part) || isUnitIdentifier(part))
}

export const casSlice: Slice<CasState> = {
  initial: initialCas,
  read(value) {
    const raw = record(value)
    const bindings = Object.fromEntries(Object.entries(record(raw.bindings)).map(([name, value]) => {
      if (!isCasName(name)) throw new Error('Invalid saved CAS name.')
      const item = record(value)
      if (!isCasExpression(item.expression)) throw new Error('Invalid saved CAS expression.')
      const saved: CasBinding = { name, expression: item.expression }
      if (item.parameters !== undefined) {
        if (!Array.isArray(item.parameters) || item.parameters.length < 1 || item.parameters.length > 12 ||
            !item.parameters.every(isCasName) || new Set(item.parameters).size !== item.parameters.length)
          throw new Error('Invalid saved CAS function parameters.')
        saved.parameters = [...item.parameters]
      }
      if (item.numericSnapshot !== undefined) {
        if (!isSavedNumber(item.numericSnapshot) || item.numericSnapshot.startsWith('[')) throw new Error('Invalid saved CAS numeric value.')
        saved.numericSnapshot = item.numericSnapshot
      }
      return [name, saved]
    }))
    if (raw.ans !== undefined && !isCasExpression(raw.ans)) throw new Error('Invalid saved CAS answer.')
    return { bindings, ...(typeof raw.ans === 'string' ? { ans: raw.ans } : {}) }
  },
}
