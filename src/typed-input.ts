import { casCallNames, casToken } from './cas-commands'
import type { Modes } from './modes'
import { END, FIELD, isTemplate } from './templates'
import { functionNames, unrecognizedInput } from './tokens'

type Closer = ')' | ']' | '}'
interface Part { token: string; end: number; close?: Closer }

const functions = new Map<string, string>(functionNames.map(name => [name.toLowerCase(), name + '(']))
functions.set('sqrt', '√(')
functions.set('cbrt', '∛(')
functions.set('not', 'not(')
const casCalls = new Map(Object.keys(casCallNames).map(name => [name.toLowerCase(), casToken(name)]))
const words = new Map([['ans', 'Ans'], ['pi', 'π'], ['theta', 'θ'], ['rand', 'rand'],
  ['and', 'and'], ['or', 'or'], ['xor', 'xor']])
const operators = new Map([['*', '×'], ['/', '÷'], ['<=', '≤'], ['>=', '≥'], ['!=', '≠'], ['->', '→'], ['⁻', 'neg']])
const beforeOperand = new Set(['+', '-', '×', '÷', '^', '→', ',', '{', '[', '=', '≠', '>', '≥', '<', '≤',
  'and', 'or', 'xor', 'neg', 'EE', FIELD])
const closing = new Map<string, Closer>([['(', ')'], ['[', ']'], ['{', '}']])

function lex(source: string, preceding: string | undefined, useCas: boolean): Part[] {
  const parts: Part[] = []
  // Match list names before general words so L1 stays one calculator token.
  const terms = /L[1-6]|\[[A-J]\]|\s+|(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|[A-Za-z]+|[√∛](?=\s*\()|<=|>=|!=|->|./gsu
  for (let match = terms.exec(source); match; match = terms.exec(source)) {
    const term = match[0]
    const end = terms.lastIndex
    if (/^\s/u.test(term)) continue
    if (/^(?:\d|\.\d)/u.test(term)) {
      for (const [index, char] of [...term].entries()) {
        if (char === '+') continue
        const token = /[eE]/u.test(char) ? 'EE' : char === '-' ? 'neg' : char
        parts.push({ token, end: match.index + index + 1 })
      }
      continue
    }
    if (/^(?:[A-Za-z]+|[√∛])$/u.test(term)) {
      const name = term.toLowerCase()
      const opening = /^\s*\(/u.exec(source.slice(end))
      const call = useCas ? casCalls.get(name) ?? functions.get(name) : functions.get(name)
      if (opening && call) {
        terms.lastIndex += opening[0].length
        parts.push({ token: call, end: terms.lastIndex, close: ')' })
        continue
      }
      const token = words.get(name) ?? (term === 'e' || term === 'i' ? term
        : /^[A-Za-z]$/u.test(term) ? term.toUpperCase() : unrecognizedInput(term))
      parts.push({ token, end })
      continue
    }
    const prior = parts.at(-1)
    const previous = prior?.token ?? preceding
    const sign = term === '-' || term === '−'
    const negative = sign && (!previous || !!prior?.close || isTemplate(previous) ||
      previous.endsWith('(') || beforeOperand.has(previous))
    const token = sign ? negative ? 'neg' : '-'
      : operators.get(term) ?? (/^(?:L[1-6]|\[[A-J]\]|[.()+^²³×÷πθ!,<>≤≥=≠→{}\[\]])$/u.test(term)
        ? term : unrecognizedInput(/[\u0000-\u001f\u007f]/u.test(term) ? '�' : term))
    parts.push({ token, end, close: closing.get(token) })
  }
  return parts
}

function mathPrint(parts: readonly Part[]): Part[] {
  const output: Part[] = []
  let next = 0

  function sequence(close?: Closer): void {
    while (next < parts.length && parts[next].token !== close) read()
  }

  function read(): boolean {
    const part = parts[next++]
    if (part.token === '^') return power(part)
    const root = part.token === '√('
    output.push(root ? { ...part, token: 'mp:sqrt' } : part)
    if (!part.close) return true
    sequence(part.close)
    const closed = parts[next]?.token === part.close
    if (closed) {
      const end = parts[next++]
      output.push(root ? { ...end, token: END } : end)
    } else if (root) output.push({ token: END, end: Infinity })
    return closed
  }

  function power(part: Part): boolean {
    output.push({ ...part, token: 'mp:pow' })
    while (parts[next]?.token === 'neg') read()
    const atom = parts[next]?.token
    let complete = false
    if (atom && (!beforeOperand.has(atom) && ![')', ']', '}', '²', '³', '!'].includes(atom) ||
        atom === '[' || atom === '{')) {
      complete = read()
      if (/^[0-9.]$/u.test(atom)) {
        while (/^[0-9.]$/u.test(parts[next]?.token ?? '')) read()
        if (parts[next]?.token === 'EE') {
          read()
          if (parts[next]?.token === 'neg') read()
          while (/^\d$/u.test(parts[next]?.token ?? '')) read()
        }
      }
      while (['²', '³', '!'].includes(parts[next]?.token)) read()
      if (parts[next]?.token === '^') complete = read() && complete
    }
    output.push({ token: END, end: complete ? output.at(-1)!.end : Infinity })
    return complete
  }

  sequence()
  return output
}

export function tokenizeTypedInput(source: string, offset: number, preceding: string | undefined,
  modes: Pick<Modes, 'entry' | 'cas'>): { tokens: string[]; cursor: number } {
  const parts = lex(source, preceding, modes.cas === 'ON')
  const formatted = modes.entry === 'MATHPRINT' ? mathPrint(parts) : parts
  const beforeCaret = formatted.findIndex(part => part.end > offset)
  return { tokens: formatted.map(part => part.token), cursor: beforeCaret < 0 ? formatted.length : beforeCaret }
}
