import { END, FIELD, isTemplate, templates } from './templates'
import { distributionCommands } from './distributions'
import { statLabels } from './stat-catalog'
import { isMatrixName, matrixCommands, matrixTranspose } from './matrix-catalog'
import { isProgramCall,isStringLiteral,programCommandTokens,programGlyph } from './program-commands'

type Variable = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'H' | 'I' | 'J' | 'K' | 'L' | 'M' | 'N' | 'O' | 'P' | 'Q' | 'R' | 'S' | 'T' | 'U' | 'V' | 'W' | 'X' | 'Y' | 'Z' | 'θ'
type Digit = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9'

const variable = /^[A-Zθ]$/u
const digit = /^[0-9]$/u
const listName = /^(?:L[1-6]|∟[A-Z][A-Z0-9]{0,4})$/u
const reference = /^(?:[XY][1-6]T|Y[0-9]|r[1-6])$/u
export const isListName = (token:string|undefined): boolean => token!==undefined&&listName.test(token)

export const isVariable = (token: string | undefined): token is Variable =>
  token !== undefined && variable.test(token)
export const isDigit = (token: string | undefined): token is Digit =>
  token !== undefined && digit.test(token)
export const isReference = (token: string | undefined): boolean =>
  token !== undefined && (reference.test(token)||isListName(token)||isMatrixName(token))

export const functionNames = [
  '√', '∛', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'log', 'ln', 'exp', '10^',
  'abs', 'round', 'iPart', 'fPart', 'int', 'min', 'max', 'lcm', 'gcd', 'remainder',
  'conj', 'real', 'imag', 'angle', 'logBASE', 'randInt', 'randNorm', 'randBin', 'randIntNoRep',
  'R►Pr', 'R►Pθ', 'P►Rx', 'P►Ry', 'fMin', 'fMax', 'nDeriv', 'fnInt', 'sum', 'Σ', 'piecewise',
  'dim','cumSum','ΔList','augment','seq','SortA','SortD','Fill','Select','ClrList',
  'mean','median','prod','stdDev','variance','stDev',...distributionCommands,
] as const

const symbols = new Set([
  '.', '+', '-', 'neg', '×', '÷', '^', '²', '³', '⁻¹', '(', ')',
  'EE', 'π', 'e', 'i', 'Ans', '→', ',', '{', '}', '[', ']', '"', ' ', ':', '?',
  'n', 'u', 'v', 'w', 'rand', '!', 'nPr', 'nCr', 'nthRoot', 'fractionBar', 'mixedBar','∟','LEFT','CENTER','RIGHT',
  '=', '≠', '>', '≥', '<', '≤', 'and', 'or', 'xor', 'not(',
  '°', '′', 'rad', '►Frac', '►Dec', '►F◄D', 'n/d◄►Un/d', '►Rect', '►Polar', '►DMS',
  END, FIELD, matrixTranspose, ...matrixCommands, 'List►matr(', 'Matr►list(', ...statLabels, ...programCommandTokens,
  ...functionNames.map(name => name + '('),
])

export function isToken(token: unknown): token is string {
  return typeof token === 'string' && (
    symbols.has(token) || isTemplate(token) || isDigit(token) || isVariable(token) || isReference(token) || isProgramCall(token) || isStringLiteral(token)
  )
}

const glyphs: Readonly<Record<string, string>> = {
  neg: '⁻', '-': '−', EE: 'ᴇ',
  'asin(': 'sin⁻¹(', 'acos(': 'cos⁻¹(', 'atan(': 'tan⁻¹(',
  'exp(': 'e^(', '10^(': '10^(', '10^': '10^',
  rad: 'ʳ', nthRoot: 'ˣ√', fractionBar: '⁄', mixedBar: 'ᴜ',
  and: ' and ', or: ' or ', xor: ' xor ', nPr: ' nPr ', nCr: ' nCr ',
  [FIELD]: ',', [END]: ')',
}

export const glyph = (token: string): string =>
  isTemplate(token) ? templates[token].glyph : glyphs[token] ?? programGlyph(token) ?? token
export const inputText = (tokens: readonly string[]): string => tokens.map(glyph).join('')
