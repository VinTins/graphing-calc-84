import { END, FIELD, isTemplate, templates } from './templates'
import { distributionCommands } from './distributions'
import { statLabels } from './stat-catalog'
import { isMatrixName, matrixCommands, matrixTranspose } from './matrix-catalog'
import { isProgramCall,isStringLiteral,programCommandTokens,programGlyph } from './program-commands'
import { isGraphObject,isSystemValue } from './system-labels'
import { extraCatalogTokens } from './catalog-commands'
import { financeFunctions,isFinanceVariable,tvmFunctions } from './finance'
import { casLabel,casNames,casToken } from './cas-commands'
import { isCasExpression } from './cas-state'

type Variable = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'H' | 'I' | 'J' | 'K' | 'L' | 'M' | 'N' | 'O' | 'P' | 'Q' | 'R' | 'S' | 'T' | 'U' | 'V' | 'W' | 'X' | 'Y' | 'Z' | 'θ'
type Digit = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9'

const variable = /^[A-Zθ]$/u
const digit = /^[0-9]$/u
const listName = /^(?:L[1-6]|∟[A-Z][A-Z0-9]{0,4})$/u
const reference = /^(?:[XY][1-6]T|Y[0-9]|r[1-6])$/u
const unknownInputPrefix = 'unrecognized-input:'
export const unrecognizedInput = (source: string): string => unknownInputPrefix + source
export const isUnrecognizedInput = (token: unknown): token is string =>
  typeof token === 'string' && token.startsWith(unknownInputPrefix) &&
  token.length > unknownInputPrefix.length && !/[\u0000-\u001f\u007f]/u.test(token)
export const isListName = (token:string|undefined): boolean => token!==undefined&&listName.test(token)

export const isVariable = (token: string | undefined): token is Variable =>
  token !== undefined && variable.test(token)
export const isDigit = (token: string | undefined): token is Digit =>
  token !== undefined && digit.test(token)
export const isReference = (token: string | undefined): boolean =>
  token !== undefined && (reference.test(token)||isListName(token)||isMatrixName(token)||isSystemValue(token))

export const functionNames = [
  '√', '∛', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'log', 'ln', 'exp', '10^',
  'sinh','cosh','tanh','asinh','acosh','atanh',
  'abs', 'round', 'iPart', 'fPart', 'int', 'min', 'max', 'lcm', 'gcd', 'remainder',
  'conj', 'real', 'imag', 'angle', 'logBASE', 'randInt', 'randNorm', 'randBin', 'randIntNoRep',
  'R►Pr', 'R►Pθ', 'P►Rx', 'P►Ry', 'fMin', 'fMax', 'nDeriv', 'fnInt', 'sum', 'Σ', 'piecewise',
  'dim','cumSum','ΔList','augment','seq','SortA','SortD','Fill','Select','ClrList',
  'mean','median','prod','stdDev','variance','stDev',...distributionCommands,
] as const

const symbols = new Set([
  '.', '+', '-', 'neg', '×', '÷', '^', '²', '³', '⁻¹', '(', ')',
  'EE', 'π', 'e', 'i', 'Ans', '→', ',', '{', '}', '[', ']', '"', ' ', ':', '?',
  '#','%','&','$','σ','□','﹢','·',
  'n', 'u', 'v', 'w', 'rand', '!', 'nPr', 'nCr', 'nthRoot', 'fractionBar', 'mixedBar','∟','LEFT','CENTER','RIGHT',
  '=', '≠', '>', '≥', '<', '≤', 'and', 'or', 'xor', 'not(',
  '°', '′', 'rad', '►Frac', '►Dec', '►F◄D', 'n/d◄►Un/d', '►Rect', '►Polar', '►DMS',
  END, FIELD, matrixTranspose, ...matrixCommands, 'List►matr(', 'Matr►list(', ...statLabels, ...programCommandTokens,
  ...functionNames.map(name => name + '('),...extraCatalogTokens,...financeFunctions.map(name=>name+'('),
  ...tvmFunctions,'Pmt_Bgn','Pmt_End',...casNames.map(casToken),
])

export function isToken(token: unknown): token is string {
  return typeof token === 'string' && (
    symbols.has(token) || isTemplate(token) || isDigit(token) || isVariable(token) || isReference(token) ||
    isProgramCall(token) || isStringLiteral(token) || isGraphObject(token) || isFinanceVariable(token) || /^text-char:[a-z]$/u.test(token) ||
    (token.startsWith('cas-result:')&&isCasExpression(token.slice(11)))
  )
}

const glyphs: Readonly<Record<string, string>> = {
  neg: '⁻', '-': '−', EE: 'ᴇ',
  'asin(': 'sin⁻¹(', 'acos(': 'cos⁻¹(', 'atan(': 'tan⁻¹(',
  'asinh(': 'sinh⁻¹(', 'acosh(': 'cosh⁻¹(', 'atanh(': 'tanh⁻¹(',
  'exp(': 'e^(', '10^(': '10^(', '10^': '10^',
  rad: 'ʳ', nthRoot: 'ˣ√', fractionBar: '⁄', mixedBar: 'ᴜ',
  and: ' and ', or: ' or ', xor: ' xor ', 'cas:and':' and ', 'cas:or':' or ', 'cas:xor':' xor ', nPr: ' nPr ', nCr: ' nCr ',
  'cas:►Unit':'►',
  [FIELD]: ',', [END]: ')',
}

export const glyph = (token: string): string =>
  token.startsWith(unknownInputPrefix) ? token.slice(unknownInputPrefix.length) :
  isTemplate(token) ? templates[token].glyph : glyphs[token] ?? programGlyph(token) ??
    (token.startsWith('text-char:')?token.slice(10):token.startsWith('stat:')?token.slice(5):isFinanceVariable(token)?token.slice(4):
      token.startsWith('cas-result:')?token.slice(11):token.startsWith('cas:')?casLabel(token.slice(4))+
        (['cas:Define','cas:DelVar'].includes(token)?' ':token==='cas:Solve system'?'(':''):token)
export const inputText = (tokens: readonly string[]): string => tokens.map(glyph).join('')

export function isDmsSecond(tokens:readonly string[],position:number):boolean {
  let i=position-1
  let digits=false
  while(i>=0&&(isDigit(tokens[i])||tokens[i]==='.'||tokens[i]===' ')) {
    digits||=isDigit(tokens[i])
    i--
  }
  return digits&&(tokens[i]==='°'||tokens[i]==='′')
}
