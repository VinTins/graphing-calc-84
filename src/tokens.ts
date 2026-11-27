const variable = /^[A-Zθ]$/u
const digit = /^[0-9]$/u

export const isVariable = (token: string | undefined): token is string =>
  token !== undefined && variable.test(token)

export const isDigit = (token: string | undefined): token is string =>
  token !== undefined && digit.test(token)

const symbols = new Set([
  '.', '+', '-', 'neg', '×', '÷', '^', '²', '⁻¹', '√(', '(', ')',
  'EE', 'π', 'e', 'Ans', '→', ',', '{', '}', '[', ']', '"', ' ', ':', '?',
])

export function isToken(token: unknown): token is string {
  return typeof token === 'string' && (symbols.has(token) || isDigit(token) || isVariable(token))
}

const glyphs: Readonly<Record<string, string>> = {
  neg: '⁻',
  '-': '−',
  EE: 'ᴇ',
}

export const glyph = (token: string): string => glyphs[token] ?? token
export const inputText = (tokens: readonly string[]): string => tokens.map(glyph).join('')
