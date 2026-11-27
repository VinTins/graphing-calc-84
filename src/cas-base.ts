import { CalcError } from './errors'

export type Radix = 2 | 10 | 16

export const radixCommands: Readonly<Record<string,Radix>> = {
  'cas:►Hex':16, 'cas:►Bin':2, 'cas:►Dec':10,
}

export const radixPrefixes: Readonly<Record<string,2|16>> = { 'cas:0b':2, 'cas:0h':16 }

export function usesBase(tokens: readonly string[]): boolean {
  const predicate=tokens.some(token=>['=','≠','<','>','≤','≥','cas:deSolve'].includes(token))
  return tokens.some(token => Object.hasOwn(radixCommands,token) || Object.hasOwn(radixPrefixes,token) ||
    ['cas:shift','cas:rotate'].includes(token) || !predicate&&['cas:and','cas:or','cas:xor','cas:not'].includes(token))
}

export function formatWord(value: string, radix: Radix, bits: number): string {
  if (!/^-?\d+$/u.test(value)) throw new CalcError('DATA TYPE',0)
  const word=BigInt(value)
  if (radix===10) return BigInt.asIntN(bits,word).toString().replace(/^-/u,'−')
  return (radix===2?'0b':'0h')+BigInt.asUintN(bits,word).toString(radix).toUpperCase()
}
